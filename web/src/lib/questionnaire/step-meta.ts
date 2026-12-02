import { FINANCE_STEP_LABELS } from "./financing-config";
import { CO_STEP_EYEBROWS, CO_STEP_TITLES as CO_JOURNEY_TITLES } from "./correspondent-config";
import { CRYPTO_STEP_EYEBROWS, CRYPTO_STEP_LABELS } from "./crypto-config";
import { LE_BANK_STEP_EYEBROWS, LE_BANK_STEP_LABELS } from "./legal-entity-bank-config";

export const STEP_LABELS: Record<number, string> = {
  0: "Start",
  1: "Applicant type",
  2: "Business activity",
  3: "Account & flows",
  4: "Ownership and control",
  5: "Contact and onboarding",
  7: "Payment channels and integration",
  8: "Customer markets and processing volumes",
  9: "Processing history",
  10: "Pricing and additional requirements",
  11: "Settlement",
  12: "Financing need",
  13: "Business and project",
  14: "Financing and security",
  19: "Quick Check",
  20: "Personal details",
  21: "Banking needs and existing relationships",
  22: "Background",
  23: "Initial funding and transfers",
  24: "Main contact and authority",
  25: "FX and crypto activity",
  30: "Institution profile",
  31: "Underlying clients",
  32: "Services & flows",
  33: "Compliance",
  39: "Existing banking",
  40: "Your assessment summary",
};

/** MC01: Merchant acquiring order. Pages 3, 5 and 10 are retired; 61-63 are merchant-only pages. */
const MERCHANT_STEP_TITLES: Record<number, string> = {
  1: "Applicant type",
  61: "Quick Check",
  62: "Contact and authority",
  63: "Entity details",
  2: "Business activity",
  7: "Payment channels and integration",
  8: "Customer markets and payment methods",
  9: "Processing history",
  11: "Settlement",
  4: "Ownership and control",
  40: "Review and exclusions",
};

const ENTITY_STEP_TITLE = "Entity details";
/** CR: correspondent journey naming (page 5 Contact and onboarding is retired for this route). */
const CO_STEP_TITLES: Record<number, string> = { 1: "Applicant type", ...CO_JOURNEY_TITLES };

export function stepTitleForRoute(
  step: number,
  personal: boolean,
  applicantKind: string,
  accountType = ""
): string {
  // LE01: Legal entity → Business bank account journey naming.
  if (applicantKind === "company" && accountType === "bank" && LE_BANK_STEP_LABELS[step]) {
    return LE_BANK_STEP_LABELS[step];
  }
  // FN00-FN13: Financing journey naming (page ids 64-66 are financing-only).
  if (applicantKind === "company" && accountType === "financing") {
    if (step === 1) return "Applicant type";
    if (FINANCE_STEP_LABELS[step]) return FINANCE_STEP_LABELS[step];
  }
  // CW01-CW08: Digital / Crypto Wallet journey naming (page ids 80-88 are crypto-only).
  if (applicantKind === "company" && accountType === "crypto") {
    if (step === 1) return "Applicant type";
    if (CRYPTO_STEP_LABELS[step]) return CRYPTO_STEP_LABELS[step];
  }
  // MC01 / MB01: merchant and combined journey naming.
  if (
    applicantKind === "company" &&
    (accountType === "merchant" || accountType === "both") &&
    MERCHANT_STEP_TITLES[step]
  ) {
    return MERCHANT_STEP_TITLES[step];
  }
  if (applicantKind === "institution" && CO_STEP_TITLES[step]) {
    return CO_STEP_TITLES[step];
  }
  if (step === 1 && !personal && applicantKind === "company") {
    return ENTITY_STEP_TITLE;
  }
  if (step === 1 && personal) {
    return "Applicant type";
  }
  if (step === 20 && personal) {
    return "Personal details";
  }
  return stepTitle(step);
}

export const STEP_EYEBROWS: Record<number, string> = {
  0: "START",
  1: "STEP 1 · APPLICANT TYPE",
  19: "PRIVATE BANKING · QUICK CHECK",
  20: "PRIVATE BANKING",
  24: "PRIVATE BANKING",
  61: "MERCHANT ACQUIRING · QUICK CHECK",
  62: "MERCHANT ACQUIRING",
  63: "LEGAL ENTITY · MERCHANT ACQUIRING",
  64: "FINANCING · QUICK CHECK",
  65: "FINANCING",
  66: "LEGAL ENTITY · FINANCING",
  30: "FINANCIAL INSTITUTION",
  ...CO_STEP_EYEBROWS,
  ...CRYPTO_STEP_EYEBROWS,
  40: "REVIEW",
};

export function stepTitle(step: number): string {
  return STEP_LABELS[step] ?? `Step ${step}`;
}

export function stepEyebrow(step: number, personal: boolean, leBank = false): string {
  if (leBank && LE_BANK_STEP_EYEBROWS[step]) return LE_BANK_STEP_EYEBROWS[step];
  if (step === 1 && personal) return "PRIVATE BANKING";
  return STEP_EYEBROWS[step] ?? `STEP · ${STEP_LABELS[step] ?? step}`;
}
