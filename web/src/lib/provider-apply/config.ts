import countries from "@/data/countries.json";
import { industryLabels } from "@/lib/catalogues/industries";

export const PROVIDER_COUNTRIES = countries;

export const EU = [
  "Austria",
  "Belgium",
  "Bulgaria",
  "Croatia",
  "Cyprus",
  "Czechia",
  "Denmark",
  "Estonia",
  "Finland",
  "France",
  "Germany",
  "Greece",
  "Hungary",
  "Ireland",
  "Italy",
  "Latvia",
  "Lithuania",
  "Luxembourg",
  "Malta",
  "Netherlands",
  "Poland",
  "Portugal",
  "Romania",
  "Slovakia",
  "Slovenia",
  "Spain",
  "Sweden",
];

/**
 * PR04: Accepted, Case by case, Prohibited or Not confirmed. The stored codes stay yes / review / no / unknown for the
 * matching engine; the legacy "edd" code is read as Case by case (see `decisionFromStatus` in pr-config).
 */
export const STATUS_OPTIONS: Array<[string, string]> = [
  ["unknown", "Not confirmed"],
  ["yes", "Accepted"],
  ["review", "Case by case"],
  ["no", "Prohibited"],
];

/** Stable payment-route catalogue (currency + rail). Currency alone does not imply a route. */
export const PAYMENT_ROUTES: Array<{ id: string; currency: string; label: string }> = [
  { id: "eur_sepa", currency: "EUR", label: "EUR SEPA credit transfers" },
  { id: "eur_sepa_instant", currency: "EUR", label: "EUR SEPA Instant" },
  { id: "eur_swift", currency: "EUR", label: "EUR international transfers via SWIFT" },
  { id: "eur_target", currency: "EUR", label: "EUR payments through TARGET / T2" },
  { id: "gbp_fps", currency: "GBP", label: "GBP Faster Payments (FPS)" },
  { id: "gbp_chaps", currency: "GBP", label: "GBP CHAPS" },
  { id: "gbp_swift", currency: "GBP", label: "GBP SWIFT" },
  { id: "usd_ach", currency: "USD", label: "USD ACH" },
  { id: "usd_fedwire", currency: "USD", label: "USD Fedwire" },
  { id: "usd_swift", currency: "USD", label: "USD SWIFT" },
];

export const BANK_ACCOUNT_OFFERINGS = [
  "Operating / commercial bank accounts",
  "Dedicated client-funds / safeguarding accounts",
] as const;

export const AGREEMENT_STATUS_OPTIONS = [
  "Signed and current",
  "Signed — status needs confirmation",
  "In progress",
  "Not yet arranged",
] as const;

/** PR03: seven families. Crypto & Digital Asset Services (PR09) and Operational software & infrastructure (PR10) sit in
 *  the same selector as the five original families. */
export const FAMILIES: Record<string, string> = {
  bank: "Business bank accounts",
  merchant: "Merchant accounts",
  private: "Private banking",
  finance: "Financing",
  correspondent: "Correspondent / payment accounts",
  crypto: "Crypto & Digital Asset Services",
  tools: "Operational software & infrastructure",
};

export const FAMILY_ORDER = ["bank", "merchant", "private", "finance", "correspondent", "crypto", "tools"] as const;

/** PR01: shared institution catalogue. PSP appears once; standalone Fund Manager / AIFM is not an institution type. */
export const INSTITUTION_TYPES = [
  "Acquiring bank",
  "Commercial bank",
  "Private bank",
  "Commercial & private bank",
  "Electronic money institution (EMI)",
  "Payment institution",
  "Payment service provider (PSP)",
  "Money services business (MSB)",
  "Crypto-asset service provider (CASP)",
  "Virtual asset service provider (VASP)",
  "Investment firm",
  "Lender / financing provider",
  "Investment Fund / Private Debt Fund",
];

export const MERCHANT_CRYPTO_SERVICES = [
  "Fiat-to-crypto purchases (on-ramp)",
  "Crypto-to-fiat sales (off-ramp)",
  "Crypto payments accepted from customers",
  "Settlement to merchants in crypto",
];

/**
 * Service / facility labels per family (stored in `offer.data.services`). Doc 07: business accounts collect only the
 * shared facilities (account structure, currencies and rails live under industry eligibility); Merchant opens Online
 * payments and In-person POS; Financing lists the 14 product tabs; Correspondent drops Payment clearing and settlement.
 */
export const SERVICES: Record<string, string[]> = {
  bank: ["Corporate cards", "Savings / fixed deposits", "Foreign exchange (FX)"],
  merchant: ["Online payments", "In-person POS"],
  private: [
    "Personal banking accounts",
    "Foreign exchange (FX)",
    "Savings / fixed-term deposits",
    "Investment advice / management",
    "Securities custody",
  ],
  finance: [
    "Business loans",
    "Credit facilities / credit lines",
    "Trade finance",
    "Lombard / asset-backed lending",
    "Project finance",
    "Shipping / vessel finance",
    "Private Debt / Direct Lending",
    "Venture Debt",
    "Mezzanine",
    "Bridge",
    "Real Estate Debt",
    "Crypto-Backed Lending",
    "DeFi Lending / Borrowing",
    "Other Specialised Debt Financing",
  ],
  correspondent: [
    "API connectivity",
    "Bulk payments",
    "Foreign exchange (FX)",
    "Cross-border collection and payouts",
    "Banking-as-a-Service (BaaS)",
    "White Label",
    "Card issuing for clients",
    "Crypto on-ramp",
    "Crypto off-ramp",
    "Fixed-term deposits (own funds)",
  ],
  crypto: [
    "Custody / wallets",
    "Non-custodial connectivity",
    "Send and receive",
    "Crypto-to-crypto exchange",
    "Fiat-to-crypto",
    "Crypto-to-fiat",
    "Fiat deposits",
    "Fiat withdrawals",
    "Fiat balances",
  ],
  tools: [
    "Core banking or payments software",
    "Customer onboarding and identity verification",
    "Business verification (KYB)",
    "Compliance and monitoring tools",
    "Banking-as-a-Service (BaaS)",
  ],
};

export const BAAS_DESCRIPTION =
  "Banking or payment capabilities supplied to other businesses through an integration or platform. BaaS is not synonymous with a correspondent account and does not automatically include SWIFT, SEPA, cards or third-party fund holding.";

/** G01 — main fiat + Multicurrency + structured Other (ISO under Other). */
export const CURRENCY_OPTIONS = ["EUR", "GBP", "USD", "Multicurrency", "Other"];

/** Merchant processing may name additional ISO fiat currencies under Other. */
export const MERCHANT_CURRENCY_OPTIONS = ["EUR", "GBP", "USD", "Multicurrency", "Other"];

export function servicesLegend(family: string): string {
  switch (family) {
    case "bank":
      return "Banking facilities currently available";
    case "merchant":
      return "Merchant payment services currently available";
    case "private":
      return "Private banking services currently available";
    case "finance":
      return "Financing facilities currently available";
    case "correspondent":
      return "Services currently available to financial institutions";
    case "crypto":
      return "Crypto and digital-asset services currently offered";
    case "tools":
      return "Tools currently offered";
    default:
      return "Services currently available";
  }
}

export function currenciesLegend(family: string): string {
  switch (family) {
    case "merchant":
      return "Payment acceptance currencies";
    case "finance":
      return "Financing currencies";
    case "private":
      return "Available account currencies";
    default:
      return "Available currencies";
  }
}

export const ONBOARDING_METHODS = [
  "Remote — online identity verification",
  "Remote — recorded video identification",
  "Remote — live video interview",
  "In-person onboarding",
  "Other — please specify",
];

export const REFERRAL_METHODS = [
  "Email introduction",
  "Referral link — applicant completes the application",
  "Introducer portal — SOPHIMA submits on the applicant's behalf",
  "Provider pre-approval form",
  "Other — please specify",
];

export const REFERRAL_ATTRIBUTION = [
  "Written acknowledgement by email",
  "Unique SOPHIMA referral link / code",
  "Recorded through the introducer portal",
  "Other — please specify",
];

/** G08 — labels from shared catalogue (no generic Other). */
export const INDUSTRIES = industryLabels();

export const ENTITY_TYPES = [
  "Private limited company (Ltd / LLC or equivalent)",
  "Public limited company (PLC or equivalent)",
  "Partnership",
  "Limited liability partnership (LLP)",
  "Association",
  "Foundation",
  "Other legal entity",
];

export const CORPORATE_ACCOUNT_AVAILABILITY = [
  "Offered without requiring a UBO personal account",
  "Offered only if a UBO first opens a personal account",
  "Case-by-case",
];

export const STEP_ORDER = [0, 1, 2, 3, 5, 7, 8] as const;

export const STEP_LABELS = [
  "Institution",
  "Authorisation",
  "Products",
  "Eligibility",
  "Payments & onboarding",
  "Partnership",
  "Review",
] as const;

export const STEP_TITLES = [
  "Your institution",
  "Authorisation & operating entities",
  "What can you offer?",
  "Which clients can you support?",
  "Payments, limits & onboarding",
  "Working with SOPHIMA",
  "Review your provider profile",
] as const;

export const STEP_LEADS = [
  "Start with your institution website, or enter the legal identity manually. SOPHIMA verifies your entity separately.",
  "Record each authorisation once, with the holding legal entity, scope and delivery arrangement.",
  "Enter common details once. Separate products where eligibility or terms differ.",
  "Record one shared industry and country acceptance policy for the selected services.",
  "Enter common onboarding and payment limits once across selected account services.",
  "Referral agreement, introduction recipients and benefits. Activation remains subject to SOPHIMA verification.",
  "Review each section, make the declaration and submit for SOPHIMA verification and publication review.",
] as const;

export const DRAFT_STORAGE_KEY = "finsyndeo-whole-review-provider-draft-v1";
