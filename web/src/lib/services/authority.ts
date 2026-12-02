/**
 * PB02 - representative written authority.
 *
 * A representative's own declaration never unlocks the full questionnaire. Only an accepted upload (Admin review)
 * or an accepted electronic confirmation by the client (secure link) does. States: pending, accepted, declined,
 * expired. Client identity/email are stored separately from the representative's details.
 */

import { createHash, randomBytes } from "crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import {
  AUTHORITY_LINK_TTL_DAYS,
  AUTHORITY_SCOPE,
  AUTHORITY_WORDING_VERSION,
  CORPORATE_AUTHORITY_SCOPE,
  CORPORATE_AUTHORITY_WORDING_VERSION,
  FINANCING_AUTHORITY_SCOPE,
  FINANCING_AUTHORITY_WORDING_VERSION,
  CORRESPONDENT_AUTHORITY_SCOPE,
  CORRESPONDENT_AUTHORITY_WORDING_VERSION,
  MERCHANT_AUTHORITY_SCOPE,
  MERCHANT_AUTHORITY_WORDING_VERSION,
  serviceFromWordingVersion,
  serviceLabel,
  type AuthorityService,
  authorityWordingPreview,
  corporateAuthorityEmail,
  corporateAuthorityWording,
  decideAuthorityRequest,
} from "@/lib/authority/wording";
import { enqueueEmail } from "@/lib/services/outbox";
import { MERCHANT_CONTACT_KEYS, MERCHANT_FULL_QUESTIONNAIRE_PAGES } from "@/lib/questionnaire/merchant-config";
import { capacityLabelForDocument, isDirectorCapacity } from "@/lib/questionnaire/merchant-helpers";
import {
  CO_CONTACT_KEYS,
  CO_FULL_QUESTIONNAIRE_PAGES,
  coCapacityLabel,
  coIsDirector,
} from "@/lib/questionnaire/correspondent-config";
import { FINANCE_CONTACT_KEYS, FINANCE_FULL_QUESTIONNAIRE_PAGES } from "@/lib/questionnaire/financing-config";
import { financeCapacityLabel, isOfficerCapacity } from "@/lib/questionnaire/financing-helpers";
import type { QuestionnaireValues } from "@/lib/questionnaire/types";

export type AuthorityStatus = "pending" | "accepted" | "declined" | "expired";

const MAX_EVIDENCE_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png"]);

function sha256(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

function appBaseUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "https://finsyndeo.vercel.app";
}

type AuthorityRow = typeof schema.representativeAuthorities.$inferSelect;

/** Public-safe view (never exposes the token hash or the evidence bytes). */
export function authorityView(row: AuthorityRow | null) {
  if (!row) return null;
  return {
    id: row.id,
    status: effectiveStatus(row),
    method: row.method as "upload" | "link",
    wordingVersion: row.wordingVersion,
    requestedAt: row.requestedAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    evidenceFileName: row.evidenceFileName,
    route: row.route,
    signatoryName: row.route === "corporate" ? row.clientName : null,
    signatoryEmail: row.route === "corporate" ? row.clientEmail : null,
    // MC02: the facts this authority was granted for, so the form can show when a change invalidated it.
    service: row.route === "corporate" ? serviceFromWordingVersion(row.wordingVersion) : null,
    subjectName: row.route === "corporate" ? row.subjectName : null,
    subjectIdentifier: row.route === "corporate" ? row.subjectIdentifier : null,
    subjectJurisdiction: row.route === "corporate" ? row.subjectJurisdiction : null,
    representativeName: row.route === "corporate" ? row.representativeName : null,
    authorityCapacity: row.route === "corporate" ? row.capacity : null,
    /** Signed by the signatory, awaiting SOPHIMA acceptance (CB07A). */
    signedAwaitingAcceptance: row.status === "pending" && Boolean(row.signatureSha256),
    resendCount: row.resendCount,
  };
}

export function effectiveStatus(row: AuthorityRow, now = new Date()): AuthorityStatus {
  if (row.status === "pending" && row.expiresAt && row.expiresAt.getTime() < now.getTime()) return "expired";
  return row.status as AuthorityStatus;
}

export async function latestAuthority(applicationId: string): Promise<AuthorityRow | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.representativeAuthorities)
    .where(eq(schema.representativeAuthorities.applicationId, applicationId))
    .orderBy(desc(schema.representativeAuthorities.requestedAt))
    .limit(1);
  return row ?? null;
}

export async function isAuthorityAccepted(applicationId: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.representativeAuthorities)
    .where(
      and(
        eq(schema.representativeAuthorities.applicationId, applicationId),
        eq(schema.representativeAuthorities.status, "accepted")
      )
    )
    .limit(1);
  return rows.length > 0;
}

type TypedLike = {
  representative?: { clientName?: string } | null;
  context?: { fieldValues?: Record<string, unknown> };
  wizardDraft?: { values?: Record<string, unknown>; page?: number };
};

/** True when the saved typed record says a representative is completing the assessment. */
export function isRepresentativeRecord(typed: unknown): boolean {
  const t = (typed ?? {}) as TypedLike;
  if (t.representative && typeof t.representative === "object") return true;
  if (t.context?.fieldValues?.["pb-who"] === "representative") return true;
  // CB07A: the corporate journey records who is applying alongside the capacity.
  if (t.context?.fieldValues?.["le-who"] === "representative") return true;
  return t.wizardDraft?.values?.["pb-who"] === "representative" || t.wizardDraft?.values?.["le-who"] === "representative";
}

/** Draft pages that belong to the full questionnaire (anything beyond Quick Check and the contact step). */
const FULL_QUESTIONNAIRE_PAGES = new Set([20, 21, 22, 23, 25, 40]);
/** CB: Entity details, Business activity, Account and flows, Current banking, Ownership, Onboarding, Review. */
const CB_FULL_QUESTIONNAIRE_PAGES = new Set([28, 2, 3, 39, 4, 5, 40]);

export function typedTouchesFullQuestionnaire(typed: unknown): boolean {
  const t = (typed ?? {}) as TypedLike;
  if (t.wizardDraft) {
    const v = t.wizardDraft.values ?? {};
    const page = Number(t.wizardDraft.page ?? 0);
    if (v["applicant"] === "company" && v["account-type"] === "bank") return CB_FULL_QUESTIONNAIRE_PAGES.has(page);
    return FULL_QUESTIONNAIRE_PAGES.has(page);
  }
  // A full typed record (submission) always represents the whole questionnaire.
  return true;
}

/* ─── MC02 merchant authority gate ─────────────────────────────────────── */

function merchantRecord(typed: unknown): { values: Record<string, unknown>; page: number | null } | null {
  const t = (typed ?? {}) as TypedLike;
  const values = (t.wizardDraft?.values ?? t.context?.fieldValues ?? {}) as Record<string, unknown>;
  const accountType = String(values["account-type"] ?? "");
  if (String(values.applicant ?? "") !== "company" || (accountType !== "merchant" && accountType !== "both")) return null;
  return { values, page: t.wizardDraft ? Number(t.wizardDraft.page ?? 0) : null };
}

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

/**
 * The accepted authority is tied to the entity, representative and signatory it was granted for (MC02.4).
 * A change to any of them invalidates the approval until a new authority is accepted.
 */
export function merchantAuthorityMatches(row: AuthorityRow, values: Record<string, unknown>): boolean {
  if (row.route !== "corporate" || serviceFromWordingVersion(row.wordingVersion) !== "merchant") return false;
  const identifier = values["registration-notissued"] === true ? "not issued" : norm(values.registration);
  const same =
    norm(row.subjectName) === norm(values["company-name"]) &&
    norm(row.subjectJurisdiction) === norm(values.incorporation) &&
    (!row.subjectIdentifier || norm(row.subjectIdentifier) === identifier) &&
    norm(row.representativeName) === norm(values[MERCHANT_CONTACT_KEYS.name]) &&
    norm(row.capacity) === norm(capacityLabelForDocument(values as QuestionnaireValues));
  if (!same) return false;
  // An uploaded authority document is not signed by the named signatory, so only a signed link binds the signatory.
  if (row.method === "link") {
    return (
      norm(row.clientName) === norm(values[MERCHANT_CONTACT_KEYS.signatoryName]) &&
      norm(row.clientEmail) === norm(values[MERCHANT_CONTACT_KEYS.signatoryEmail])
    );
  }
  return true;
}

async function assertMerchantAuthority(applicationId: string, rec: { values: Record<string, unknown>; page: number | null }) {
  // Quick Check and the contact page stay reachable; the full questionnaire (entity onward) is gated.
  if (rec.page !== null && !MERCHANT_FULL_QUESTIONNAIRE_PAGES.includes(rec.page)) return;
  const v = rec.values as QuestionnaireValues;
  if (isDirectorCapacity(v)) {
    if (v[MERCHANT_CONTACT_KEYS.declaration] === true && v[MERCHANT_CONTACT_KEYS.privacyAck] === true) return;
    const err = new Error(
      "A director must confirm the authority declaration and acknowledge the Privacy Notice before the questionnaire is used."
    );
    (err as Error & { code: string }).code = "AUTHORITY_REQUIRED";
    throw err;
  }
  const accepted = await acceptedAuthority(applicationId);
  if (accepted && merchantAuthorityMatches(accepted, rec.values)) return;
  const err = new Error(
    accepted
      ? "The entity, representative or signatory changed after authority was accepted. New authority must be accepted."
      : "Authority must be accepted before the full questionnaire can be used."
  );
  (err as Error & { code: string }).code = "AUTHORITY_REQUIRED";
  throw err;
}

/* ─── FN00A financing authority gate ───────────────────────────────────── */

function financingRecord(typed: unknown): { values: Record<string, unknown>; page: number | null } | null {
  const t = (typed ?? {}) as TypedLike;
  const values = (t.wizardDraft?.values ?? t.context?.fieldValues ?? {}) as Record<string, unknown>;
  if (String(values.applicant ?? "") !== "company" || String(values["account-type"] ?? "") !== "financing") return null;
  return { values, page: t.wizardDraft ? Number(t.wizardDraft.page ?? 0) : null };
}

/**
 * FN00A.5: accepted authority is bound to the entity, representative, capacity and signatory it was granted for. Any
 * change to those facts (or to the signatory) invalidates the approval until new authority is accepted.
 */
export function financingAuthorityMatches(row: AuthorityRow, values: Record<string, unknown>): boolean {
  if (row.route !== "corporate" || serviceFromWordingVersion(row.wordingVersion) !== "financing") return false;
  const identifier = values["registration-notissued"] === true ? "not issued" : norm(values.registration);
  const same =
    norm(row.subjectName) === norm(values["company-name"]) &&
    norm(row.subjectJurisdiction) === norm(values.incorporation) &&
    (!row.subjectIdentifier || norm(row.subjectIdentifier) === identifier) &&
    norm(row.representativeName) === norm(values[FINANCE_CONTACT_KEYS.name]) &&
    norm(row.capacity) === norm(financeCapacityLabel(values as QuestionnaireValues));
  if (!same) return false;
  if (row.method === "link") {
    return (
      norm(row.clientName) === norm(values[FINANCE_CONTACT_KEYS.signatoryName]) &&
      norm(row.clientEmail) === norm(values[FINANCE_CONTACT_KEYS.signatoryEmail])
    );
  }
  return true;
}

async function assertFinancingAuthority(applicationId: string, rec: { values: Record<string, unknown>; page: number | null }) {
  // Quick Check and the contact page stay reachable; the full questionnaire (entity onward) is gated.
  if (rec.page !== null && !FINANCE_FULL_QUESTIONNAIRE_PAGES.includes(rec.page)) return;
  const v = rec.values as QuestionnaireValues;
  if (isOfficerCapacity(v)) {
    if (v[FINANCE_CONTACT_KEYS.declaration] === true && v[FINANCE_CONTACT_KEYS.privacyAck] === true) return;
    const err = new Error(
      "An authorised director or partner/member must confirm the authority declaration and acknowledge the Privacy Notice before the questionnaire is used."
    );
    (err as Error & { code: string }).code = "AUTHORITY_REQUIRED";
    throw err;
  }
  const accepted = await acceptedAuthority(applicationId);
  if (accepted && financingAuthorityMatches(accepted, rec.values)) return;
  const err = new Error(
    accepted
      ? "The entity, representative, capacity or signatory changed after authority was accepted. New authority must be accepted."
      : "Authority must be accepted before the full questionnaire can be used."
  );
  (err as Error & { code: string }).code = "AUTHORITY_REQUIRED";
  throw err;
}

/* ─── CR00A correspondent authority gate ───────────────────────────────── */

function correspondentRecord(typed: unknown): { values: Record<string, unknown>; page: number | null } | null {
  const t = (typed ?? {}) as TypedLike;
  const values = (t.wizardDraft?.values ?? t.context?.fieldValues ?? {}) as Record<string, unknown>;
  if (String(values.applicant ?? "") !== "institution") return null;
  return { values, page: t.wizardDraft ? Number(t.wizardDraft.page ?? 0) : null };
}

/** Accepted authority is bound to the applicant, representative, capacity and (for signed links) signatory. */
export function correspondentAuthorityMatches(row: AuthorityRow, values: Record<string, unknown>): boolean {
  if (row.route !== "corporate" || serviceFromWordingVersion(row.wordingVersion) !== "correspondent") return false;
  const identifier = values["registration-notissued"] === true ? "not issued" : norm(values.registration);
  const same =
    norm(row.subjectName) === norm(values["company-name"]) &&
    norm(row.subjectJurisdiction) === norm(values.incorporation) &&
    (!row.subjectIdentifier || norm(row.subjectIdentifier) === identifier) &&
    norm(row.representativeName) === norm(values[CO_CONTACT_KEYS.name]) &&
    norm(row.capacity) === norm(coCapacityLabel(values as QuestionnaireValues));
  if (!same) return false;
  if (row.method === "link") {
    return (
      norm(row.clientName) === norm(values[CO_CONTACT_KEYS.signatoryName]) &&
      norm(row.clientEmail) === norm(values[CO_CONTACT_KEYS.signatoryEmail])
    );
  }
  return true;
}

async function assertCorrespondentAuthority(
  applicationId: string,
  rec: { values: Record<string, unknown>; page: number | null }
) {
  // Quick Check and the contact/authority page stay reachable; the full questionnaire is gated.
  if (rec.page !== null && !CO_FULL_QUESTIONNAIRE_PAGES.includes(rec.page)) return;
  const v = rec.values as QuestionnaireValues;
  if (coIsDirector(v)) {
    if (v[CO_CONTACT_KEYS.declaration] === true && v[CO_CONTACT_KEYS.privacyAck] === true) return;
    const err = new Error(
      "A director must confirm the authority declaration and acknowledge the Privacy Notice before the questionnaire is used."
    );
    (err as Error & { code: string }).code = "AUTHORITY_REQUIRED";
    throw err;
  }
  const accepted = await acceptedAuthority(applicationId);
  if (accepted && correspondentAuthorityMatches(accepted, rec.values)) return;
  const err = new Error(
    accepted
      ? "The institution, representative or signatory changed after authority was accepted. New authority must be accepted."
      : "Authority must be accepted before the full questionnaire can be used."
  );
  (err as Error & { code: string }).code = "AUTHORITY_REQUIRED";
  throw err;
}

export async function assertRepresentativeAuthority(applicationId: string, typed: unknown) {
  const correspondent = correspondentRecord(typed);
  if (correspondent) return assertCorrespondentAuthority(applicationId, correspondent);
  const financing = financingRecord(typed);
  if (financing) return assertFinancingAuthority(applicationId, financing);
  const merchant = merchantRecord(typed);
  if (merchant) return assertMerchantAuthority(applicationId, merchant);
  if (!isRepresentativeRecord(typed)) return;
  if (!typedTouchesFullQuestionnaire(typed)) return;
  if (await isAuthorityAccepted(applicationId)) return;
  const err = new Error(
    "Written authority from the client must be accepted before the full questionnaire can be used."
  );
  (err as Error & { code: string }).code = "AUTHORITY_REQUIRED";
  throw err;
}

export async function requestAuthority(params: {
  applicationId: string;
  ownerUserId: string;
  method: "upload" | "link";
  clientName: string;
  clientEmail: string;
  representativeName: string;
  capacity: string;
  firm?: string;
  evidence?: { fileName: string; mimeType: string; base64: string };
  /** CB07A: corporate limited authorisation. `clientName`/`clientEmail` are the authorised signatory's. */
  route?: "private" | "corporate";
  representativeEmail?: string;
  subject?: { name: string; identifier: string; jurisdiction: string; structure?: "entity" | "trust" | "other" };
  resend?: boolean;
  /** MC02: corporate service the authority is for (default bank). */
  service?: AuthorityService;
}): Promise<{ authority: AuthorityRow; duplicate: boolean; message: string }> {
  const db = getDb();
  const route = params.route ?? "private";
  const corporate = route === "corporate";
  const clientEmail = params.clientEmail.trim().toLowerCase();
  const clientName = params.clientName.trim();
  if (!clientName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
    throw new Error(corporate ? "Authorised signatory name and email are required." : "Client name and email are required.");
  }
  if (!params.capacity.trim() || !params.representativeName.trim()) {
    throw new Error("Representative name and capacity are required.");
  }
  if (corporate && !params.subject?.name.trim()) {
    throw new Error("The applicant legal name is required.");
  }
  const merchantService = corporate && params.service === "merchant";
  const financingService = corporate && params.service === "financing";
  // CR00A: Correspondent / Payment Account wording (`CR-` prefix selects its wording and email).
  const correspondentService = corporate && params.service === "correspondent";
  const wordingVersion = correspondentService
    ? CORRESPONDENT_AUTHORITY_WORDING_VERSION
    : financingService
    ? FINANCING_AUTHORITY_WORDING_VERSION
    : merchantService
      ? MERCHANT_AUTHORITY_WORDING_VERSION
      : corporate
        ? CORPORATE_AUTHORITY_WORDING_VERSION
        : AUTHORITY_WORDING_VERSION;
  const scope = correspondentService
    ? CORRESPONDENT_AUTHORITY_SCOPE
    : financingService
    ? FINANCING_AUTHORITY_SCOPE
    : merchantService
      ? MERCHANT_AUTHORITY_SCOPE
      : corporate
        ? CORPORATE_AUTHORITY_SCOPE
        : AUTHORITY_SCOPE;
  const corporateColumns = corporate
    ? {
        route: "corporate",
        representativeEmail: params.representativeEmail?.trim().toLowerCase() || null,
        subjectName: params.subject!.name.trim(),
        subjectIdentifier: params.subject!.identifier.trim(),
        subjectJurisdiction: params.subject!.jurisdiction.trim(),
      }
    : {};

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
  if (!app) throw new Error("Application not found.");

  // No duplicate request: reuse a live pending request or an accepted authority for the same client.
  const existing = await latestAuthority(params.applicationId);
  // An accepted authority (including an accepted uploaded power of attorney) never triggers a signature request.
  const accepted = await acceptedAuthority(params.applicationId);
  const decision = decideAuthorityRequest(
    accepted ?? (existing ? { ...existing, status: effectiveStatus(existing) } : null),
    { route, clientEmail, method: params.method, resend: params.resend }
  );
  if (decision === "duplicate") {
    return {
      authority: accepted ?? existing!,
      duplicate: true,
      message: corporate
        ? "Authority is already accepted or a request is already pending — no new request was sent."
        : "A request already exists for this client.",
    };
  }

  const expiresAt = new Date(Date.now() + AUTHORITY_LINK_TTL_DAYS * 86_400_000);
  const reference = params.applicationId.slice(0, 8).toUpperCase();

  if (decision === "resend" && existing) {
    // Rotate the signing token and re-send to the same signatory; no duplicate record.
    const token = randomBytes(32).toString("hex");
    const [row] = await db
      .update(schema.representativeAuthorities)
      .set({ tokenHash: sha256(token), expiresAt, status: "pending", resendCount: existing.resendCount + 1 })
      .where(eq(schema.representativeAuthorities.id, existing.id))
      .returning();
    await sendCorporateSigningEmail(row, `${appBaseUrl()}/authority/${token}`, reference, `authority:${row.id}:resend:${row.resendCount}`);
    return { authority: row, duplicate: false, message: "The signing link was sent again." };
  }

  if (params.method === "upload") {
    const ev = params.evidence;
    if (!ev) throw new Error("Please attach the written authorisation.");
    if (!ALLOWED_MIME.has(ev.mimeType)) throw new Error("Upload a PDF, JPG or PNG file.");
    const bytes = Buffer.from(ev.base64, "base64");
    if (!bytes.length || bytes.length > MAX_EVIDENCE_BYTES) throw new Error("The file must be smaller than 4 MB.");
    const [row] = await db
      .insert(schema.representativeAuthorities)
      .values({
        applicationId: params.applicationId,
        representativeUserId: params.ownerUserId,
        representativeName: params.representativeName.trim(),
        capacity: params.capacity.trim(),
        firm: params.firm?.trim() || null,
        clientName,
        clientEmail,
        scope,
        wordingVersion,
        ...corporateColumns,
        method: "upload",
        status: "pending",
        evidenceFileName: ev.fileName.slice(0, 200),
        evidenceMimeType: ev.mimeType,
        evidenceSha256: sha256(bytes),
        evidenceBase64: ev.base64,
        expiresAt,
      })
      .returning();
    await db.insert(schema.auditEvents).values({
      actorUserId: params.ownerUserId,
      action: "authority.upload_submitted",
      resourceType: "application",
      resourceId: params.applicationId,
      metadata: { authorityId: row.id, sha256: row.evidenceSha256 },
    });
    return { authority: row, duplicate: false, message: "Upload received. SOPHIMA will review it." };
  }

  const token = randomBytes(32).toString("hex");
  const [row] = await db
    .insert(schema.representativeAuthorities)
    .values({
      applicationId: params.applicationId,
      representativeUserId: params.ownerUserId,
      representativeName: params.representativeName.trim(),
      capacity: params.capacity.trim(),
      firm: params.firm?.trim() || null,
      clientName,
      clientEmail,
      scope,
      wordingVersion,
      ...corporateColumns,
      method: "link",
      status: "pending",
      tokenHash: sha256(token),
      expiresAt,
    })
    .returning();

  const link = `${appBaseUrl()}/authority/${token}`;
  if (corporate) {
    await sendCorporateSigningEmail(row, link, reference, `authority:${row.id}`);
    await db.insert(schema.auditEvents).values({
      actorUserId: params.ownerUserId,
      action: "authority.signature_requested",
      resourceType: "application",
      resourceId: params.applicationId,
      metadata: { authorityId: row.id, wordingVersion },
    });
    return {
      authority: row,
      duplicate: false,
      message: "A secure signing link has been sent to the authorised signatory.",
    };
  }
  const wording = authorityWordingPreview({
    clientName,
    representativeName: params.representativeName.trim(),
    capacity: params.capacity.trim(),
    reference,
  });
  // The token is only ever delivered to the client's own email, never returned to the representative.
  await enqueueEmail({
    templateId: "E03",
    businessEvent: "authority.link_requested",
    idempotencyKey: `authority:${row.id}`,
    to: [clientEmail],
    vars: {
      "first name": clientName.split(/\s+/)[0] ?? "there",
      "case reference": reference,
      service: "Private Banking assessment",
      "secure case link": link,
      "case task link": link,
    },
    bodyOverride:
      `<p>Hello {first name},</p><p>${params.representativeName.trim()} has asked to complete a Private Banking ` +
      `assessment (ref {case reference}) on your behalf through SOPHIMA AI. Please review and confirm the limited ` +
      `authorisation below.</p><blockquote>${wording}</blockquote>` +
      `<p><a href="{secure case link}">Review and confirm</a> (valid for ${AUTHORITY_LINK_TTL_DAYS} days).</p>`,
  });
  await db.insert(schema.auditEvents).values({
    actorUserId: params.ownerUserId,
    action: "authority.link_requested",
    resourceType: "application",
    resourceId: params.applicationId,
    metadata: { authorityId: row.id },
  });
  return {
    authority: row,
    duplicate: false,
    message: "A secure link has been sent to the client for confirmation.",
  };
}

export async function authorityByToken(token: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.representativeAuthorities)
    .where(eq(schema.representativeAuthorities.tokenHash, sha256(token)))
    .limit(1);
  return row ?? null;
}

/** The accepted authority for an assessment, if any (an accepted upload or signature). */
export async function acceptedAuthority(applicationId: string): Promise<AuthorityRow | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.representativeAuthorities)
    .where(
      and(
        eq(schema.representativeAuthorities.applicationId, applicationId),
        eq(schema.representativeAuthorities.status, "accepted")
      )
    )
    .orderBy(desc(schema.representativeAuthorities.requestedAt))
    .limit(1);
  return row ?? null;
}

function corporateWordingFor(row: AuthorityRow, reference: string): string {
  const structure = /trust/i.test(row.subjectName ?? "") ? "trust" : "entity";
  return corporateAuthorityWording({
    service: serviceFromWordingVersion(row.wordingVersion),
    applicantName: row.subjectName ?? "",
    identifier: row.subjectIdentifier || "not issued",
    jurisdiction: row.subjectJurisdiction ?? "",
    representativeName: row.representativeName,
    capacity: row.capacity,
    reference,
    structure,
  });
}

/** CB07A: secure signing link to the authorised signatory (draft email wording; production sender is blocked until configured). */
async function sendCorporateSigningEmail(row: AuthorityRow, link: string, reference: string, idempotencyKey: string) {
  const service = serviceFromWordingVersion(row.wordingVersion);
  const mail = corporateAuthorityEmail({
    service,
    signatoryName: row.clientName,
    representativeName: row.representativeName,
    capacity: row.capacity,
    applicantName: row.subjectName ?? "the applicant",
    link,
  });
  await enqueueEmail({
    templateId: "E03",
    businessEvent: "authority.signature_requested",
    idempotencyKey,
    to: [row.clientEmail],
    vars: {
      "first name": row.clientName.split(/\s+/)[0] ?? "there",
      "case reference": reference,
      service: `${serviceLabel(service)} assessment`,
      "secure case link": link,
      "case task link": link,
    },
    subjectOverride: mail.subject,
    bodyOverride: mail.html,
  });
}

/** CB07A: when authority is accepted, the main contact (the representative) receives a resume link. */
async function notifyRepresentativeAccepted(row: AuthorityRow) {
  if (row.route !== "corporate" || !row.representativeEmail) return;
  const link = `${appBaseUrl()}/applicant/questionnaire?applicationId=${row.applicationId}`;
  const reference = row.applicationId.slice(0, 8).toUpperCase();
  await enqueueEmail({
    templateId: "E03",
    businessEvent: "authority.accepted",
    idempotencyKey: `authority:${row.id}:accepted`,
    to: [row.representativeEmail],
    vars: {
      "first name": row.representativeName.split(/\s+/)[0] ?? "there",
      "case reference": reference,
      service: `${serviceLabel(serviceFromWordingVersion(row.wordingVersion))} assessment`,
      "secure case link": link,
      "case task link": link,
    },
    subjectOverride: `Authority accepted for ${row.subjectName ?? "your assessment"}`,
    bodyOverride:
      `<p>Hello {first name},</p><p>The authority for ${row.subjectName ?? "the applicant"} has been accepted. ` +
      `You can now continue the full assessment: <a href="{secure case link}">resume your assessment</a>.</p>`,
  });
}

export function clientFacingAuthority(row: AuthorityRow) {
  const reference = row.applicationId.slice(0, 8).toUpperCase();
  const corporate = row.route === "corporate";
  return {
    status: effectiveStatus(row),
    route: row.route,
    serviceLabel: corporate ? serviceLabel(serviceFromWordingVersion(row.wordingVersion)) : "Private Banking",
    clientName: row.clientName,
    representativeName: row.representativeName,
    capacity: row.capacity,
    applicantName: corporate ? row.subjectName : null,
    reference,
    wording: corporate
      ? corporateWordingFor(row, reference)
      : authorityWordingPreview({
          clientName: row.clientName,
          representativeName: row.representativeName,
          capacity: row.capacity,
          reference,
        }),
    wordingVersion: row.wordingVersion,
    signedAt: row.decidedAt?.toISOString() ?? null,
    /** Corporate signature recorded (may still await SOPHIMA acceptance). */
    signed: Boolean(row.signatureSha256),
  };
}

/**
 * CB07A: signed corporate evidence awaits SOPHIMA acceptance unless verification is switched off
 * (AUTHORITY_SIGNATURE_VERIFICATION=off). Wording and signatory formalities are confirmed with SOPHIMA before launch.
 */
export function signatureNeedsVerification(): boolean {
  return process.env.AUTHORITY_SIGNATURE_VERIFICATION !== "off";
}

export async function clientDecideByToken(
  token: string,
  decision: "accepted" | "declined",
  signature?: { name: string; capacity: string }
) {
  const db = getDb();
  const row = await authorityByToken(token);
  if (!row) throw new Error("This link is not valid.");
  const status = effectiveStatus(row);
  const corporate = row.route === "corporate";
  if (status !== "pending") {
    // Repeat confirmations are idempotent: no duplicate record, no error for the same decision.
    if (status === decision) return row;
    throw new Error(status === "expired" ? "This link has expired." : "This request has already been decided.");
  }
  // Corporate signature recorded, awaiting acceptance: repeat signing is idempotent.
  if (corporate && decision === "accepted" && row.signatureSha256) return row;

  if (corporate && decision === "accepted") {
    if (!signature?.name.trim() || !signature.capacity.trim()) {
      throw new Error("Signatory name and capacity are required to sign.");
    }
    const signedAt = new Date();
    const evidence = sha256(`${row.id}|${signature.name.trim()}|${signature.capacity.trim()}|${signedAt.toISOString()}|${row.wordingVersion}`);
    const verified = !signatureNeedsVerification();
    const [updated] = await db
      .update(schema.representativeAuthorities)
      .set({
        signatureName: signature.name.trim(),
        signatureCapacity: signature.capacity.trim(),
        signatureSha256: evidence,
        ...(verified ? { status: "accepted", decidedAt: signedAt } : {}),
      })
      .where(and(eq(schema.representativeAuthorities.id, row.id), eq(schema.representativeAuthorities.status, "pending")))
      .returning();
    await db.insert(schema.auditEvents).values({
      action: "authority.client_signed",
      resourceType: "application",
      resourceId: row.applicationId,
      metadata: { authorityId: row.id, wordingVersion: row.wordingVersion, evidence, awaitingAcceptance: !verified },
    });
    if (verified && updated) await notifyRepresentativeAccepted(updated);
    return updated ?? row;
  }

  const [updated] = await db
    .update(schema.representativeAuthorities)
    .set({ status: decision, decidedAt: new Date() })
    .where(
      and(
        eq(schema.representativeAuthorities.id, row.id),
        eq(schema.representativeAuthorities.status, "pending")
      )
    )
    .returning();
  await db.insert(schema.auditEvents).values({
    action: `authority.client_${decision}`,
    resourceType: "application",
    resourceId: row.applicationId,
    metadata: { authorityId: row.id, wordingVersion: row.wordingVersion },
  });
  return updated ?? row;
}

/** Admin review of an uploaded authorisation. */
export async function adminDecideAuthority(params: {
  authorityId: string;
  decision: "accepted" | "declined";
  actorUserId: string;
  note?: string;
}) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.representativeAuthorities)
    .where(eq(schema.representativeAuthorities.id, params.authorityId))
    .limit(1);
  if (!row) throw new Error("Authority not found.");
  // Uploads are always reviewed; a corporate signature that awaits acceptance is reviewed here too.
  const signedAwaiting = row.route === "corporate" && row.method === "link" && Boolean(row.signatureSha256);
  if (row.method !== "upload" && !signedAwaiting) {
    throw new Error("Only uploaded authorisations or signed corporate requests are reviewed by SOPHIMA.");
  }
  if (row.status !== "pending") throw new Error("This request has already been decided.");
  const [updated] = await db
    .update(schema.representativeAuthorities)
    .set({
      status: params.decision,
      decidedAt: new Date(),
      decidedByUserId: params.actorUserId,
      decisionNote: params.note ?? null,
    })
    .where(eq(schema.representativeAuthorities.id, row.id))
    .returning();
  await db.insert(schema.auditEvents).values({
    actorUserId: params.actorUserId,
    action: `authority.admin_${params.decision}`,
    resourceType: "application",
    resourceId: row.applicationId,
    metadata: { authorityId: row.id },
  });
  if (params.decision === "accepted" && updated) await notifyRepresentativeAccepted(updated);
  return updated;
}
