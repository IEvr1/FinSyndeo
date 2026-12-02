/**
 * Legal Entity → Digital / Crypto Wallet configuration (Doc 06: CW01–CW11).
 *
 * Journey (flow ids): selector (1) → Quick Check (80) → Contact and authority (81) → Applicant details (82) →
 * Business activity (83) → Wallet requirements (84) → Digital assets and networks (85, optional) → Expected wallet
 * activity (86) → Funding and transfer profile (87) → Ownership and control (88) → Review and exclusions (40).
 * Crypto-only page ids 80–88 never collide with other routes (PB 19–25, CB 26–28, CO 30–39 / 70–72, MC 61–63,
 * FN 64–66).
 *
 * The route is company-only: an Individual route is never carried into this questionnaire (CW01.2).
 */

import { PAYMENT_ROUTES } from "@/lib/provider-apply/config";

/* ─── steps ─────────────────────────────────────────────────────────────── */

export const CRYPTO_STEP = {
  selector: 1,
  quickCheck: 80,
  contact: 81,
  entity: 82,
  business: 83,
  wallet: 84,
  assets: 85,
  activity: 86,
  funding: 87,
  ownership: 88,
  review: 40,
} as const;

/** Questionnaire page numbers in order (page 1 is the service selector and is not listed here). */
export const CRYPTO_FLOW_PAGES: readonly number[] = [
  CRYPTO_STEP.quickCheck,
  CRYPTO_STEP.contact,
  CRYPTO_STEP.entity,
  CRYPTO_STEP.business,
  CRYPTO_STEP.wallet,
  CRYPTO_STEP.assets,
  CRYPTO_STEP.activity,
  CRYPTO_STEP.funding,
  CRYPTO_STEP.ownership,
];

/** The full flow including the selector and the review (used by flows.ts). */
export const CRYPTO_FLOW: readonly number[] = [0, CRYPTO_STEP.selector, ...CRYPTO_FLOW_PAGES, CRYPTO_STEP.review];

/** Quick Check and contact/authority precede the numbered questionnaire. */
export const CRYPTO_PRE_STEPS: readonly number[] = [CRYPTO_STEP.selector, CRYPTO_STEP.quickCheck, CRYPTO_STEP.contact];

/** Everything after Quick Check and the contact/authority page is gated on accepted authority. */
export const CRYPTO_FULL_QUESTIONNAIRE_PAGES: readonly number[] = [
  CRYPTO_STEP.entity,
  CRYPTO_STEP.business,
  CRYPTO_STEP.wallet,
  CRYPTO_STEP.assets,
  CRYPTO_STEP.activity,
  CRYPTO_STEP.funding,
  CRYPTO_STEP.ownership,
  CRYPTO_STEP.review,
];

export const CRYPTO_STEP_LABELS: Record<number, string> = {
  [CRYPTO_STEP.quickCheck]: "Quick Check",
  [CRYPTO_STEP.contact]: "Contact and authority",
  [CRYPTO_STEP.entity]: "Applicant details",
  [CRYPTO_STEP.business]: "Business activity",
  [CRYPTO_STEP.wallet]: "Wallet requirements",
  [CRYPTO_STEP.assets]: "Digital assets and networks (optional)",
  [CRYPTO_STEP.activity]: "Expected wallet activity",
  [CRYPTO_STEP.funding]: "Funding and transfer profile",
  [CRYPTO_STEP.ownership]: "Ownership and control",
  [CRYPTO_STEP.review]: "Review and exclusions",
};

export const CRYPTO_STEP_EYEBROWS: Record<number, string> = {
  [CRYPTO_STEP.quickCheck]: "DIGITAL / CRYPTO WALLET · QUICK CHECK",
  [CRYPTO_STEP.contact]: "DIGITAL / CRYPTO WALLET",
  [CRYPTO_STEP.entity]: "LEGAL ENTITY · DIGITAL / CRYPTO WALLET",
};

/** Pages rendered by the crypto components (the generic dictionary renderer is bypassed for these). */
export const CRYPTO_CUSTOM_STEPS: readonly number[] = CRYPTO_FLOW_PAGES;

/** Pages that carry validation. */
export const CRYPTO_VALIDATED_STEPS: readonly number[] = CRYPTO_FLOW_PAGES;

/* ─── CW03 legal forms ──────────────────────────────────────────────────── */

export const CRYPTO_ENTITY_TYPES = [
  "Private limited company",
  "Public limited company",
  "Partnership",
  "Limited liability partnership",
  "Foundation",
  "Association",
  "Trust",
] as const;
export type CryptoEntityType = (typeof CRYPTO_ENTITY_TYPES)[number];

export type CryptoLegalForm =
  | "private_limited_company"
  | "public_limited_company"
  | "partnership"
  | "llp"
  | "foundation"
  | "association"
  | "trust"
  | "";

const FORM_ALIASES: Array<[CryptoLegalForm, string[]]> = [
  [
    "private_limited_company",
    [
      "private limited company",
      "private limited company (ltd)",
      "private limited company (ltd / llc)",
      "private limited company (ltd / llc or equivalent)",
      "private company",
      "limited company",
      "ltd",
      "llc",
      "ltd / llc",
    ],
  ],
  ["public_limited_company", ["public limited company", "plc", "public company", "public limited company (plc)", "listed company"]],
  ["partnership", ["partnership", "general partnership", "partnership (general)"]],
  ["llp", ["limited liability partnership", "limited liability partnership (llp)", "llp"]],
  ["foundation", ["foundation"]],
  ["association", ["association"]],
  ["trust", ["trust"]],
];

const FORM_LABEL: Record<Exclude<CryptoLegalForm, "">, CryptoEntityType> = {
  private_limited_company: "Private limited company",
  public_limited_company: "Public limited company",
  partnership: "Partnership",
  llp: "Limited liability partnership",
  foundation: "Foundation",
  association: "Association",
  trust: "Trust",
};

/** Resolves any stored label (including legacy shared labels) to a stable legal-form id. */
export function cryptoLegalFormId(raw: string): CryptoLegalForm {
  const low = String(raw ?? "").trim().toLowerCase();
  if (!low) return "";
  for (const [id, aliases] of FORM_ALIASES) if (aliases.includes(low)) return id;
  return "";
}

export function canonicalCryptoEntityType(raw: string): CryptoEntityType | "" {
  const id = cryptoLegalFormId(raw);
  return id ? FORM_LABEL[id] : "";
}

export function isCryptoEntityTypeAllowed(raw: string): boolean {
  return cryptoLegalFormId(raw) !== "";
}

/** Ownership branch used by validation, typed data and the Review (CW07). */
export type CryptoOwnershipBranch =
  | "company" // private limited company, or an unlisted PLC
  | "listed_plc"
  | "partnership" // partnership and LLP
  | "foundation"
  | "association"
  | "trust"
  | "";

export const CRYPTO_UNSUPPORTED_FORM_MESSAGE =
  "Please choose one of the listed legal forms. Other forms are not part of this Digital / Crypto Wallet route yet.";

/* ─── CW04 wallet services ──────────────────────────────────────────────── */

export const CRYPTO_SERVICES = [
  { id: "custody", label: "Wallets and custody", capability: "custody" },
  { id: "receive", label: "Receive crypto", capability: "receive" },
  { id: "send", label: "Send crypto", capability: "send" },
  { id: "buy", label: "Buy crypto with fiat", capability: "buy_with_fiat" },
  { id: "convert", label: "Convert crypto to fiat", capability: "convert_to_fiat" },
  { id: "exchange", label: "Crypto-to-crypto exchange", capability: "crypto_exchange" },
] as const;
export type CryptoServiceId = (typeof CRYPTO_SERVICES)[number]["id"];

export function cryptoServiceLabel(id: string): string {
  return CRYPTO_SERVICES.find((s) => s.id === id)?.label ?? id;
}

export function cwSvcKey(id: string) {
  return `cw-svc-${id}`;
}

export const CRYPTO_KEY_CONTROL = [
  { value: "provider_managed", label: "Provider-managed custody" },
  { value: "self_custody", label: "Self-custody connectivity" },
  { value: "no_preference", label: "No preference" },
] as const;

export const CRYPTO_FUNDS_OWNER = [
  { value: "own", label: "Own funds only" },
  { value: "client", label: "Client funds" },
  { value: "both", label: "Own funds and client funds" },
] as const;

export const CRYPTO_LEVELS = [
  { value: "required", label: "Must-have" },
  { value: "preferred", label: "Good to have" },
] as const;

/** Wallet requirement keys. */
export const CRYPTO_WALLET_KEYS = {
  keyControl: "cw-key-control",
  segregated: "cw-segregated",
  segregatedLevel: "cw-segregated-level",
  multiUser: "cw-multiuser",
  multiUserLevel: "cw-multiuser-level",
  api: "cw-api",
  apiLevel: "cw-api-level",
  fundsOwner: "cw-funds-owner",
  clientFundsExplanation: "cw-client-funds-explanation",
  receiveOwnWallet: "cw-receive-own-wallet",
  receiveThirdParty: "cw-receive-third-party",
  sendOwnWallet: "cw-send-own-wallet",
  sendThirdParty: "cw-send-third-party",
  thirdPartyPurpose: "cw-third-party-purpose",
} as const;

/* ─── CW05 fiat operations, assets and networks ─────────────────────────── */

/** Fiat operations. `buy` and `convert` come from the service choices; the other three are optional additions. */
export const CRYPTO_FIAT_OPERATIONS = [
  { id: "buy", label: "Buy crypto with fiat", service: "buy" },
  { id: "convert", label: "Convert crypto to fiat", service: "convert" },
  { id: "deposit", label: "Fiat deposits", optionalKey: "cw-fiat-deposits" },
  { id: "withdrawal", label: "Fiat withdrawals", optionalKey: "cw-fiat-withdrawals" },
  { id: "balance", label: "Fiat balances / accounts", optionalKey: "cw-fiat-balances" },
] as const;
export type CryptoFiatOperationId = (typeof CRYPTO_FIAT_OPERATIONS)[number]["id"];

export function cryptoFiatOperationLabel(id: string): string {
  return CRYPTO_FIAT_OPERATIONS.find((o) => o.id === id)?.label ?? id;
}

/** Stored list (JSON array of ISO codes) of fiat currencies requested for one operation. */
export function fiatCurrenciesKey(op: string) {
  return `cw-fiat-ccy-${op}`;
}
/** Stored list (JSON array of rail ids) accepted for one operation and currency. */
export function fiatRailsKey(op: string, code: string) {
  return `cw-fiat-rails-${op}-${code.toUpperCase()}`;
}
/** Optional multi-balance holding question; only valid for the balances operation. */
export const CRYPTO_MULTI_BALANCE_KEY = "cw-fiat-multi-balance";

export const CRYPTO_MAIN_FIAT = ["EUR", "GBP", "USD"] as const;

export function railsForCurrency(code: string) {
  return PAYMENT_ROUTES.filter((r) => r.currency === code.toUpperCase());
}

/** Maintained asset catalogue (CW05.1). Stable ids are shared with the provider side. */
export const CRYPTO_ASSETS = [
  { id: "BTC", label: "BTC (Bitcoin)", networks: ["Bitcoin", "Lightning Network"] },
  { id: "ETH", label: "ETH (Ether)", networks: ["Ethereum", "Arbitrum", "Optimism", "Base"] },
  { id: "USDT", label: "USDT (Tether)", networks: ["Ethereum", "Tron", "Solana", "Polygon", "BNB Smart Chain"] },
  { id: "USDC", label: "USDC (USD Coin)", networks: ["Ethereum", "Solana", "Polygon", "Base", "Arbitrum"] },
] as const;
export type CryptoAssetId = (typeof CRYPTO_ASSETS)[number]["id"];

export function assetKey(id: string) {
  return `cw-asset-${id}`;
}
export function assetNetworksKey(id: string) {
  return `cw-asset-nets-${id}`;
}
export const CRYPTO_OTHER_ASSET_KEYS = {
  selected: "cw-asset-other",
  name: "cw-asset-other-name",
  network: "cw-asset-other-network",
  reference: "cw-asset-other-ref",
} as const;

/* ─── CW06 expected activity and funding ────────────────────────────────── */

/** Operations that can carry expected monthly volume and count. */
export const CRYPTO_MEASURED_OPERATIONS = [
  { id: "receive", label: "Receive crypto" },
  { id: "send", label: "Send crypto" },
  { id: "buy", label: "Buy crypto with fiat" },
  { id: "convert", label: "Convert crypto to fiat" },
  { id: "exchange", label: "Crypto-to-crypto exchange" },
  { id: "deposit", label: "Fiat deposits" },
  { id: "withdrawal", label: "Fiat withdrawals" },
] as const;
export type CryptoMeasuredOperationId = (typeof CRYPTO_MEASURED_OPERATIONS)[number]["id"];

export function actKey(op: string, field: "volume" | "count" | "unknown") {
  return `cw-act-${op}-${field}`;
}

export const CRYPTO_ACTIVITY_KEYS = {
  initialBalance: "cw-initial-balance",
  initialBalanceUnknown: "cw-initial-balance-unknown",
} as const;

export const CRYPTO_FUNDING_SOURCES = [
  { id: "own_bank", label: "Own bank account" },
  { id: "own_exchange", label: "Own crypto held with an exchange / platform" },
  { id: "own_wallet", label: "Own self-hosted wallet" },
  { id: "third_party", label: "Third-party funding" },
] as const;
export type CryptoFundingSourceId = (typeof CRYPTO_FUNDING_SOURCES)[number]["id"];

export function fundingKey(id: string) {
  return `cw-funding-${id}`;
}

export const CRYPTO_FUNDING_KEYS = {
  platform: "cw-fund-platform",
  senderName: "cw-tp-sender",
  relationship: "cw-tp-relationship",
  sourceOfFunds: "cw-source-of-funds",
  ownBankAccount: "cw-own-bank-account",
  ownBankNote: "cw-own-bank-note",
  incoming: "cw-incoming-origins",
  incomingUnknown: "cw-incoming-unknown",
  outgoing: "cw-outgoing-destinations",
  outgoingUnknown: "cw-outgoing-unknown",
  corridorNote: "cw-corridor-note",
} as const;

export const CRYPTO_OWN_BANK_ANSWERS = [
  { value: "yes", label: "Yes" },
  { value: "not_yet", label: "Not yet" },
] as const;

export const CRYPTO_NO_SENSITIVE_NOTICE =
  "Please do not enter credentials, seed phrases, private keys, wallet addresses or payment-card details. This assessment only needs descriptive information.";

/* ─── CW01 Quick Check ──────────────────────────────────────────────────── */

export const CRYPTO_QC_PICKER = {
  industries: "cw-industries",
  scopeTypes: "cw-scope-types",
  scopeCountries: "cw-scope-countries",
  fiat: "cw-qc-fiat-currencies",
  /** Shared exclusion engine reads this picker id (PB07 lock/apply logic reused as-is). */
  exclusions: "pb-exclusions",
} as const;

export const CRYPTO_QC_KEYS = {
  mode: "cw-qc-mode",
  runAt: "cw-qc-run-at",
  savedAt: "cw-qc-saved-at",
  hash: "cw-qc-hash",
  noOptions: "cw-qc-no-options",
  notify: "cw-qc-notify-future",
  websiteDecision: "cw-qc-website-decision",
  websiteReviewed: "cw-website-reviewed",
  extractMeta: "cw-extract-meta",
  lookup: "cw-lookup",
  activityConfirmedFor: "cw-activity-confirmed-for",
  incorporationDateManual: "cw-incorporation-date-manual",
  holdingSubsidiaries: "cw-holding-subsidiaries",
  groupStructure: "cw-group-structure",
  exclusionsLocked: "pb-exclusions-locked",
} as const;

export const CRYPTO_QC_NOTICE = "These are preliminary results. The full assessment may show fewer options, including none.";
export const CRYPTO_QC_REFRESH_DAYS = 30;

export const CRYPTO_WEBSITE_STATUS = [
  { value: "available", label: "Website available" },
  { value: "under_development", label: "Under development" },
  { value: "not_applicable", label: "No website / not applicable" },
] as const;

/* ─── CW02 contact and authority ────────────────────────────────────────── */

export const CRYPTO_CONTACT_KEYS = {
  name: "contact-name",
  email: "contact-email",
  capacity: "representative-role",
  capacityOther: "representative-role-other",
  declaration: "representative-authority",
  privacyAck: "cw-privacy-ack",
  signatoryName: "cw-signatory-name",
  signatoryEmail: "cw-signatory-email",
  authorityStatus: "cw-authority-status",
} as const;

/** Capacities. An authorised director confirms capacity; an appropriate signatory role for the legal form too. */
export const CRYPTO_CAPACITIES = [
  "Director",
  "Partner / member",
  "Council member / trustee",
  "Employee",
  "Shareholder",
  "External lawyer",
  "External accountant",
  "Other",
] as const;

/** Officer capacity that suits each legal form (CW02.1: appropriate signatory role for the legal form). */
export const CRYPTO_OFFICER_CAPACITIES: Record<Exclude<CryptoLegalForm, "">, readonly string[]> = {
  private_limited_company: ["Director"],
  public_limited_company: ["Director"],
  partnership: ["Partner / member"],
  llp: ["Partner / member"],
  foundation: ["Council member / trustee", "Director"],
  association: ["Council member / trustee", "Director"],
  trust: ["Council member / trustee"],
};

export const CRYPTO_AUTHORITY_STATES = ["pending", "accepted", "declined", "expired"] as const;

/* ─── CW03 business ─────────────────────────────────────────────────────── */

/**
 * Trusts reuse `company-name` (trust name), `incorporation` (jurisdiction of establishment) and `incorporation-date`
 * (date of establishment), and add the governing law and the identifier (or the reason none exists).
 */
export const CRYPTO_TRUST_KEYS = {
  law: "cw-trust-law",
  identifier: "cw-trust-identifier",
  noIdentifier: "cw-trust-no-identifier",
  noIdentifierReason: "cw-trust-no-identifier-reason",
} as const;

/* ─── CW07 ownership and control ────────────────────────────────────────── */

export const CRYPTO_OWNERSHIP_KEYS = {
  persons: "cw-persons",
  entityHolders: "cw-entity-holders",
  roles: "cw-roles",
  fixedInterests: "cw-fixed-interests",
  listed: "cw-listed",
  exchange: "cw-listing-exchange",
  ticker: "cw-listing-ticker",
  listingUrl: "cw-listing-url",
  listingVerified: "cw-listing-verified",
  /** Trusts: whether a protector exists (explicit absence is an answer, not a gap). */
  protectorPresent: "cw-protector-present",
  unresolved: "cw-ownership-unresolved",
  clarification: "ownership-clarification",
} as const;

export const CRYPTO_HOLDING_OPTIONS = ["Directly", "Indirectly"] as const;
export const CRYPTO_COVERAGE_TARGET = 75;

export const CRYPTO_FOUNDATION_ROLES = [
  "Founder",
  "Council member / trustee",
  "Protector / guardian",
  "Beneficiary or class",
  "Other control",
] as const;
export const CRYPTO_ASSOCIATION_ROLES = ["Governing body", "Senior management", "Actual control"] as const;
export const CRYPTO_TRUST_ROLES = ["Settlor", "Trustee", "Protector", "Beneficiary or class", "Other control"] as const;

/** Roles held as a class or by description (no personal identity fields required). */
export const CRYPTO_CLASS_ROLES = new Set<string>(["Beneficiary or class"]);

export function cryptoOwnershipBranch(form: CryptoLegalForm, listed: string): CryptoOwnershipBranch {
  switch (form) {
    case "private_limited_company":
      return "company";
    case "public_limited_company":
      return listed === "Yes" ? "listed_plc" : "company";
    case "partnership":
    case "llp":
      return "partnership";
    case "foundation":
      return "foundation";
    case "association":
      return "association";
    case "trust":
      return "trust";
    default:
      return "";
  }
}

export function cryptoRolesFor(branch: CryptoOwnershipBranch): readonly string[] {
  if (branch === "foundation") return CRYPTO_FOUNDATION_ROLES;
  if (branch === "association") return CRYPTO_ASSOCIATION_ROLES;
  if (branch === "trust") return CRYPTO_TRUST_ROLES;
  return [];
}

/* ─── CW08 / CW10 review states and messages ────────────────────────────── */

export const CRYPTO_NO_PROVIDER_MESSAGE = "Currently, we do not have a provider that meets your requirements.";
export const CRYPTO_EXCLUSIONS_COPY = "Add any financial institutions you do not want included in your matching results.";

/* ─── retired / inactive keys ───────────────────────────────────────────── */

/**
 * Keys from the previous generic crypto shell that are never active in this route. Stored values stay as inactive
 * history only: they never reach validation, typed data or matching (CW05.2: conversion-pair rows are removed).
 */
export const CRYPTO_RETIRED_KEYS = [
  "cw-conversion-pairs",
  "cw-pair-source",
  "cw-pair-target",
  "cw-pair-volume",
  "onboarding-no-preference",
  "onboarding-method",
  "group-same-institution",
  "group-ubo-personal",
] as const;

/* ─── text quality ──────────────────────────────────────────────────────── */

const FILLERS = new Set(["n/a", "na", "none", "test", "asdf", "xxx", "tba", "tbd", ".", "-", "--", "nothing", "no", "x"]);

/** Reject one-letter, whitespace and obvious filler answers on narrative fields. Never applied to names or identifiers. */
export function isMeaningfulCwText(text: unknown, minChars = 8): boolean {
  const t = String(text ?? "").trim();
  if (t.length < minChars) return false;
  if (/^(.)\1+$/i.test(t)) return false;
  if (FILLERS.has(t.toLowerCase())) return false;
  if (!/[a-z]/i.test(t)) return false;
  return true;
}

/** The one business activity description: stricter than a note (CW03.3). */
export function isMeaningfulCwActivity(text: unknown): boolean {
  const t = String(text ?? "").trim();
  if (!isMeaningfulCwText(t, 20)) return false;
  return t.split(/\s+/).filter(Boolean).length >= 3;
}

/** Whole-number (transaction count) parse. */
export function wholeNumber(raw: unknown): number | null {
  const s = String(raw ?? "").replace(/[,\s]/g, "");
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}
