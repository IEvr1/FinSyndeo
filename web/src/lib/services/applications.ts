import { eq, and, desc, isNull } from "drizzle-orm";
import { createHash } from "crypto";
import { getDb, schema } from "@/lib/db";
import { evaluateMatches, fixtureProfile } from "@/lib/matching";
import { applicantEmailVars } from "@/lib/email/vars";
import { enqueueEmail } from "@/lib/services/outbox";
import { assertApplicantReferralConfirmed } from "@/lib/services/referrals";
import {
  enterUnderReview,
  returnToReviewOnMaterialChange,
  isPrivateBankingRoute,
  recordPbClearance,
  requiresManualResultsRelease,
  resultsReleaseAllowed,
} from "@/lib/services/manual-review";
import { assertRepresentativeAuthority } from "@/lib/services/authority";
import { assertMerchantServerRules } from "@/lib/services/merchant-rules";
import { assertFinancingServerRules, financingMaterialChanged } from "@/lib/services/financing-rules";
import { assertCorrespondentServerRules } from "@/lib/services/correspondent-rules";
import { applyExclusionLock, exclusionEntriesFromTyped, lockExclusions, providerExcluded } from "@/lib/services/exclusions";
import { decidePbClearance } from "@/lib/services/pb-screening";
import { classifyInstitution } from "@/lib/commercial/introduction-fees";

/** Maps stored screening sources to the health shape the screening runner expects (stale = past max age). */
async function loadScreeningSourceHealth(): Promise<Record<string, { status: string; version?: string }>> {
  const db = getDb();
  const rows = await db.select().from(schema.screeningSources);
  const now = Date.now();
  const health: Record<string, { status: string; version?: string }> = {};
  for (const r of rows) {
    const fresh =
      r.retrievedAt && now - r.retrievedAt.getTime() <= (r.maxAgeHours ?? 24) * 3_600_000;
    health[r.sourceKey] = {
      status: r.status === "retrieved" && fresh ? "retrieved" : "stale",
      version: r.version ?? undefined,
    };
  }
  return health;
}

export async function getApplicationForOwner(applicationId: string, ownerUserId: string) {
  const db = getDb();
  const [app] = await db
    .select()
    .from(schema.applications)
    .where(and(eq(schema.applications.id, applicationId), eq(schema.applications.ownerUserId, ownerUserId)))
    .limit(1);
  return app ?? null;
}

export async function patchDraft(
  applicationId: string,
  ownerUserId: string,
  typedData: Record<string, unknown>,
  expectedHash?: string
) {
  const db = getDb();
  const app = await getApplicationForOwner(applicationId, ownerUserId);
  if (!app?.currentRevisionId) throw new Error("Application not found.");

  const [current] = await db
    .select()
    .from(schema.assessmentRevisions)
    .where(eq(schema.assessmentRevisions.id, app.currentRevisionId))
    .limit(1);

  if (expectedHash && current.contentHash !== expectedHash) {
    const err = new Error("Revision conflict. Reload and retry.");
    (err as Error & { code: string }).code = "ETAG_MISMATCH";
    throw err;
  }

  // PB02: a representative cannot use the full questionnaire until written client authority is accepted.
  await assertRepresentativeAuthority(applicationId, typedData);
  // MC08.1 / MC11.3: merchant own-bank-account gate and full-page validation are enforced server-side too.
  assertMerchantServerRules(typedData, "draft");
  // FN01 / FN15: financing scope (three legal forms) and active-field validation are enforced server-side too.
  assertFinancingServerRules(typedData, "draft");
  // CR07 / CR11: full correspondent validation for a submitted record (same helpers as the browser).
  assertCorrespondentServerRules(typedData, "draft");
  // PB07: exclusions lock on the first Check results and survive every later edit/retry.
  const lockedData = applyExclusionLock(current.typedData, typedData);

  const hash = createHash("sha256").update(JSON.stringify(lockedData)).digest("hex");
  await db
    .update(schema.assessmentRevisions)
    .set({ typedData: lockedData, contentHash: hash })
    .where(eq(schema.assessmentRevisions.id, current.id));

  // FN16.2: a material identity, ownership, activity or authority change after confirmation returns the revision to
  // manual review, so a released decision never covers changed facts.
  if (current.confirmedAt && financingMaterialChanged(current.typedData, lockedData)) {
    await returnToReviewOnMaterialChange({
      applicationId,
      previousRevisionId: current.id,
      newRevisionId: current.id,
      route: app.route,
    });
  }

  await db
    .update(schema.applications)
    .set({ status: "draft", updatedAt: new Date() })
    .where(eq(schema.applications.id, applicationId));

  return { revisionId: current.id, contentHash: hash };
}

export async function confirmRevision(
  applicationId: string,
  ownerUserId: string,
  userId: string,
  contactEmail?: string,
  contactFirstName?: string
) {
  const db = getDb();
  const app = await getApplicationForOwner(applicationId, ownerUserId);
  if (!app?.currentRevisionId) throw new Error("Application not found.");

  const [current] = await db
    .select()
    .from(schema.assessmentRevisions)
    .where(eq(schema.assessmentRevisions.id, app.currentRevisionId))
    .limit(1);

  await assertRepresentativeAuthority(applicationId, current.typedData);
  // MC11.3: validate every active merchant page on the server before screening.
  assertMerchantServerRules(current.typedData, "confirm");
  assertFinancingServerRules(current.typedData, "confirm");
  assertCorrespondentServerRules(current.typedData, "confirm");
  // PB07: lock institution exclusions at the first Check results (idempotent on retries).
  const lockedTyped = lockExclusions(current.typedData as Record<string, unknown>);
  const lockedHash = createHash("sha256").update(JSON.stringify(lockedTyped)).digest("hex");

  await db
    .update(schema.assessmentRevisions)
    .set({ confirmedAt: new Date(), confirmedByUserId: userId, typedData: lockedTyped, contentHash: lockedHash })
    .where(eq(schema.assessmentRevisions.id, current.id));

  await db
    .update(schema.applications)
    .set({ status: "confirmed", updatedAt: new Date() })
    .where(eq(schema.applications.id, applicationId));

  await db
    .update(schema.sharingApprovals)
    .set({ withdrawnAt: new Date() })
    .where(
      and(
        eq(schema.sharingApprovals.applicationId, applicationId),
        isNull(schema.sharingApprovals.withdrawnAt)
      )
    );

  if (contactEmail) {
    const vars = applicantEmailVars({
      firstName: contactFirstName,
      caseReference: applicationId,
      service: app.route,
    });
    await enqueueEmail({
      templateId: "E02",
      businessEvent: "application.confirmed",
      idempotencyKey: `E02:${applicationId}:${current.revisionNumber}`,
      to: [contactEmail],
      vars,
      revisionId: current.id,
    });
  }

  return current;
}

export async function createNewRevision(applicationId: string, ownerUserId: string, typedData: Record<string, unknown>) {
  const db = getDb();
  const app = await getApplicationForOwner(applicationId, ownerUserId);
  if (!app) throw new Error("Application not found.");

  const [latest] = await db
    .select()
    .from(schema.assessmentRevisions)
    .where(eq(schema.assessmentRevisions.applicationId, applicationId))
    .orderBy(desc(schema.assessmentRevisions.revisionNumber))
    .limit(1);

  const nextNumber = (latest?.revisionNumber ?? 0) + 1;
  // PB07: the exclusion lock carries into every later revision of the same assessment.
  const carried = applyExclusionLock(latest?.typedData, typedData);
  const hash = createHash("sha256").update(JSON.stringify(carried)).digest("hex");

  const [revision] = await db
    .insert(schema.assessmentRevisions)
    .values({
      applicationId,
      revisionNumber: nextNumber,
      typedData: carried,
      contentHash: hash,
      previousRevisionId: latest?.id,
    })
    .returning();

  await db
    .update(schema.applications)
    .set({ currentRevisionId: revision.id, status: "draft", updatedAt: new Date() })
    .where(eq(schema.applications.id, applicationId));

  return revision;
}

export async function computeMatches(
  applicationId: string,
  ownerUserId: string,
  contactEmail?: string,
  contactFirstName?: string
) {
  const db = getDb();
  const app = await getApplicationForOwner(applicationId, ownerUserId);
  if (!app?.currentRevisionId) throw new Error("Application not found.");

  const [revision] = await db
    .select()
    .from(schema.assessmentRevisions)
    .where(eq(schema.assessmentRevisions.id, app.currentRevisionId))
    .limit(1);

  if (!revision.confirmedAt) throw new Error("Confirm the assessment before matching.");
  await assertApplicantReferralConfirmed(applicationId);

  // G04: corporate submissions enter Under review. Matching may still run server-side
  // for Admin, but detailed applicant results stay gated until approved release.
  if (requiresManualResultsRelease(app.route)) {
    await enterUnderReview({
      applicationId,
      revisionId: revision.id,
      route: app.route,
      notifyStaff: true,
    });
  }

  // PB08: Individual Private Banking uses screening, not the corporate gate. Low-risk cases clear immediately;
  // anything else is routed to a decision state bound to this revision.
  if (isPrivateBankingRoute(app.route)) {
    const clearance = await decidePbClearance(revision.typedData, await loadScreeningSourceHealth());
    await recordPbClearance({ applicationId, revisionId: revision.id, clearance });
  }

  const typedForScope = revision.typedData as {
    searchScope?: { types?: string[]; countries?: string[] };
  };
  const scopeTypes = typedForScope.searchScope?.types ?? [];
  const scopeCountries = typedForScope.searchScope?.countries ?? [];
  // PB07: exclusions are applied server-side (also while a case is in review) and never reported back.
  const exclusionEntries = exclusionEntriesFromTyped(revision.typedData);

  const allProviders = await db.select().from(schema.providers).where(eq(schema.providers.active, true));
  const providers = allProviders.filter((p) => {
    if (providerExcluded(exclusionEntries, { legalName: p.legalName, code: p.code })) return false;
    if (scopeCountries.length && !scopeCountries.includes(p.country)) return false;
    if (scopeTypes.length && !scopeTypes.includes(classifyInstitution({ institutionType: p.legalName }))) return false;
    return true;
  });
  const providerList = providers.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.legalName,
    country: p.country,
    approved: p.approved,
    agreement: p.agreementSigned,
    active: p.active,
    introEligible: true,
  }));

  const profiles: Record<string, Record<string, unknown>> = {};
  for (const p of providerList) {
    profiles[p.id] = fixtureProfile(p);
  }

  const result = evaluateMatches(
    revision.typedData as Record<string, unknown>,
    providerList,
    profiles
  );

  await db.insert(schema.matchSnapshots).values({
    applicationId,
    revisionId: revision.id,
    results: result,
    eligibleCount: result.eligibleCount,
    conditionalCount: result.conditionalCount,
  });

  const release = await resultsReleaseAllowed({ route: app.route, revisionId: revision.id });
  const nextStatus = release.allowed ? "matching" : "clarification";
  await db
    .update(schema.applications)
    .set({ status: nextStatus, updatedAt: new Date() })
    .where(eq(schema.applications.id, applicationId));

  // Applicant-facing emails for corporate wait until Admin release (G04).
  if (contactEmail && release.allowed) {
    const vars = applicantEmailVars({
      firstName: contactFirstName,
      caseReference: applicationId,
      service: app.route,
    });
    const templateId = result.eligibleCount > 0 || result.conditionalCount > 0 ? "E04" : "E05";
    await enqueueEmail({
      templateId,
      businessEvent: "matching.completed",
      idempotencyKey: `${templateId}:${applicationId}:${revision.id}`,
      to: [contactEmail],
      vars,
      revisionId: revision.id,
    });
  }

  if (!release.allowed) {
    return {
      ...result,
      gated: true,
      reviewState: release.state,
      message: release.message,
      eligible: [],
      conditional: [],
      eligibleCount: 0,
      conditionalCount: 0,
      // Preserve internal counts for Admin — applicant API must strip these.
      _internalEligibleCount: result.eligibleCount,
      _internalConditionalCount: result.conditionalCount,
    } as typeof result & {
      gated: boolean;
      reviewState: string;
      message?: string;
      _internalEligibleCount: number;
      _internalConditionalCount: number;
    };
  }

  return result;
}

export async function listIntroductionRequests(applicationId: string, ownerUserId: string) {
  const app = await getApplicationForOwner(applicationId, ownerUserId);
  if (!app) throw new Error("Application not found.");
  const db = getDb();
  return db
    .select()
    .from(schema.introductionRequests)
    .where(eq(schema.introductionRequests.applicationId, applicationId));
}

export async function getProviderPublicSummary(providerId: string) {
  const db = getDb();
  const [p] = await db
    .select({
      id: schema.providers.id,
      code: schema.providers.code,
      legalName: schema.providers.legalName,
      country: schema.providers.country,
    })
    .from(schema.providers)
    .where(eq(schema.providers.id, providerId))
    .limit(1);
  return p ?? null;
}
