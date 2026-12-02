/**
 * Applicant Legal Entity → Business bank account options (LE01–LE23, G01–G03).
 * Mirrors private-banking-config.ts: option catalogues + stable value-key helpers.
 */

import { EU, INDUSTRIES as PROVIDER_INDUSTRIES, PAYMENT_ROUTES } from "@/lib/provider-apply/config";
import { BANK_RAILS, LEGAL_STRUCTURES, MAIN_FIAT_CURRENCIES } from "@/lib/matching/contract/types";
import { hasClientFundsTrigger, resolveIndustryId } from "@/lib/catalogues/industries";
import type { QuestionnaireValues } from "./types";

/* ─── Journey (LE01 / CB00–CB07A) ────────────────────────────────────────── */

/**
 * CB route step ids. Step 1 stays the shared route selector ("Applicant type").
 * Quick Check (CB00) and Main contact / authority (CB07A) come before Entity details (CB01).
 */
export const LE_STEP = { QUICK: 26, AUTHORITY: 27, ENTITY: 28 } as const;

/** Applicant step numbers used by the bank journey after route selection, in order. */
export const LE_BANK_STEPS = [26, 27, 28, 2, 3, 39, 4, 5] as const;

/** Steps that appear before the numbered questionnaire (route selector, Quick Check, authority). */
export const LE_BANK_PRE_STEPS = [1, 26, 27] as const;

export const LE_BANK_STEP_LABELS: Record<number, string> = {
  1: "Applicant type",
  26: "Quick Check",
  27: "Main contact and authority",
  28: "Entity details",
  2: "Business activity",
  3: "Account and flows",
  39: "Current banking",
  4: "Ownership and control",
  5: "Onboarding preferences",
  40: "Review",
};

export const LE_BANK_STEP_EYEBROWS: Record<number, string> = {
  1: "STEP 1 · APPLICANT TYPE",
  26: "BUSINESS BANK ACCOUNT · QUICK CHECK",
  27: "BUSINESS BANK ACCOUNT",
  28: "LEGAL ENTITY · BUSINESS BANK ACCOUNT",
  2: "BUSINESS ACTIVITY",
  3: "ACCOUNT AND FLOWS",
  39: "CURRENT BANKING",
  4: "OWNERSHIP AND CONTROL",
  5: "ONBOARDING PREFERENCES",
  40: "REVIEW",
};

/* ─── Legal structures (LE01 / LE23) ─────────────────────────────────────── */

export type LeOwnershipGroup = "company" | "partnership" | "nonshare" | "trust";

export const LE_STRUCTURES: ReadonlyArray<{
  id: string;
  label: string;
  group: LeOwnershipGroup;
  /** Label in matching/contract LEGAL_STRUCTURES.bank */
  contract: (typeof LEGAL_STRUCTURES.bank)[number];
  /** Label in the matching-engine entity catalogue (criteria.entities); Trust has none. */
  match: string;
}> = [
  { id: "private_company", label: "Private limited company", group: "company", contract: "Private limited company", match: "Private limited company (Ltd / LLC or equivalent)" },
  { id: "public_company", label: "Public limited company", group: "company", contract: "Public company", match: "Public limited company (PLC or equivalent)" },
  { id: "partnership", label: "Partnership", group: "partnership", contract: "Partnership", match: "Partnership" },
  { id: "llp", label: "Limited liability partnership (LLP)", group: "partnership", contract: "LLP", match: "Limited liability partnership (LLP)" },
  { id: "foundation", label: "Foundation", group: "nonshare", contract: "Foundation", match: "Foundation" },
  { id: "association", label: "Association", group: "nonshare", contract: "Association", match: "Association" },
  { id: "trust", label: "Trust", group: "trust", contract: "Trust", match: "Trust" },
  { id: "other", label: "Other", group: "nonshare", contract: "Other", match: "Other legal entity" },
];

export const LE_STRUCTURE_LABELS = LE_STRUCTURES.map((s) => s.label);

export function structureByLabel(label: unknown) {
  const t = String(label ?? "").trim();
  return LE_STRUCTURES.find((s) => s.label === t);
}

export function ownershipGroup(values: QuestionnaireValues): LeOwnershipGroup | null {
  return structureByLabel(values["entity-type"])?.group ?? null;
}

export function isTrust(values: QuestionnaireValues): boolean {
  return structureByLabel(values["entity-type"])?.id === "trust";
}

export function isPublicCompany(values: QuestionnaireValues): boolean {
  return structureByLabel(values["entity-type"])?.id === "public_company";
}

/* ─── Website & activity (LE02) ──────────────────────────────────────────── */

export const LE_WEBSITE_STATUS = [
  { value: "available", label: "Website available" },
  { value: "under_development", label: "Under development" },
  { value: "not_applicable", label: "No website / not applicable" },
] as const;

/** Reject blank / single-letter / repeated-character filler text. */
export function isMeaningfulText(text: unknown, minLength = 3): boolean {
  const t = String(text ?? "").trim();
  if (t.length < minLength) return false;
  if (/^(.)\1*$/.test(t)) return false;
  if (!/[\p{L}]{2,}/u.test(t)) return false;
  if (/^(n\/?a|none|nil|test|asdf+|xxx+|qwerty|tbc|tbd|-+|\.+)$/i.test(t)) return false;
  return true;
}

export const LE_ACTIVITY_MIN_LENGTH = 15;

/* ─── Industry (LE03 / G08) — shared catalogue, no generic Other ─────────── */

export const LE_INDUSTRIES = [...PROVIDER_INDUSTRIES] as const;

/* ─── Licensing (LE04) ───────────────────────────────────────────────────── */

const INDUSTRY_FOREX = "Forex brokerage and CFD dealing";
const INDUSTRY_GAMBLING = "Gambling and betting real-money wagering";
const INDUSTRY_CRYPTO = "Crypto-asset services exchange custody or brokerage";
const INDUSTRY_FINANCIAL = "Financial services and fintech";
const INDUSTRY_HOLDING = "Holding and investment companies";

/** Licence fields are shown immediately for these industries. */
export const LE_IMMEDIATE_LICENCE_INDUSTRIES = [
  INDUSTRY_FOREX,
  INDUSTRY_GAMBLING,
  INDUSTRY_CRYPTO,
  INDUSTRY_FINANCIAL,
  INDUSTRY_HOLDING,
] as const;

export const LE_LICENCE_ANSWERS = ["Yes", "No", "Not yet confirmed"] as const;

/** CB00/CB02: confirmed industries (multi-select, stored as a string[] value). `industry` mirrors the first. */
export const LE_INDUSTRIES_KEY = "le-industries";

/** Selected industry labels. Falls back to the legacy single `industry` value. */
export function selectedIndustries(values: QuestionnaireValues): string[] {
  const raw = values[LE_INDUSTRIES_KEY];
  const list = Array.isArray(raw) ? raw.map((x) => String(x).trim()).filter(Boolean) : [];
  if (list.length) return [...new Set(list)];
  const single = String(values.industry ?? "").trim();
  return single ? [single] : [];
}

/** Catalogue ids for the selected industries (unmapped labels are skipped, never silently "Other"). */
export function selectedIndustryIds(values: QuestionnaireValues): string[] {
  return [
    ...new Set(
      selectedIndustries(values)
        .map((label) => resolveIndustryId(label))
        .filter((id): id is string => Boolean(id))
    ),
  ];
}

const IMMEDIATE_LICENCE_IDS = new Set(
  (LE_IMMEDIATE_LICENCE_INDUSTRIES as readonly string[])
    .map((label) => resolveIndustryId(label))
    .filter(Boolean) as string[]
);

export function licenceImmediate(values: QuestionnaireValues): boolean {
  for (const label of selectedIndustries(values)) {
    const id = resolveIndustryId(label);
    if (id && IMMEDIATE_LICENCE_IDS.has(id)) return true;
    if ((LE_IMMEDIATE_LICENCE_INDUSTRIES as readonly string[]).includes(label)) return true;
  }
  return false;
}

/** True when licence name/reference/authority/jurisdiction must be collected. */
export function licenceActive(values: QuestionnaireValues): boolean {
  if (!selectedIndustries(values).length) return false;
  return licenceImmediate(values) || values.licence === "Yes";
}

/** EU payment agent: gambling/betting or forex/CFD only, incorporation AND licensing outside the EU. */
export function euAgentApplicable(values: QuestionnaireValues): boolean {
  const ids = selectedIndustryIds(values);
  if (!ids.includes("gambling_betting") && !ids.includes("forex_cfd")) return false;
  const inc = String(values.incorporation ?? "").trim();
  const lic = String(values["licence-jurisdiction"] ?? "").trim();
  if (!inc || !lic) return false;
  return !EU.includes(inc) && !EU.includes(lic);
}

export const LE_EMPLOYEE_BANDS = ["0", "1–5", "6–25", "More than 25"] as const;

/* ─── Offices (LE05) ─────────────────────────────────────────────────────── */

export const LE_OFFICE_MODES = [
  { value: "incorporation", label: "In country of incorporation", trustLabel: "In the country where the trust is administered (governing-law country)" },
  { value: "other", label: "In other operating countries", trustLabel: "In other countries where the trust is administered or operated" },
  { value: "none", label: "No physical offices", trustLabel: "No physical administration or operating office" },
] as const;

/* ─── Account types (LE06) ───────────────────────────────────────────────── */

export const LE_ACCOUNTS = [
  { id: "operating", label: "Operating account", matchLabel: "Operating / commercial bank accounts" },
  { id: "client_funds", label: "Dedicated client-funds account", matchLabel: "Dedicated client-funds / safeguarding accounts" },
] as const;

export type LeAccountId = (typeof LE_ACCOUNTS)[number]["id"];

export function accountLabel(id: string): string {
  return LE_ACCOUNTS.find((a) => a.id === id)?.label ?? id;
}

/** CB00/CB03: the two choices shown when a client-funds industry is selected. */
export const LE_ACCOUNT_CHOICES = [
  { value: "operating", label: "Company operating account for own funds" },
  {
    value: "operating_client_funds",
    label: "Company operating account plus dedicated client-funds account",
  },
] as const;

/** Six-industry trigger: forex/CFD, gambling, financial services, crypto, fiduciary, money transfer. */
export function clientFundsEligible(values: QuestionnaireValues): boolean {
  return hasClientFundsTrigger(selectedIndustryIds(values));
}

export function holdingSelected(values: QuestionnaireValues): boolean {
  return selectedIndustryIds(values).includes("holding_investment");
}

/** Client-funds structure preferences (CB03.3) — a preference, never a safeguarding claim. */
export const LE_CF_STRUCTURES = [
  { id: "named_dedicated", label: "Named dedicated account" },
  { id: "dedicated_iban", label: "Dedicated IBAN" },
  { id: "omnibus", label: "Omnibus account" },
  { id: "sub_account", label: "Sub-account" },
  { id: "separate_company_name", label: "Separate account in the company name" },
] as const;

export function leCfStructureKey(id: string) {
  return `le-cf-structure:${id}`;
}

export const LE_CF_SUGGESTIONS = {
  in: ["Client trading deposits", "Funds received on clients' behalf"],
  out: ["Withdrawals or refunds to clients", "Payments on clients' instructions"],
} as const;

/** CB03.7: underlying-client facilities for forex/CFD or gambling alongside a client-funds request. */
export const LE_UNDERLYING_FACILITIES = [
  { id: "viban", key: "le-viban", label: "Individual virtual IBANs for your underlying clients", match: "virtual_iban" },
  { id: "baas", key: "le-baas", label: "Banking as a Service (BaaS) for your client offering", match: "baas" },
] as const;

/** True when the client-funds request and a forex/CFD or gambling industry are both active. */
export function underlyingClientFacilitiesApply(values: QuestionnaireValues): boolean {
  if (!selectedAccounts(values).includes("client_funds")) return false;
  const ids = selectedIndustryIds(values);
  return ids.includes("forex_cfd") || ids.includes("gambling_betting");
}

export function facilityActive(values: QuestionnaireValues, key: string): boolean {
  return underlyingClientFacilitiesApply(values) && values[key] === "Yes";
}

/* ─── Purposes (LE07) ────────────────────────────────────────────────────── */

export const LE_PURPOSES = [
  { id: "operations", label: "Support business operations", matchLabel: "Support operational activities — customer receipts and business payments" },
  { id: "diversify", label: "Diversify funds across institutions", matchLabel: "Diversify assets across financial institutions" },
  { id: "facility", label: "Access a specific banking facility", matchLabel: null },
  { id: "rates", label: "Obtain better rates or pricing", matchLabel: null },
  { id: "service", label: "Obtain better service", matchLabel: null },
  { id: "reserve", label: "Maintain a reserve account", matchLabel: "Establish a backup or reserve account" },
  { id: "other", label: "Other", matchLabel: null },
] as const;

/** CB00/CB03: purpose choices for non-client-funds industries (ids reuse LE_PURPOSES for matching). */
export const LE_CB_PURPOSES = [
  { id: "operations", label: "Day-to-day business operations", holdingOnly: false },
  { id: "diversify", label: "Hold or diversify company funds", holdingOnly: false },
  { id: "facility", label: "Access a specific banking facility", holdingOnly: false },
  { id: "dividends", label: "Receive or pay dividends", holdingOnly: true },
  { id: "opex", label: "Pay operating expenses", holdingOnly: true },
] as const;

/** The general purpose question is omitted when any selected industry qualifies for client funds. */
export function purposeQuestionApplies(values: QuestionnaireValues): boolean {
  return !clientFundsEligible(values);
}

export function cbPurposes(values: QuestionnaireValues) {
  const holding = holdingSelected(values);
  return LE_CB_PURPOSES.filter((p) => !p.holdingOnly || holding);
}

/** Additional services kept with Must-have / Good to have (LE07 — other legacy facilities removed). */
export const LE_SERVICES = [
  { id: "cards", label: "Corporate cards", matchLabel: "Corporate cards" },
  { id: "fx", label: "Foreign exchange (FX)", matchLabel: "Currency exchange (FX)" },
  { id: "term_deposit", label: "Fixed-term deposits", matchLabel: "Fixed-term deposits" },
] as const;

/* ─── Currencies & rails (LE08) ──────────────────────────────────────────── */

/** EUR / GBP / USD main choices; other ISO fiat codes (e.g. CHF) are added via `le-curr-other` (CB03.1). */
export const LE_CURRENCIES = MAIN_FIAT_CURRENCIES;

/** Other fiat currencies (string[] value) and the Multicurrency flag — Multicurrency is never a currency code. */
export const LE_OTHER_CURRENCIES_KEY = "le-curr-other";
export const LE_MULTICURRENCY_KEY = "le-curr-multi";

export function otherCurrencies(values: QuestionnaireValues): string[] {
  const raw = values[LE_OTHER_CURRENCIES_KEY];
  if (!Array.isArray(raw)) return [];
  return [
    ...new Set(
      raw
        .map((c) => String(c).trim().toUpperCase())
        .filter((c) => /^[A-Z]{3}$/.test(c) && !(LE_CURRENCIES as readonly string[]).includes(c))
    ),
  ];
}

export function multicurrencyRequested(values: QuestionnaireValues): boolean {
  return values[LE_MULTICURRENCY_KEY] === true;
}

const RAIL_SHORT_LABELS: Record<string, string> = {
  eur_sepa: BANK_RAILS.EUR[0],
  eur_sepa_instant: BANK_RAILS.EUR[1],
  eur_swift: BANK_RAILS.EUR[2],
  eur_target: "TARGET/T2",
  gbp_fps: BANK_RAILS.GBP[0],
  gbp_chaps: BANK_RAILS.GBP[1],
  gbp_swift: BANK_RAILS.GBP[2],
  usd_ach: BANK_RAILS.USD[0],
  usd_fedwire: BANK_RAILS.USD[1],
  usd_swift: BANK_RAILS.USD[2],
};

/** Rail catalogue (routing numbers are not a rail — LE08). Ids follow PAYMENT_ROUTES. */
export const LE_RAILS = PAYMENT_ROUTES.filter((r) => (LE_CURRENCIES as readonly string[]).includes(r.currency)).map(
  (r) => ({ id: r.id, currency: r.currency, label: RAIL_SHORT_LABELS[r.id] ?? r.label, fullLabel: r.label })
);

export function railsForCurrency(code: string) {
  return LE_RAILS.filter((r) => r.currency === code);
}

/* ─── Monthly estimates (LE09) ───────────────────────────────────────────── */

export const LE_COUNT_BANDS = [
  { id: "1-10", label: "1–10" },
  { id: "11-50", label: "11–50" },
  { id: "51-100", label: "51–100" },
  { id: "over-100", label: "Over 100" },
  { id: "none", label: "No activity" },
  { id: "unknown", label: "Not yet known" },
] as const;

export const LE_AMOUNT_BANDS = [
  { id: "0-50k", label: "Up to 50,000" },
  { id: "50k-200k", label: "Over 50,000–200,000" },
  { id: "200k-500k", label: "Over 200,000–500,000" },
  { id: "500k-1m", label: "Over 500,000–1 million" },
  { id: "over-1m", label: "Over 1 million" },
  { id: "none", label: "No activity" },
  { id: "unknown", label: "Not yet known" },
] as const;

export function bandLabel(bands: ReadonlyArray<{ id: string; label: string }>, id: string): string {
  return bands.find((b) => b.id === id)?.label ?? id;
}

/** Amount bands are expressed in the actual currency (CB03.4). Unknown and "no activity" stay separate. */
export function amountBandsFor(code: string) {
  return LE_AMOUNT_BANDS.map((b) => ({
    id: b.id,
    label: b.id === "none" || b.id === "unknown" ? b.label : `${code} ${b.label.charAt(0).toLowerCase()}${b.label.slice(1)}`,
  }));
}

/** Bands offered while the state is "Expected activity" — real bands plus "Not yet known" (never zero). */
export const LE_EXPECTED_COUNT_BANDS = LE_COUNT_BANDS.filter((b) => b.id !== "none");
export const LE_EXPECTED_AMOUNT_BANDS = LE_AMOUNT_BANDS.filter((b) => b.id !== "none");

export const LE_FLOW_STATES = [
  { value: "expected", label: "Expected activity" },
  { value: "none", label: "No activity expected" },
  { value: "unknown", label: "Not yet known" },
] as const;

export type LeFlowState = "expected" | "none" | "unknown";

/** Separate incoming vs outgoing purpose lists (LE09). `client` items apply to client-funds accounts only. */
export const LE_INCOMING_PURPOSES = [
  { id: "customer_receipts", label: "Customer payments for goods or services" },
  { id: "intercompany", label: "Intercompany / group transfers" },
  { id: "investor_funding", label: "Investor or shareholder funding" },
  { id: "loans", label: "Loan or financing proceeds" },
  { id: "investment_income", label: "Investment income / dividends" },
  { id: "own_accounts", label: "Transfers from own accounts" },
  { id: "client_funds_in", label: "Client funds received on behalf of clients", client: true },
  { id: "other", label: "Other" },
] as const;

export const LE_OUTGOING_PURPOSES = [
  { id: "suppliers", label: "Payments to suppliers / service providers" },
  { id: "payroll", label: "Salaries and staff costs" },
  { id: "tax", label: "Tax and regulatory payments" },
  { id: "intercompany", label: "Intercompany / group transfers" },
  { id: "distributions", label: "Dividends / shareholder distributions" },
  { id: "investment", label: "Investment payments" },
  { id: "own_accounts", label: "Transfers to own accounts" },
  { id: "client_payouts", label: "Payouts or settlements to clients", client: true },
  { id: "other", label: "Other" },
] as const;

export type LeDirection = "in" | "out";

/**
 * Operating-account purposes only. Client-funds schedules never reuse operating purposes (CB03.6) — they use a
 * meaningful client-money description instead.
 */
export function flowPurposes(dir: LeDirection, account: string) {
  if (account === "client_funds") return [];
  const list = dir === "in" ? LE_INCOMING_PURPOSES : LE_OUTGOING_PURPOSES;
  return list.filter((p) => !("client" in p && p.client));
}

export function clientQuestion(dir: LeDirection): string {
  return dir === "in"
    ? "What client funds will you receive into this account?"
    : "How will client funds be paid out from this account?";
}

/* ─── Current banking (CB04) ─────────────────────────────────────────────── */

/** Repeatable optional rows: institution name + optional country. Blank means "Not provided". */
export const LE_BANK_REL_COUNT = "le-bank-count";
export function leBankRelKey(field: "name" | "country", i: number) {
  return `le-bank-${field}:${i}`;
}

/** Legacy (pre-CB04) status values — kept readable for old drafts, never asked again. */
export const LE_EXISTING_BANKING = [
  { value: "present", label: "Yes, the entity currently holds a business bank account" },
  { value: "absent", label: "No, the entity has no existing business bank account" },
  { value: "closed", label: "A previous bank account was closed" },
] as const;

/* ─── Ownership (LE11–LE15 / CB05–CB06) ──────────────────────────────────── */

export const LE_MIN_COVERAGE = 75;
export const LE_MAX_ROWS = 10;

export const LE_NONSHARE_ROLES = [
  "Founder",
  "Council member / trustee",
  "Protector / guardian",
  "Beneficiary or class",
  "Other control",
] as const;

export const LE_ASSOCIATION_ROLES = [
  "Actual ultimate control",
  "Governing committee / board",
  "Senior management",
] as const;

export const LE_OTHER_STRUCTURE_ROLES = ["Owner / member", "Controller", "Beneficiary or class", "Other control"] as const;

export const LE_TRUST_ROLES = ["Settlor", "Trustee", "Protector", "Beneficiary", "Beneficiary class", "Other control"] as const;

/** Roles that describe a class or an arrangement rather than a named natural person. */
const DESCRIPTION_ONLY_ROLES = new Set(["Beneficiary class", "Beneficiary or class", "Other control"]);

export function isDescriptionOnlyRole(role: string): boolean {
  return DESCRIPTION_ONLY_ROLES.has(role);
}

export function structureId(values: QuestionnaireValues): string {
  return structureByLabel(values["entity-type"])?.id ?? "";
}

/** Roles offered for the non-share / trust groups, by legal structure. */
export function rolesFor(values: QuestionnaireValues): ReadonlyArray<string> {
  switch (structureId(values)) {
    case "association":
      return LE_ASSOCIATION_ROLES;
    case "trust":
      return LE_TRUST_ROLES;
    case "other":
      return LE_OTHER_STRUCTURE_ROLES;
    default:
      return LE_NONSHARE_ROLES;
  }
}

export const LE_HOLDING_OPTIONS = ["Directly", "Indirectly"] as const;

export const LE_PARTNER_ROUTES = [
  { value: "percentage", label: "Declare partner interests as percentages" },
  { value: "control", label: "Describe control instead (no fixed percentage interests)" },
] as const;

/** True when the PLC is listed: shareholder/UBO questions and the 75% target are inactive (CB05.3). */
export function listedPlc(values: QuestionnaireValues): boolean {
  return isPublicCompany(values) && values["plc-listed"] === "Yes";
}

/** True when ownership uses control rows instead of percentages (company toggle or partnership route). */
export function controlMode(values: QuestionnaireValues): boolean {
  const group = ownershipGroup(values);
  if (group === "company") return values["le-owner-control"] === true;
  if (group === "partnership") return values["le-partner-route"] === "control";
  return false;
}

/** True when the optional UBO personal-account request applies (company/partnership, not listed PLC). */
export function uboPersonalRequestApplies(values: QuestionnaireValues): boolean {
  const group = ownershipGroup(values);
  return (group === "company" || group === "partnership") && !listedPlc(values);
}

/** True when the optional same-institution request for other group companies applies. */
export function groupRequestApplies(values: QuestionnaireValues): boolean {
  return values.group === "Yes";
}

/** Row-prefix for the active ownership group's person rows. */
export function personPrefix(group: LeOwnershipGroup | null): "bo" | "partner" | "role" | "trust" {
  switch (group) {
    case "partnership":
      return "partner";
    case "nonshare":
      return "role";
    case "trust":
      return "trust";
    default:
      return "bo";
  }
}

/* ─── Contact (LE17) ─────────────────────────────────────────────────────── */

const BASE_CAPACITIES = [
  "Director / officer",
  "Employee",
  "External lawyer",
  "External accountant",
  "External corporate-services provider",
  "Other authorised representative",
];

export function capacityOptions(group: LeOwnershipGroup | null): string[] {
  switch (group) {
    case "partnership":
      return ["Partner / member", ...BASE_CAPACITIES];
    case "nonshare":
      return ["Council / board member", ...BASE_CAPACITIES];
    case "trust":
      return ["Trustee", "Authorised trust representative", "Protector", ...BASE_CAPACITIES.slice(1)];
    default:
      return ["Shareholder / beneficial owner", ...BASE_CAPACITIES];
  }
}

export function capacityNeedsFirm(role: string): boolean {
  return role.includes("External") || role.includes("Other authorised") || role === "Authorised trust representative";
}

/**
 * CB07A: capacities where an officer with signing authority may confirm and proceed. Every other capacity
 * (employee, lawyer, accountant, other representative) needs accepted written authority first.
 */
const SELF_AUTHORISED = new Set(["Director / officer", "Partner / member", "Council / board member", "Trustee"]);

export function isSelfAuthorisedCapacity(role: string): boolean {
  return SELF_AUTHORISED.has(role);
}

/** "self" when an officer proceeds on their own confirmation, "representative" when authority is required. */
export function whoIsApplying(values: QuestionnaireValues): "self" | "representative" | "" {
  const role = String(values["representative-role"] ?? "").trim();
  if (!role) return "";
  return isSelfAuthorisedCapacity(role) ? "self" : "representative";
}

/** Remote onboarding preference (CB07.1): one choice replaces the detailed method checkboxes. */
export const LE_REMOTE_KEY = "le-remote";
export const LE_REMOTE_OPTIONS = [
  { value: "must", label: "Remote is a must-have" },
  { value: "preferred", label: "Remote is preferred" },
  { value: "none", label: "No preference" },
] as const;

/** CB07.5 language list (shared catalogue falls back to this list). */
export const LE_LANGUAGES = ["No preference", "English", "Greek", "French", "German", "Spanish", "Other"] as const;

/** Remote onboarding methods the provider may declare (alternatives, never "every method"). */
export const LE_REMOTE_METHODS = [
  "Remote — online identity verification",
  "Remote — recorded video identification",
  "Remote — live video interview",
] as const;

/* ─── Key helpers (le-acct:, le-curr:, le-rail:, …) ──────────────────────── */

export function leAcctKey(id: string) {
  return `le-acct:${id}`;
}
export function lePurposeKey(id: string) {
  return `le-purpose:${id}`;
}
export function leSvcKey(id: string) {
  return `le-svc:${id}`;
}
export function leSvcLevelKey(id: string) {
  return `le-svc-level:${id}`;
}
export function leCurrKey(code: string) {
  return `le-curr:${code}`;
}
export function leCurrLevelKey(code: string) {
  return `le-curr-level:${code}`;
}
export function leRailKey(id: string) {
  return `le-rail:${id}`;
}
export function leCountKey(dir: LeDirection, account: string, code: string) {
  return `le-${dir}-count:${account}:${code}`;
}
export function leAmountKey(dir: LeDirection, account: string, code: string) {
  return `le-${dir}-amount:${account}:${code}`;
}
/**
 * Per account / currency / direction detail (CB03.3). Without `code` the keys are the legacy per-direction keys
 * (still readable for old drafts); the CB journey always passes the currency.
 */
function flowSuffix(account: string, code?: string) {
  return code ? `${account}:${code}` : account;
}
/** Country picker id (stored in pickers). */
export function leCountriesId(dir: LeDirection, account: string, code?: string) {
  return `le-${dir}-countries:${flowSuffix(account, code)}`;
}
export function leCountriesUnknownKey(dir: LeDirection, account: string, code?: string) {
  return `le-${dir}-countries-unknown:${flowSuffix(account, code)}`;
}
export function leFlowPurposeKey(dir: LeDirection, account: string, id: string, code?: string) {
  return `le-${dir}-purpose:${flowSuffix(account, code)}:${id}`;
}
export function leFlowPurposeOtherKey(dir: LeDirection, account: string, code?: string) {
  return `le-${dir}-purpose-other:${flowSuffix(account, code)}`;
}
export function lePurposesGroupId(dir: LeDirection, account: string, code?: string) {
  return `le-${dir}-purposes:${flowSuffix(account, code)}`;
}
export function leStateKey(dir: LeDirection, account: string, code: string) {
  return `le-${dir}-state:${account}:${code}`;
}
export function leNoteKey(dir: LeDirection, account: string, code: string) {
  return `le-${dir}-note:${account}:${code}`;
}
export function leCounterpartyKey(dir: LeDirection, account: string, code: string) {
  return `le-${dir}-cp:${account}:${code}`;
}
/** Client-money description for a client-funds direction. */
export function leClientDescKey(dir: LeDirection, account: string, code: string) {
  return `le-${dir}-client-desc:${account}:${code}`;
}
export function leCorpJurKey(i: number) {
  return `le-corp-jur:${i}`;
}
export function leCorpPctKey(i: number) {
  return `le-corp-pct:${i}`;
}
export type LePersonField =
  | "pct"
  | "role"
  | "res"
  | "desc"
  | "name"
  | "dob"
  | "hold"
  | "via"
  | "basis"
  | "holder"
  | "ejur"
  | "ename"
  | "link";
export function lePersonKey(prefix: string, field: LePersonField, i: number) {
  return `le-${prefix}-${field}:${i}`;
}

/** Subsidiary entries (CB00.3) — numbered keys, same resume model as other repeatable rows. */
export const LE_SUB_COUNT = "le-sub-count";
export const LE_SUB_FILE_KEY = "le-group-file";
export function leSubKey(
  field: "website" | "mode" | "name" | "country" | "activity" | "confirmed" | "status" | "source",
  i: number
) {
  return `le-sub-${field}:${i}`;
}
/** Nationality picker id for a person row. */
export function lePersonNatId(prefix: string, i: number) {
  return `le-${prefix}-nat:${i}`;
}
export function lePersonCountKey(prefix: string) {
  return `le-${prefix}-count`;
}

/* ─── Value readers shared by steps, summary, validation, typed data ─────── */

/**
 * CB00/CB03: the operating account is always included. The client-funds account is active only when it was
 * requested AND a qualifying industry is still selected — removing the last eligible industry deactivates it.
 */
export function selectedAccounts(values: QuestionnaireValues): LeAccountId[] {
  const out: LeAccountId[] = ["operating"];
  if (values[leAcctKey("client_funds")] === true && clientFundsEligible(values)) out.push("client_funds");
  return out;
}

/** Concrete ISO codes: ticked main currencies then Other currencies. Multicurrency is never a code. */
export function selectedCurrencies(values: QuestionnaireValues): string[] {
  const main = (LE_CURRENCIES as readonly string[]).filter((c) => values[leCurrKey(c)] === true);
  return [...main, ...otherCurrencies(values)];
}

export function rowCount(values: QuestionnaireValues, key: string): number {
  const n = Number(values[key]);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), LE_MAX_ROWS) : 0;
}

/**
 * State of one account / currency / direction schedule. An explicit choice wins; otherwise it is derived from the
 * bands ("No activity" and "Not yet known" stay separate — unknown is never treated as zero).
 */
export function flowState(
  values: QuestionnaireValues,
  dir: LeDirection,
  account: string,
  code: string
): LeFlowState | "" {
  const explicit = String(values[leStateKey(dir, account, code)] ?? "");
  if (explicit === "expected" || explicit === "none" || explicit === "unknown") return explicit;
  const count = String(values[leCountKey(dir, account, code)] ?? "");
  const amount = String(values[leAmountKey(dir, account, code)] ?? "");
  if (count === "none" && amount === "none") return "none";
  if (count === "unknown" && amount === "unknown") return "unknown";
  if (count || amount) return "expected";
  return "";
}

/** Countries / purposes / counterparties are collected only for an "Expected activity" schedule. */
export function flowActive(values: QuestionnaireValues, dir: LeDirection, account: string, code: string): boolean {
  return flowState(values, dir, account, code) === "expected";
}

/** A direction is active when any selected currency has expected activity (all still empty counts as active). */
export function directionActive(
  values: QuestionnaireValues,
  dir: LeDirection,
  account: string,
  currencies: string[]
): boolean {
  if (!currencies.length) return true;
  return currencies.some((code) => {
    const st = flowState(values, dir, account, code);
    return st === "expected" || st === "";
  });
}

export function priorityOf(value: unknown): "essential" | "preferred" {
  return value === "required" ? "essential" : "preferred";
}

export function levelLabel(value: unknown): string {
  return value === "required" ? "Must-have" : "Good to have";
}

/** Matching-rule explanation shown with every Must-have / Good to have toggle (G03). */
export const LE_PRIORITY_EXPLANATION =
  "A missing Must-have excludes a provider option; a missing Good to have does not — it only affects how well the option fits.";

/** Legacy → current priority label (G03). */
export function mapLegacyPriorityLabel(value: unknown): "Must-have" | "Good to have" {
  const v = String(value ?? "").trim().toLowerCase();
  if (v === "required" || v === "must-have" || v === "essential") return "Must-have";
  return "Good to have";
}

/* ─── Quick Check (CB00) ─────────────────────────────────────────────────── */

export const LE_QC_RUN_AT = "le-qc-run-at";
export const LE_QC_SAVED_AT = "le-qc-saved-at";
export const LE_QC_HASH = "le-qc-hash";
export const LE_QC_NO_OPTIONS = "le-qc-no-options";

/** Quick Check monthly volumes are EUR-equivalent amount bands per requested account and direction. */
export function leQcKey(dir: LeDirection, account: string) {
  return `le-qc-${dir}:${account}`;
}

/** CB00.1 mode — a short form or AI guidance with the same fields and rules. */
export const LE_INCORPORATION_DATE_KEY = "le-incorporation-date";

/** Website retrieval bookkeeping (CB02.1–CB02.2). Source details stay internal. */
export const LE_WEB_STATUS_KEY = "le-web-status";
export const LE_WEB_RETRIEVED_AT_KEY = "le-web-retrieved-at";
export const LE_WEB_SUMMARY_KEY = "le-web-summary";
export const LE_WEB_SOURCES_KEY = "le-web-sources";
export const LE_ACTIVITY_CONFIRMED_KEY = "le-activity-confirmed";
export const LE_ACTIVITY_CONFIRMED_URL_KEY = "le-activity-confirmed-url";

export function normaliseWebsite(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

/**
 * CB02.2: the description confirmation belongs to the website address it was confirmed for. Editing the URL (or
 * regenerating the summary, which clears the flag) invalidates the old confirmation.
 */
export function activityConfirmed(values: QuestionnaireValues): boolean {
  if (values[LE_ACTIVITY_CONFIRMED_KEY] !== true) return false;
  if (String(values["website-status"] ?? "") !== "available") return true;
  return (
    normaliseWebsite(values[LE_ACTIVITY_CONFIRMED_URL_KEY]) !== "" &&
    normaliseWebsite(values[LE_ACTIVITY_CONFIRMED_URL_KEY]) === normaliseWebsite(values.website)
  );
}

/** Holding company: subsidiaries are asked (CB00.2 / CB00.3). */
export function subsidiaryEntriesApply(values: QuestionnaireValues): boolean {
  return holdingSelected(values);
}
