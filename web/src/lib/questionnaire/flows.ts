import { CO_FLOW } from "./correspondent-config";
import { CRYPTO_FLOW } from "./crypto-config";
import type { DictionaryRoute, QuestionnaireValues } from "./types";
import { resolveMerchantServiceScope } from "./validate-merchant";

export function resolveDictionaryRoute(values: QuestionnaireValues): DictionaryRoute {
  const applicant = String(values.applicant ?? "company");
  if (applicant === "individual") return "individual";
  if (applicant === "institution") return "institution";
  const accountType = String(values["account-type"] ?? "bank");
  if (accountType === "merchant") {
    // G01: merchant is never combined with banking. A legacy "both" draft keeps its stored route string only.
    return resolveMerchantServiceScope(values) === "both" ? "both" : "merchant";
  }
  if (accountType === "both") return "both";
  if (accountType === "financing") return "financing";
  if (accountType === "crypto") return "crypto";
  return "bank";
}

export function isPersonalFlow(values: QuestionnaireValues): boolean {
  return String(values.applicant ?? "") === "individual";
}

/** Legal entity → Business bank account (LE01) uses the custom legal-entity-bank module. */
export function isLegalEntityBankFlow(values: QuestionnaireValues): boolean {
  return String(values.applicant ?? "") === "company" && String(values["account-type"] ?? "") === "bank";
}

/** Merchant acquiring (MC01). Legacy "both" drafts are accepted so they can still be resumed. */
export function isMerchantFlow(values: QuestionnaireValues): boolean {
  const accountType = String(values["account-type"] ?? "");
  return String(values.applicant ?? "") === "company" && (accountType === "merchant" || accountType === "both");
}

/**
 * Merchant / combined navigation (MC01, MC17, MC18, MB01–MB02):
 * - Merchant-only: no Existing banking (39); bank step omitted
 * - Combined: merchant steps, then Bank account requirements (3) after Settlement (11), then ownership
 * - Bank-only: keeps Account & flows (3) and Existing banking (39 / LE10)
 */
export function getQuestionnaireFlow(values: QuestionnaireValues): number[] {
  const personal = isPersonalFlow(values);
  if (personal) {
    // PB01 Quick Check (19) -> PB02 main contact & authority (24) -> full questionnaire 20-23, 25 -> review.
    return [0, 1, 19, 24, 20, 21, 22, 23, 25, 40];
  }

  const applicant = String(values.applicant ?? "company");
  const accountType = String(values["account-type"] ?? "bank");

  if (applicant === "institution") {
    // CR: selector -> Quick Check (70) -> Main contact and authority (71) -> Institution details (72) ->
    // profile, underlying clients, services & flows, compliance, existing relationships, ownership -> Review.
    // Contact and onboarding (5) is retired for this route (CR07).
    return [...CO_FLOW];
  }

  if (accountType === "financing") {
    // FN00-FN13: selector -> Quick Check (64) -> Contact and authority (65) -> Entity details (66) -> Business
    // activity (2) -> Financing need (12) -> Business and project (13) -> Financing and security (14) -> Current
    // banking (39) -> Ownership and control (4) -> Relationship language (5) -> Review (40).
    return [0, 1, 64, 65, 66, 2, 12, 13, 14, 39, 4, 5, 40];
  }

  // CW — Company digital crypto wallet (full steps land in Doc 06; shared shell for now).
  if (accountType === "crypto") {
    // CW01-CW08: selector -> Quick Check (80) -> Contact and authority (81) -> Applicant details (82) -> Business
    // activity (83) -> Wallet requirements (84) -> Digital assets and networks (85) -> Expected wallet activity (86)
    // -> Funding and transfer profile (87) -> Ownership and control (88) -> Review (40). Page ids 80-88 are crypto-only.
    return [...CRYPTO_FLOW];
  }

  if (accountType === "merchant" || accountType === "both") {
    // MC01 order: Quick Check (61) -> contact and authority (62) -> Entity (63) -> Business activity (2) ->
    // Payment channels (7) -> Markets and payment methods (8) -> Processing history (9) -> Settlement (11) ->
    // Ownership and control (4) -> Review (40). Pricing (10), Contact and onboarding (5) and the combined
    // Bank account requirements (3) were removed (MC07 / G01); a legacy "both" draft resumes on the same flow.
    return [0, 1, 61, 62, 63, 2, 7, 8, 9, 11, 4, 40];
  }

  // Bank-only legal-entity route (CB00–CB07A): route selector -> Quick Check -> main contact & authority ->
  // Entity details -> Business activity -> Account and flows -> Current banking -> Ownership -> Onboarding -> Review.
  return [0, 1, 26, 27, 28, 2, 3, 39, 4, 5, 40];
}

export function apiRouteFromValues(values: QuestionnaireValues): string {
  return resolveDictionaryRoute(values);
}
