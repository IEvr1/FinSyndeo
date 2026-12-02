/**
 * PB02 — client authority wording (DRAFT). SOPHIMA must approve the wording and verification procedure before launch.
 * The version string is recorded with each authority so later wording changes never rewrite history.
 *
 * CB07A — corporate limited authorisation (DRAFT). Wording and signatory formalities are confirmed with SOPHIMA
 * before launch; the version recorded with each request keeps earlier wording intact.
 */

export const AUTHORITY_WORDING_VERSION = "PB-AUTH-2026-11-19-DRAFT";
export const AUTHORITY_SCOPE =
  "Limited to this Private Banking assessment and its related introductions. Does not authorise opening or operating an account, transferring funds or accepting an institution's terms.";
export const AUTHORITY_LINK_TTL_DAYS = 14;

export function authorityWordingPreview(p: {
  clientName: string;
  representativeName: string;
  capacity: string;
  reference: string;
}): string {
  return (
    `I, ${p.clientName}, authorise ${p.representativeName}, acting as ${p.capacity}, to provide information to ` +
    `SOPHIMA LTD through SOPHIMA AI, manage my Private Banking assessment ${p.reference}, and request selected ` +
    `introductions and approve relevant profile sharing for those introductions on my behalf. This authority is ` +
    `limited to this assessment and its related introductions. It does not authorise opening or operating an ` +
    `account, transferring funds or accepting an institution's terms.`
  );
}

/* ─── CB07A corporate authority ──────────────────────────────────────────── */

export const CORPORATE_AUTHORITY_WORDING_VERSION = "CB-AUTH-2026-11-19-DRAFT";
export const CORPORATE_AUTHORITY_SCOPE =
  "Limited to this Business Bank Account assessment and related introductions. Does not authorise opening or operating accounts, transferring funds or accepting a provider's financial terms.";

/**
 * MC02: the same corporate authority component serves Merchant Acquiring. The service is recorded in the wording
 * version prefix of each row (`MC-` = merchant), so no schema change is needed and history is never rewritten.
 */
export type AuthorityService = "bank" | "merchant" | "financing" | "correspondent" | "crypto";
export const MERCHANT_AUTHORITY_WORDING_VERSION = "MC-AUTH-2026-11-19-DRAFT";
export const MERCHANT_AUTHORITY_SCOPE =
  "Limited to supplying the client profile, assessment/matching and requested Merchant Acquiring introductions for this assessment. Does not authorise opening or operating accounts, transferring funds or accepting a financial institution's terms.";

/**
 * FN00A: the same corporate authority component serves Financing. The wording version prefix `FN-` selects the
 * Financing wording and email; wording and signatory formalities are approved with SOPHIMA before launch.
 */
export const FINANCING_AUTHORITY_WORDING_VERSION = "FN-AUTH-2026-11-19-DRAFT";
export const FINANCING_AUTHORITY_SCOPE =
  "Limited to this Financing assessment and related financing introductions. Does not authorise borrowing, granting security, transferring funds or accepting a provider's terms.";

/**
 * CR00A: the same corporate authority component serves the Financial institution Correspondent / Payment Account
 * route. The wording version prefix `CR-` selects its wording and email; SOPHIMA approves wording and formalities
 * before launch.
 */
export const CORRESPONDENT_AUTHORITY_WORDING_VERSION = "CR-AUTH-2026-11-19-DRAFT";
export const CORRESPONDENT_AUTHORITY_SCOPE =
  "Limited to this Correspondent / Payment Account assessment and its related introductions, including requested operational tools. Does not authorise opening or operating accounts, transferring funds or accepting a provider's financial terms.";

/**
 * CW02: the same corporate authority component serves the Digital / Crypto Wallet route. The wording version prefix
 * `CW-` selects its wording and email; SOPHIMA approves the wording and signatory formalities before launch.
 */
export const CRYPTO_AUTHORITY_WORDING_VERSION = "CW-AUTH-2026-11-19-DRAFT";
export const CRYPTO_AUTHORITY_SCOPE =
  "Limited to this Digital / Crypto Wallet assessment and related introductions. Does not authorise opening or operating a wallet or account, transferring assets, or accepting a provider's terms.";

export function serviceFromWordingVersion(version: string | null | undefined): AuthorityService {
  const v = String(version ?? "");
  if (v.startsWith("CW-")) return "crypto";
  if (v.startsWith("CR-")) return "correspondent";
  if (v.startsWith("MC-")) return "merchant";
  if (v.startsWith("FN-")) return "financing";
  return "bank";
}

export function serviceLabel(service: AuthorityService | undefined): string {
  if (service === "financing") return "Financing";
  if (service === "crypto") return "Digital / Crypto Wallet";
  if (service === "correspondent") return "Correspondent / Payment Account";
  return service === "merchant" ? "Merchant Acquiring" : "Business Bank Account";
}

export type CorporateWordingParams = {
  service?: AuthorityService;
  applicantName: string;
  identifier: string;
  jurisdiction: string;
  representativeName: string;
  capacity: string;
  reference: string;
  /** Structure-appropriate wording for trusts and other arrangements. */
  structure?: "entity" | "trust" | "other";
};

export function corporateAuthorityWording(p: CorporateWordingParams): string {
  const onBehalf =
    p.structure === "trust"
      ? `On behalf of the trustees of ${p.applicantName}, trust reference ${p.identifier} governed by the law of ${p.jurisdiction}`
      : p.structure === "other"
        ? `On behalf of ${p.applicantName} (${p.jurisdiction}), reference ${p.identifier}, and as a person authorised to bind this arrangement`
        : `On behalf of ${p.applicantName}, registration/reference ${p.identifier} in ${p.jurisdiction}`;
  if (p.service === "crypto") {
    // CW02.4 wording (draft; SOPHIMA approves the wording and formalities before launch).
    return (
      `${onBehalf}, I authorise ${p.representativeName}, acting as ${p.capacity}, to provide information to ` +
      `SOPHIMA LTD through SOPHIMA AI, communicate about Digital / Crypto Wallet assessment ${p.reference}, and ` +
      `request selected introductions for this assessment. This authority is limited to this assessment and related ` +
      `introductions. It does not authorise opening or operating a wallet or account, transferring assets, or ` +
      `accepting a provider's terms.`
    );
  }
  if (p.service === "financing") {
    // FN00A.4 wording (draft; SOPHIMA approves the text and formalities before launch).
    return (
      `${onBehalf}, I authorise ${p.representativeName}, acting as ${p.capacity}, to provide information to ` +
      `SOPHIMA LTD through SOPHIMA AI, communicate about Financing assessment ${p.reference} and request selected ` +
      `financing introductions. This covers this assessment and related introductions only. It does not authorise ` +
      `borrowing, granting security, transferring funds or accepting a provider's terms.`
    );
  }
  if (p.service === "correspondent") {
    // CR00A.4 wording (draft; SOPHIMA approves the text and signatory formalities before launch).
    return (
      `${onBehalf}, I authorise ${p.representativeName}, acting as ${p.capacity}, to provide relevant information to ` +
      `SOPHIMA LTD through SOPHIMA AI, communicate about assessment ${p.reference} and request selected ` +
      `Correspondent / Payment Account and related operational tools introductions on the applicant's behalf, ` +
      `where requested. This authorisation covers this assessment and its related introductions only. It does ` +
      `not authorise opening or operating accounts, transferring funds, or accepting a provider's financial terms.`
    );
  }
  if (p.service === "merchant") {
    // MC02.6 wording (draft; SOPHIMA approves before launch).
    return (
      `${onBehalf}, I authorise ${p.representativeName}, acting as ${p.capacity}, to provide information to ` +
      `SOPHIMA LTD through SOPHIMA AI, communicate about assessment ${p.reference} and request selected Merchant ` +
      `Acquiring introductions on the applicant's behalf. This covers this assessment and its related ` +
      `introductions only. It does not authorise opening or operating accounts, transferring funds or accepting a ` +
      `financial institution's terms.`
    );
  }
  return (
    `${onBehalf}, I authorise ${p.representativeName}, acting as ${p.capacity}, to provide information to ` +
    `SOPHIMA LTD through SOPHIMA AI, communicate about assessment ${p.reference} and request selected Business ` +
    `Bank Account introductions on the applicant's behalf. This authority covers this assessment and related ` +
    `introductions only. It does not authorise opening or operating accounts, transferring funds or accepting a ` +
    `provider's financial terms.`
  );
}

/** Signatory fields collected on the signing page: name, capacity, signature and date. */
export const CORPORATE_SIGNATORY_FIELDS = ["Name", "Capacity", "Signature", "Date"] as const;

export function corporateAuthorityEmail(p: {
  signatoryName: string;
  representativeName: string;
  capacity: string;
  applicantName: string;
  link: string;
  service?: AuthorityService;
}): { subject: string; text: string; html: string } {
  // MC02.5 for Merchant Acquiring: "... has asked to complete a Merchant Acquiring assessment for [Applicant] ..."
  const text =
    `Hello ${p.signatoryName}, ${p.representativeName}, acting as ${p.capacity}, has asked to complete a ${serviceLabel(p.service)} ` +
    `assessment for ${p.applicantName} through SOPHIMA AI. Please review and sign the limited authorisation ` +
    `using this secure link: ${p.link}. If you did not expect this request, you can ignore it or contact SOPHIMA.`;
  return {
    subject: `Authorisation request for ${p.applicantName}`,
    text,
    html: `<p>${text.replace(p.link, `<a href="${p.link}">${p.link}</a>`)}</p>`,
  };
}

export type AuthorityRequestLike = { status: string; method: string; clientEmail: string; route?: string };

/**
 * Decide what a new authority request should do. An accepted authority (for example an accepted uploaded power of
 * attorney) never triggers a signature request; a live pending request is never duplicated, but a pending signing link
 * may be resent to the same signatory.
 */
export function decideAuthorityRequest(
  existing: AuthorityRequestLike | null,
  req: { route: "private" | "corporate"; clientEmail: string; method: "upload" | "link"; resend?: boolean }
): "create" | "duplicate" | "resend" {
  if (!existing) return "create";
  const sameEmail = existing.clientEmail.trim().toLowerCase() === req.clientEmail.trim().toLowerCase();
  if (existing.status === "accepted" && (req.route === "corporate" || sameEmail)) return "duplicate";
  if (existing.status === "pending" || existing.status === "expired") {
    if (req.resend && existing.method === "link" && req.method === "link" && sameEmail) return "resend";
    if (existing.status === "pending" && sameEmail) return "duplicate";
  }
  return "create";
}
