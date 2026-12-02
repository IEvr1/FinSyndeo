/**
 * PB10 / PB11 - basket confirmation, paid confirmation, renewals and remedies.
 *
 * Rules (server-side, never trusting the browser):
 * - First available non-bank introduction free; further non-bank 50 EUR each; every bank 250 EUR regardless of order.
 * - Banks leave an unused free non-bank entitlement available and count toward the maximum of three.
 * - Adding to the basket consumes nothing. A slot starts its own 30-day clock at the confirmed free request or at
 *   verified payment confirmation.
 * - Price, consent and allowance are verified here at confirmation; repeat confirmations are idempotent.
 */

import { createHash } from "crypto";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import {
  addDaysIso,
  availableOpportunityCount,
  classifyInstitution,
  FEE_CURRENCY,
  MAX_INTRODUCTION_OPPORTUNITIES,
  priceBasket,
  RENEWAL_DAYS,
  type InstitutionCommercialClass,
} from "@/lib/commercial/introduction-fees";
import { assertRepresentativeAuthority } from "@/lib/services/authority";
import { approveSharing, loadAllowanceState } from "@/lib/services/introductions";
import { resultsReleaseAllowed } from "@/lib/services/manual-review";
import { assertApplicantReferralConfirmed } from "@/lib/services/referrals";
import { ensureRelationship } from "@/lib/services/relationships";

export const BASKET_DISCLAIMER =
  "An introduction does not guarantee application acceptance, pre-approval or account opening.";

/** Placeholder until each institution's approved recipient list is connected (PB11 recipient resolution). */
const PLACEHOLDER_RECIPIENT = "introductions@provider.review.example";

const ACTIVE_STATUS_EXCLUDE = ["cancelled", "rejected", "refunded", "replaced"];

/** Stable anonymous solution reference per assessment and provider (same value as the matches API). */
export function solutionRefFor(applicationId: string, providerId: string): string {
  return `SOL-${createHash("sha256").update(`${applicationId}:${providerId}`).digest("hex").slice(0, 8).toUpperCase()}`;
}

export function classifyProvider(
  provider: { legalName: string } | null | undefined,
  route: string
): InstitutionCommercialClass {
  return classifyInstitution({
    institutionType: provider?.legalName,
    productFamily: route,
    isToolsInfrastructure: route === "tools",
  });
}

async function recordSlot(params: {
  clientId: string;
  introductionRequestId: string;
  commercialClass: string;
  amountMinor: number;
  entitlementType: string;
  consumedFreeNonBank: boolean;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.introductionOpportunitySlots)
    .where(eq(schema.introductionOpportunitySlots.introductionRequestId, params.introductionRequestId))
    .limit(1);
  if (existing) return existing; // duplicate confirmation / repeated payment event
  const usedAt = new Date();
  const [row] = await db
    .insert(schema.introductionOpportunitySlots)
    .values({
      clientId: params.clientId,
      introductionRequestId: params.introductionRequestId,
      commercialClass: params.commercialClass,
      amountMinor: params.amountMinor,
      entitlementType: params.entitlementType,
      consumedFreeNonBank: params.consumedFreeNonBank,
      status: "active",
      usedAt,
      renewsAt: new Date(addDaysIso(usedAt, RENEWAL_DAYS)),
    })
    .returning();
  return row;
}

export type BasketLine = {
  introductionId: string;
  providerId: string;
  commercialClass: InstitutionCommercialClass;
  amountMinor: number;
  entitlementType: "free" | "paid";
  status: string;
};

export type BasketResult = {
  duplicate: boolean;
  lines: BasketLine[];
  selected: number;
  free: number;
  totalMinor: number;
  currency: string;
  requiresPayment: boolean;
};

export async function confirmBasket(params: {
  applicationId: string;
  ownerUserId: string;
  providerIds: string[];
  consent: boolean;
}): Promise<BasketResult> {
  const db = getDb();
  if (!params.consent) throw new Error("Confirm the sharing authorisation for the selected introductions first.");
  const ids = [...new Set(params.providerIds)];
  if (!ids.length) throw new Error("Your basket is empty.");

  const [app] = await db
    .select()
    .from(schema.applications)
    .where(
      and(
        eq(schema.applications.id, params.applicationId),
        eq(schema.applications.ownerUserId, params.ownerUserId)
      )
    )
    .limit(1);
  if (!app?.currentRevisionId) throw new Error("Application not found.");
  await assertApplicantReferralConfirmed(params.applicationId);

  const [revision] = await db
    .select()
    .from(schema.assessmentRevisions)
    .where(eq(schema.assessmentRevisions.id, app.currentRevisionId))
    .limit(1);
  await assertRepresentativeAuthority(app.id, revision.typedData);

  const release = await resultsReleaseAllowed({ route: app.route, revisionId: app.currentRevisionId });
  if (!release.allowed) throw new Error(release.message ?? "Results are not released yet.");

  const [client] = await db
    .select()
    .from(schema.canonicalClients)
    .where(eq(schema.canonicalClients.id, app.clientId))
    .limit(1);
  if (!client) throw new Error("Client not found.");

  const existing = (
    await db
      .select()
      .from(schema.introductionRequests)
      .where(eq(schema.introductionRequests.applicationId, app.id))
  ).filter((r) => !ACTIVE_STATUS_EXCLUDE.includes(r.status));

  const already = existing.filter((r) => ids.includes(r.providerId));
  if (already.length === ids.length) {
    // Duplicate confirmation: return the original requests, create nothing, charge nothing twice.
    const lines = already.map((r) => {
      const q = (r.quoteSnapshot ?? {}) as { amountMinor?: number; commercialClass?: InstitutionCommercialClass };
      return {
        introductionId: r.id,
        providerId: r.providerId,
        commercialClass: q.commercialClass ?? "non_bank",
        amountMinor: q.amountMinor ?? 0,
        entitlementType: r.entitlementType as "free" | "paid",
        status: r.status,
      };
    });
    const total = lines.reduce((s, l) => s + l.amountMinor, 0);
    return {
      duplicate: true,
      lines,
      selected: lines.length,
      free: lines.filter((l) => l.amountMinor === 0).length,
      totalMinor: total,
      currency: FEE_CURRENCY,
      requiresPayment: lines.some((l) => l.status === "awaiting_payment"),
    };
  }
  if (already.length) throw new Error("One of the selected introductions has already been requested.");

  const allowance = await loadAllowanceState(client.id);
  if (ids.length > availableOpportunityCount(allowance)) {
    throw new Error(
      `You can have at most ${MAX_INTRODUCTION_OPPORTUNITIES} introduction opportunities at a time. Remove an introduction or wait for one to become available again.`
    );
  }

  const providers = await db.select().from(schema.providers).where(inArray(schema.providers.id, ids));
  if (providers.length !== ids.length) throw new Error("A selected provider is no longer available.");
  const ordered = ids.map((id) => providers.find((p) => p.id === id)!);
  for (const p of ordered) {
    if (!p.active || !p.approved) throw new Error("A selected provider is no longer available.");
  }

  const classes = ordered.map((p) => classifyProvider(p, app.route));
  const priced = priceBasket(classes, allowance);

  const lines: BasketLine[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const p = ordered[i];
    const klass = classes[i];
    const line = priced.lines[i];
    const approval = await approveSharing({
      applicationId: app.id,
      ownerUserId: params.ownerUserId,
      providerId: p.id,
      institutionLegalName: p.legalName,
      recipientEmail: PLACEHOLDER_RECIPIENT,
      purpose: "Selected institution introduction",
      privacyNoticeVersion: "1.0",
    });
    const paid = line.amountMinor > 0;
    const consumesFree = klass === "non_bank" && line.amountMinor === 0;
    const [intro] = await db
      .insert(schema.introductionRequests)
      .values({
        applicationId: app.id,
        revisionId: app.currentRevisionId,
        providerId: p.id,
        sharingApprovalId: approval.id,
        entitlementType: line.entitlementType,
        paymentStatus: paid ? "required" : "not_required",
        status: paid ? "awaiting_payment" : "requested",
        quoteSnapshot: {
          amountMinor: line.amountMinor,
          currency: FEE_CURRENCY,
          commercialClass: klass,
          consumesFreeNonBank: consumesFree,
        },
      })
      .returning();

    // Free introductions are confirmed immediately; paid ones only after verified payment confirmation.
    if (!paid) {
      await recordSlot({
        clientId: client.id,
        introductionRequestId: intro.id,
        commercialClass: klass,
        amountMinor: 0,
        entitlementType: "free",
        consumedFreeNonBank: consumesFree,
      });
    }
    await ensureRelationship({ applicationId: app.id, clientId: client.id, providerId: p.id, product: app.route });
    lines.push({
      introductionId: intro.id,
      providerId: p.id,
      commercialClass: klass,
      amountMinor: line.amountMinor,
      entitlementType: line.entitlementType,
      status: intro.status,
    });
  }

  return {
    duplicate: false,
    lines,
    selected: lines.length,
    free: lines.filter((l) => l.amountMinor === 0).length,
    totalMinor: priced.totalMinor,
    currency: FEE_CURRENCY,
    requiresPayment: priced.totalMinor > 0,
  };
}

/** Verified payment confirmation -> the opportunity is used and its 30-day clock starts. Idempotent. */
export async function confirmPaidIntroduction(introductionId: string, verifiedAmountMinor?: number) {
  const db = getDb();
  const [intro] = await db
    .select()
    .from(schema.introductionRequests)
    .where(eq(schema.introductionRequests.id, introductionId))
    .limit(1);
  if (!intro) throw new Error("Introduction not found.");
  const quote = (intro.quoteSnapshot ?? {}) as { amountMinor?: number; commercialClass?: string };
  if (
    verifiedAmountMinor !== undefined &&
    quote.amountMinor !== undefined &&
    verifiedAmountMinor !== quote.amountMinor
  ) {
    throw new Error("Verified payment amount does not match the quoted fee.");
  }
  const [app] = await db
    .select()
    .from(schema.applications)
    .where(eq(schema.applications.id, intro.applicationId))
    .limit(1);
  if (!app) throw new Error("Application not found.");

  const slot = await recordSlot({
    clientId: app.clientId,
    introductionRequestId: intro.id,
    commercialClass: quote.commercialClass ?? "bank",
    amountMinor: quote.amountMinor ?? 0,
    entitlementType: "paid",
    consumedFreeNonBank: false,
  });
  if (intro.status === "awaiting_payment") {
    await db
      .update(schema.introductionRequests)
      .set({ paymentStatus: "verified", status: "requested" })
      .where(eq(schema.introductionRequests.id, intro.id));
  }
  return slot;
}

export async function failPayment(introductionId: string) {
  const db = getDb();
  // Pending or failed payment keeps the basket entry; nothing is consumed.
  await db
    .update(schema.introductionRequests)
    .set({ paymentStatus: "failed" })
    .where(
      and(
        eq(schema.introductionRequests.id, introductionId),
        eq(schema.introductionRequests.status, "awaiting_payment")
      )
    );
}

export type IntroductionRow = {
  id: string;
  providerId: string;
  applicationId: string;
  reference: string;
  solutionRef: string;
  institutionClass: InstitutionCommercialClass;
  providerCountry: string;
  feeMinor: number;
  requestedAt: string;
  renewalDate: string | null;
  deliveryLabel: "Preparing introduction" | "Sent" | "Sending unsuccessful";
  status: string;
  paymentStatus: string;
};

export function deliveryLabelFor(status: string): IntroductionRow["deliveryLabel"] {
  if (status === "delivery_failed") return "Sending unsuccessful";
  if (["released", "sent", "institution_reviewing", "positive_response", "declined"].includes(status)) return "Sent";
  return "Preparing introduction";
}

/** PB11: allowance across the underlying applicant's assessments, plus anonymous introduction rows. */
export async function introductionsView(applicationId: string, ownerUserId: string) {
  const db = getDb();
  const [app] = await db
    .select()
    .from(schema.applications)
    .where(
      and(eq(schema.applications.id, applicationId), eq(schema.applications.ownerUserId, ownerUserId))
    )
    .limit(1);
  if (!app) throw new Error("Application not found.");

  const allowance = await loadAllowanceState(app.clientId);
  const clientApps = await db
    .select({ id: schema.applications.id, route: schema.applications.route })
    .from(schema.applications)
    .where(eq(schema.applications.clientId, app.clientId));
  const appIds = clientApps.map((a) => a.id);
  const routeByApp = new Map(clientApps.map((a) => [a.id, a.route]));

  const requests = appIds.length
    ? await db
        .select()
        .from(schema.introductionRequests)
        .where(inArray(schema.introductionRequests.applicationId, appIds))
    : [];
  const providerIds = [...new Set(requests.map((r) => r.providerId))];
  const providers = providerIds.length
    ? await db.select().from(schema.providers).where(inArray(schema.providers.id, providerIds))
    : [];
  const providerById = new Map(providers.map((p) => [p.id, p]));
  const slots = requests.length
    ? await db
        .select()
        .from(schema.introductionOpportunitySlots)
        .where(
          inArray(
            schema.introductionOpportunitySlots.introductionRequestId,
            requests.map((r) => r.id)
          )
        )
    : [];
  const slotByRequest = new Map(slots.map((s) => [s.introductionRequestId, s]));

  const rows: IntroductionRow[] = requests.map((r) => {
    const q = (r.quoteSnapshot ?? {}) as { amountMinor?: number; commercialClass?: InstitutionCommercialClass };
    const p = providerById.get(r.providerId);
    const slot = slotByRequest.get(r.id);
    return {
      id: r.id,
      providerId: r.providerId,
      applicationId: r.applicationId,
      reference: `INT-${r.id.slice(0, 8).toUpperCase()}`,
      solutionRef: solutionRefFor(r.applicationId, r.providerId),
      institutionClass: q.commercialClass ?? classifyProvider(p, routeByApp.get(r.applicationId) ?? "individual"),
      providerCountry: p?.country ?? "",
      feeMinor: q.amountMinor ?? 0,
      requestedAt: r.createdAt.toISOString(),
      renewalDate: slot && slot.status === "active" ? slot.renewsAt.toISOString() : null,
      deliveryLabel: deliveryLabelFor(r.status),
      status: r.status,
      paymentStatus: r.paymentStatus,
    };
  });

  const activeSlots = allowance.slots;
  const nextRenewal = activeSlots.map((s) => s.renewsAt).sort()[0] ?? null;
  return {
    max: MAX_INTRODUCTION_OPPORTUNITIES,
    available: availableOpportunityCount(allowance),
    freeNonBankAvailable: allowance.freeNonBankAvailable,
    renewalDays: RENEWAL_DAYS,
    slots: activeSlots.map((s) => ({ id: s.id, class: s.class, usedAt: s.usedAt, renewsAt: s.renewsAt })),
    nextRenewal,
    introductions: rows.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
  };
}

/** Per-provider indicative fee for display only ("as if this one were added to an otherwise empty basket"). */
export async function indicativeFeeFor(
  clientId: string,
  klass: InstitutionCommercialClass
): Promise<{ amountMinor: number }> {
  const allowance = await loadAllowanceState(clientId);
  const priced = priceBasket([klass], allowance);
  return { amountMinor: priced.lines[0]?.amountMinor ?? 0 };
}

/**
 * PB11 remedies for failed delivery. Replacement keeps the same opportunity and original renewal date; refund (or a
 * failed free delivery) restores the allowance. A refunded or replaced request can never be sent on retry.
 */
export async function remedyFailedIntroduction(params: {
  introductionId: string;
  remedy: "replace" | "refund";
  actorUserId: string;
  replacementProviderId?: string;
}) {
  const db = getDb();
  const [intro] = await db
    .select()
    .from(schema.introductionRequests)
    .where(eq(schema.introductionRequests.id, params.introductionId))
    .limit(1);
  if (!intro) throw new Error("Introduction not found.");
  if (intro.status !== "delivery_failed") throw new Error("Only a failed delivery can be remedied.");

  const [slot] = await db
    .select()
    .from(schema.introductionOpportunitySlots)
    .where(eq(schema.introductionOpportunitySlots.introductionRequestId, intro.id))
    .limit(1);

  if (params.remedy === "refund") {
    if (slot) {
      await db
        .update(schema.introductionOpportunitySlots)
        .set({ status: "refunded" })
        .where(eq(schema.introductionOpportunitySlots.id, slot.id));
    }
    await db
      .update(schema.introductionRequests)
      .set({
        status: "refunded",
        paymentStatus: intro.paymentStatus === "verified" ? "refund_due" : intro.paymentStatus,
      })
      .where(eq(schema.introductionRequests.id, intro.id));
  } else {
    if (!params.replacementProviderId) throw new Error("Choose a replacement provider.");
    const [replacement] = await db
      .insert(schema.introductionRequests)
      .values({
        applicationId: intro.applicationId,
        revisionId: intro.revisionId,
        providerId: params.replacementProviderId,
        entitlementType: intro.entitlementType,
        paymentStatus: intro.paymentStatus === "verified" ? "verified" : "not_required",
        status: "requested",
        quoteSnapshot: intro.quoteSnapshot,
      })
      .returning();
    if (slot) {
      // Same opportunity, same original renewal date.
      await db
        .update(schema.introductionOpportunitySlots)
        .set({ introductionRequestId: replacement.id })
        .where(eq(schema.introductionOpportunitySlots.id, slot.id));
    }
    await db
      .update(schema.introductionRequests)
      .set({ status: "replaced" })
      .where(eq(schema.introductionRequests.id, intro.id));
  }

  await db.insert(schema.auditEvents).values({
    actorUserId: params.actorUserId,
    action: `introduction.${params.remedy}`,
    resourceType: "introduction_request",
    resourceId: intro.id,
  });
  return { ok: true };
}
