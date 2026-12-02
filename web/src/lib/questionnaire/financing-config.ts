/**
 * Legal Entity → Financing configuration (Doc 05: FN00–FN18, FN00A).
 *
 * Journey (flow ids): selector (1) → Quick Check (64) → Contact and authority (65) → Entity details (66) →
 * Business activity (2) → Financing need (12) → Business and project (13) → Financing and security (14) →
 * Current banking (39) → Ownership and control (4) → Relationship language (5) → Review (40).
 * Financing-only page ids 64–66 never collide with other routes (PB 19–25, CB 26–28, CO 30–39, MC 61–63).
 */

/* ─── FN01 entity scope ─────────────────────────────────────────────────── */

export const FINANCE_ENTITY_TYPES = [
  "Private limited company (Ltd / LLC or equivalent)",
  "Partnership",
  "Limited liability partnership (LLP)",
] as const;

export type FinanceEntityType = (typeof FINANCE_ENTITY_TYPES)[number];

/** Canonical legal-form ids (stable across labels). */
export const FINANCE_LEGAL_FORM_IDS = {
  private_limited_company: FINANCE_ENTITY_TYPES[0],
  partnership: FINANCE_ENTITY_TYPES[1],
  llp: FINANCE_ENTITY_TYPES[2],
} as const;

const PRIVATE_COMPANY_ALIASES = [
  "private limited company",
  "private limited company (ltd)",
  "private limited company (ltd / llc)",
  "private limited company (ltd / llc or equivalent)",
  "private company",
  "limited company",
  "ltd",
  "llc",
  "ltd / llc",
];

/**
 * FN01.2: legacy private-company labels resolve to the same canonical legal-form id. Returns the canonical label
 * for an approved Financing type, or "" for anything else (the raw value is preserved by the caller).
 */
export function canonicalFinanceEntityType(raw: string): FinanceEntityType | "" {
  const t = String(raw ?? "").trim();
  if (!t) return "";
  const exact = FINANCE_ENTITY_TYPES.find((x) => x.toLowerCase() === t.toLowerCase());
  if (exact) return exact;
  const low = t.toLowerCase();
  if (PRIVATE_COMPANY_ALIASES.includes(low)) return FINANCE_ENTITY_TYPES[0];
  if (low === "limited liability partnership" || low === "llp") return FINANCE_ENTITY_TYPES[2];
  if (low === "general partnership" || low === "partnership (general)") return FINANCE_ENTITY_TYPES[1];
  return "";
}

export function isFinanceEntityTypeAllowed(value: string): boolean {
  return canonicalFinanceEntityType(value) !== "";
}

export type FinanceLegalForm = "private_limited_company" | "partnership" | "llp" | "";

export function financeLegalFormId(entityType: string): FinanceLegalForm {
  const c = canonicalFinanceEntityType(entityType);
  if (c === FINANCE_ENTITY_TYPES[0]) return "private_limited_company";
  if (c === FINANCE_ENTITY_TYPES[1]) return "partnership";
  if (c === FINANCE_ENTITY_TYPES[2]) return "llp";
  return "";
}

export function isPartnershipForm(entityType: string): boolean {
  const f = financeLegalFormId(entityType);
  return f === "partnership" || f === "llp";
}

export const FINANCE_SCOPE_MESSAGE =
  "This financing route supports only private limited companies, partnerships and LLPs. This draft is outside the current financing scope; the recorded legal form has been preserved.";

/* ─── FN03 purposes ─────────────────────────────────────────────────────── */

/** Shared financing purpose catalogue. Stable ids map to provider products (FN17). */
export const FINANCE_PURPOSES = [
  { key: "working_capital", label: "Working capital", legacy: ["Working capital"] },
  { key: "business_expansion", label: "Business expansion", legacy: ["Business expansion"] },
  { key: "equipment_asset_purchase", label: "Equipment or asset purchase", legacy: ["Equipment or asset purchase"] },
  {
    key: "property_acquisition_development",
    label: "Property acquisition or development",
    legacy: ["Property acquisition or development"],
  },
  { key: "project_finance", label: "Project finance", legacy: ["Project finance"] },
  {
    key: "maritime_vessel_finance",
    label: "Maritime / vessel finance",
    alias: "Shipping finance",
    helper: "Shipping finance, including vessel acquisition",
    legacy: ["Maritime / vessel finance", "Shipping finance"],
  },
  { key: "trade_inventory_finance", label: "Trade or inventory finance", legacy: ["Trade or inventory finance"] },
  { key: "refinancing", label: "Refinancing", legacy: ["Refinancing", "Refinancing existing borrowing"] },
  { key: "business_acquisition", label: "Business acquisition", legacy: ["Business acquisition"] },
  { key: "other", label: "Other", legacy: ["Other"] },
] as const;

/** Quick Check omits Other (reconciliation decision); the full assessment retains it with clarification. */
export const FINANCE_QC_PURPOSES = FINANCE_PURPOSES.filter((p) => p.key !== "other");

export type FinancePurposeKey = (typeof FINANCE_PURPOSES)[number]["key"];

export function financePurposeFromValue(raw: string): (typeof FINANCE_PURPOSES)[number] | null {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  for (const p of FINANCE_PURPOSES) {
    if (p.key === v || p.label === v) return p;
    if ("legacy" in p && (p.legacy as readonly string[]).includes(v)) return p;
    if ("alias" in p && p.alias === v) return p;
  }
  return null;
}

export function financePurposeKey(raw: string): string {
  return financePurposeFromValue(raw)?.key ?? "";
}

/** Purposes that use "Business stage" rather than a project/investment stage (FN05.1). */
export const FINANCE_BUSINESS_STAGE_PURPOSES = new Set<string>(["working_capital", "trade_inventory_finance", "refinancing"]);

/** Purposes that use Project / investment stage or Acquisition stage and a relevant location (FN05.2). */
export const FINANCE_PROJECT_STAGE_PURPOSES = new Set<string>([
  "project_finance",
  "property_acquisition_development",
  "equipment_asset_purchase",
  "business_expansion",
  "business_acquisition",
]);

export type FinanceBranch = "business" | "project" | "maritime" | "general";

/** FN05: which question branch a purpose uses. "Other" uses the general branch until its explanation is reviewed. */
export function financeBranch(purposeKey: string): FinanceBranch {
  if (FINANCE_BUSINESS_STAGE_PURPOSES.has(purposeKey)) return "business";
  if (purposeKey === "maritime_vessel_finance") return "maritime";
  if (FINANCE_PROJECT_STAGE_PURPOSES.has(purposeKey)) return "project";
  return "general";
}

/** Stage label by purpose (Business stage / Project / investment stage / Acquisition stage / Vessel purchase stage). */
export function financeStageLabel(purposeKey: string): string {
  switch (financeBranch(purposeKey)) {
    case "business":
      return "Business stage";
    case "maritime":
      return "Vessel purchase or maritime project stage";
    case "project":
      return purposeKey === "business_acquisition" ? "Acquisition stage" : "Project / investment stage";
    default:
      return "Business stage";
  }
}

/** FN05.1: general business stage (does not prove revenue status). */
export const FINANCE_BUSINESS_STAGES = ["Planning / pre-launch", "Early stage", "Established operations"] as const;

/** FN05.2 stages for project / investment / acquisition / vessel purchase. */
export const FINANCE_PROJECT_STAGES = [
  "Planning",
  "Feasibility / preparation",
  "Ready to proceed",
  "In progress",
  "Operating / completed asset",
] as const;

export const FINANCE_STRUCTURES = [
  "Debt financing",
  "Equity financing",
  "Debt and equity financing",
  "Convertible loan",
  "Open to discussion",
] as const;
export type FinanceStructure = (typeof FINANCE_STRUCTURES)[number];

/** FN00 / FN05.6: Quick Check may offer several preliminary structures; the full form confirms one. */
export const FINANCE_STRUCTURE_NOTE =
  "Your Quick Check offered more than one preliminary structure. Choose the primary structure for this assessment, or Open to discussion.";

export const FINANCE_VESSEL_ACTIVITIES = [
  "Purchase of an existing vessel",
  "Newbuild",
  "Refit or conversion",
  "Refinancing a vessel",
  "Fleet expansion",
] as const;

/* ─── FN04 amount, currency, timing, repayment ─────────────────────────── */

export const FINANCE_CURRENCIES = ["EUR", "GBP", "USD"] as const;
/** The "Other" option always needs an actual ISO fiat code (stored separately). */
export const FINANCE_CURRENCY_OTHER = "Other";
export const FINANCE_CURRENCY_CHOICES = [...FINANCE_CURRENCIES, FINANCE_CURRENCY_OTHER] as const;

export const FINANCE_TIMELINES = [
  { value: "as_soon_as_practical", label: "As soon as practical" },
  { value: "within_1_3_months", label: "Within 1-3 months" },
  { value: "within_3_6_months", label: "Within 3-6 months" },
  { value: "within_6_12_months", label: "Within 6-12 months" },
  { value: "specific_date", label: "On a specific date" },
  { value: "not_yet_sure", label: "Not yet sure" },
] as const;

export const FINANCE_USE_EXAMPLES: Record<string, string> = {
  maritime_vessel_finance: "e.g. purchasing a cargo vessel for contracted freight services",
  working_capital: "e.g. funding supplier payments and payroll while customer invoices are outstanding",
  business_expansion: "e.g. opening a second production line to meet signed customer orders",
  equipment_asset_purchase: "e.g. buying two delivery vehicles for an existing distribution contract",
  property_acquisition_development: "e.g. acquiring a warehouse for lease to a logistics tenant",
  project_finance: "e.g. building a 2 MW solar installation under a signed power purchase agreement",
  trade_inventory_finance: "e.g. financing seasonal inventory ahead of confirmed retail orders",
  refinancing: "e.g. replacing a maturing term loan with a longer-dated facility",
  business_acquisition: "e.g. acquiring a competitor to expand into a neighbouring market",
  other: "Briefly describe the intended use of funds",
};

/* ─── FN02 website ─────────────────────────────────────────────────────── */

export const FINANCE_WEBSITE_STATUS = [
  { value: "available", label: "Website available" },
  { value: "under_development", label: "Under development" },
  { value: "not_applicable", label: "No website / not applicable" },
] as const;

/* ─── FN06 financial status ────────────────────────────────────────────── */

export const FINANCE_REVENUE_STATUS = [
  "Generating revenue",
  "Pre-revenue / no revenue yet",
  "Information not yet available",
] as const;

export const FINANCE_REVENUE_HELPER =
  "Total sales or operating revenue before expenses, not profit. Use the latest completed financial year.";

/* ─── FN07 audited statements ──────────────────────────────────────────── */

export const FINANCE_AUDIT_AVAILABILITY = [
  { value: "Yes", label: "Yes" },
  { value: "No", label: "No" },
  { value: "Not yet sure", label: "Not yet sure" },
] as const;

/* ─── FN08 / FN09 facilities and security ──────────────────────────────── */

export const FINANCE_PLEDGE_STATUS = ["Yes", "No", "Partly", "Not sure"] as const;

/* ─── FN10 banking ─────────────────────────────────────────────────────── */

export const FINANCE_BANKING_ANSWERS = ["Yes", "No", "Prefer not to say"] as const;
export const FINANCE_BANKS_KEY = "finance-banks";

/* ─── FN11 ownership ───────────────────────────────────────────────────── */

export const FINANCE_OWNERSHIP_KEYS = {
  entityHolders: "finance-entity-holders",
  persons: "finance-persons",
  fixedInterests: "finance-fixed-interests",
} as const;

export const FINANCE_HOLDING_OPTIONS = ["Directly", "Indirectly"] as const;
export const FINANCE_COVERAGE_TARGET = 75;

/* ─── FN13 language ────────────────────────────────────────────────────── */

export const FINANCE_LANGUAGES = ["No preference", "English", "Greek", "French", "German", "Spanish", "Other"] as const;

/* ─── FN00 / FN00A Quick Check and authority ───────────────────────────── */

export const FINANCE_STEP = {
  selector: 1,
  quickCheck: 64,
  contact: 65,
  entity: 66,
  business: 2,
  need: 12,
  project: 13,
  security: 14,
  banking: 39,
  ownership: 4,
  language: 5,
  review: 40,
} as const;

/** Questionnaire page numbers in order (page 1 is the service selector and is not listed here). */
export const FINANCE_FLOW_PAGES: readonly number[] = [
  FINANCE_STEP.quickCheck,
  FINANCE_STEP.contact,
  FINANCE_STEP.entity,
  FINANCE_STEP.business,
  FINANCE_STEP.need,
  FINANCE_STEP.project,
  FINANCE_STEP.security,
  FINANCE_STEP.banking,
  FINANCE_STEP.ownership,
  FINANCE_STEP.language,
];

/** Everything after Quick Check and the contact/authority page is gated on accepted authority. */
export const FINANCE_FULL_QUESTIONNAIRE_PAGES: readonly number[] = [
  FINANCE_STEP.entity,
  FINANCE_STEP.business,
  FINANCE_STEP.need,
  FINANCE_STEP.project,
  FINANCE_STEP.security,
  FINANCE_STEP.banking,
  FINANCE_STEP.ownership,
  FINANCE_STEP.language,
  FINANCE_STEP.review,
];

export const FINANCE_STEP_LABELS: Record<number, string> = {
  [FINANCE_STEP.quickCheck]: "Quick Check",
  [FINANCE_STEP.contact]: "Contact and authority",
  [FINANCE_STEP.entity]: "Entity details",
  [FINANCE_STEP.business]: "Business activity",
  [FINANCE_STEP.need]: "Financing need",
  [FINANCE_STEP.project]: "Business and project",
  [FINANCE_STEP.security]: "Financing and security",
  [FINANCE_STEP.banking]: "Current banking",
  [FINANCE_STEP.ownership]: "Ownership and control",
  [FINANCE_STEP.language]: "Relationship language",
  [FINANCE_STEP.review]: "Review and exclusions",
};

/** Pages rendered by the financing components (the generic dictionary renderer is bypassed for these). */
export const FINANCE_CUSTOM_STEPS: readonly number[] = FINANCE_FLOW_PAGES;

/** Pages after Entity details: an out-of-scope legal form cannot proceed to any of them (FN01). */
export const FINANCE_SCOPE_BEYOND_ENTITY: readonly number[] = [
  FINANCE_STEP.business,
  FINANCE_STEP.need,
  FINANCE_STEP.project,
  FINANCE_STEP.security,
  FINANCE_STEP.banking,
  FINANCE_STEP.ownership,
  FINANCE_STEP.language,
  FINANCE_STEP.review,
];

/** Pages that carry validation. */
export const FINANCE_VALIDATED_STEPS: readonly number[] = [1, ...FINANCE_FLOW_PAGES];

export const FINANCE_QC_PICKER = {
  industries: "finance-industries",
  scopeTypes: "finance-scope-types",
  scopeCountries: "finance-scope-countries",
  /** Quick Check may offer several preliminary structures. */
  structures: "finance-qc-structures",
  /** Shared exclusion engine reads this picker id (PB07 lock/apply logic reused as-is). */
  exclusions: "pb-exclusions",
} as const;

export const FINANCE_QC_KEYS = {
  mode: "finance-qc-mode",
  runAt: "finance-qc-run-at",
  savedAt: "finance-qc-saved-at",
  hash: "finance-qc-hash",
  noOptions: "finance-qc-no-options",
  notify: "finance-qc-notify-future",
  websiteDecision: "finance-qc-website-decision",
  websiteReviewed: "finance-website-reviewed",
  extractMeta: "finance-extract-meta",
  exclusionsLocked: "pb-exclusions-locked",
} as const;

export const FINANCE_QC_NOTICE = "These are preliminary results. The full assessment may show fewer options, including none.";
export const FINANCE_QC_REFRESH_DAYS = 30;

/** FN00A: contact keys. Name, email and capacity are shared with the other corporate routes. */
export const FINANCE_CONTACT_KEYS = {
  name: "contact-name",
  email: "contact-email",
  capacity: "representative-role",
  capacityOther: "representative-role-other",
  declaration: "representative-authority",
  privacyAck: "finance-privacy-ack",
  signatoryName: "finance-signatory-name",
  signatoryEmail: "finance-signatory-email",
  authorityStatus: "finance-authority-status",
} as const;

/** Capacities. An officer may confirm on their own declaration; everyone else needs accepted authority. */
export const FINANCE_CAPACITIES = [
  "Director",
  "Partner / member",
  "Employee",
  "Shareholder",
  "External lawyer",
  "External accountant",
  "Other",
] as const;

export const FINANCE_DIRECTOR_CAPACITY = "Director";
export const FINANCE_PARTNER_CAPACITY = "Partner / member";

/** Statuses a saved authority request can show. */
export const FINANCE_AUTHORITY_STATES = ["pending", "accepted", "declined", "expired"] as const;

/* ─── FN16 review states shown to the applicant ────────────────────────── */

export const FINANCE_NO_PROVIDER_MESSAGE = "Currently, we do not have a provider that meets your requirements.";

/* ─── shared keys ──────────────────────────────────────────────────────── */

/** Keys that are retired for Financing. They may exist in older drafts but never become active (FN12/FN13). */
export const FINANCE_RETIRED_KEYS = [
  "group-same-institution",
  "group-ubo-personal",
  "onboarding-no-preference",
  "onboarding-method",
  "finance-currency-code",
  "finance-period-start",
  "finance-period-end",
  "finance-audit-start",
  "finance-audit-end",
  "finance-audit-latest",
  "finance-audit-newer-period",
  "finance-audit-year",
  "finance-borrowing",
  "finance-existing-banking-closed",
  "finance-profit-year",
] as const;

/* ─── facility / audit keys ────────────────────────────────────────────── */

export function facilityKey(index: number, field: string) {
  return `finance-facility-${index}-${field}`;
}

export function refinanceTargetKey(index: number) {
  return `finance-refinance-target-${index}`;
}

export function auditYearKey(year: number) {
  return `finance-audit-year-${year}`;
}

/**
 * Rolling completed financial years, newest first (FN07.2). `fyEndMonth` is the month (1–12) in which the applicant's
 * financial year ends; the default (December) gives the calendar-year preview: in October 2026 → 2025…2021. A
 * financial year labelled Y is completed once its end month of year Y has passed. Never a hard-coded list.
 */
export function completedFinancialYears(reference = new Date(), count = 5, fyEndMonth = 12): number[] {
  const year = reference.getFullYear();
  const month = reference.getMonth() + 1;
  const end = Number.isInteger(fyEndMonth) && fyEndMonth >= 1 && fyEndMonth <= 12 ? fyEndMonth : 12;
  const latestCompleted = month > end ? year : year - 1;
  return Array.from({ length: count }, (_, i) => latestCompleted - i);
}

/* ─── text quality ─────────────────────────────────────────────────────── */

const FILLERS = new Set(["n/a", "na", "none", "test", "asdf", "xxx", "tba", "tbd", ".", "-", "--", "nothing", "no", "x"]);

/**
 * FN04.2 / FN15.1: reject one-letter, whitespace and obvious filler answers on narrative fields. Never applied to
 * legitimate names or identifiers.
 */
export function isMeaningfulNarrative(text: string, minChars = 8): boolean {
  const t = String(text ?? "").trim();
  if (t.length < minChars) return false;
  if (/^(.)\1+$/i.test(t)) return false;
  if (FILLERS.has(t.toLowerCase())) return false;
  if (!/[a-z]/i.test(t)) return false;
  return true;
}

/** FN02.2: the one business activity description. Shorter and stricter than a use-of-funds note. */
export function isMeaningfulActivityText(text: string): boolean {
  const t = String(text ?? "").trim();
  if (!isMeaningfulNarrative(t, 20)) return false;
  return t.split(/\s+/).filter(Boolean).length >= 3;
}
