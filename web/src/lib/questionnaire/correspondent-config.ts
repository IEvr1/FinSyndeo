/**
 * Correspondent / payment-account applicant options (Doc 04 CR00-CR11) — aligned with the Provider Master catalogue.
 *
 * Pure data and helpers only. Removed fields stay readable as inactive history (never deleted) and never reach
 * validation, review, export or matching: see `CO_RETIRED_KEYS` / `CO_RETIRED_SERVICES`.
 */

import { PAYMENT_ROUTES } from "@/lib/provider-apply/config";
import { ISO_4217_FIAT_CODES } from "@/lib/catalogues/currencies";
import { REGION_CATALOGUE, resolveRegionId } from "@/lib/catalogues/regions";
import type { CountryPickers, QuestionnaireValues } from "./types";

/* ─── Page ids ─────────────────────────────────────────────────────────────── */

/**
 * Journey: selector (1) -> Quick Check (70) -> Main contact and authority (71) -> Institution details (72) ->
 * Institution profile (30) -> Underlying clients (31) -> Services & flows (32) -> Compliance (33) ->
 * Existing relationships (39) -> Ownership & control (4) -> Review (40).
 * 70-72 are correspondent-only ids so they never collide with PB 19-25, CB 26-28, MC 61-63 or FN 12-14.
 * Page 5 (Contact and onboarding) is retired for this route (CR07).
 */
export const CO_STEP = {
  selector: 1,
  quickCheck: 70,
  contact: 71,
  details: 72,
  profile: 30,
  clients: 31,
  services: 32,
  compliance: 33,
  existing: 39,
  ownership: 4,
  review: 40,
} as const;

export const CO_FLOW: readonly number[] = [0, 1, 70, 71, 72, 30, 31, 32, 33, 39, 4, 40];

/** Pages that belong to the full questionnaire (anything after Quick Check and the contact/authority step). */
export const CO_FULL_QUESTIONNAIRE_PAGES: readonly number[] = [72, 30, 31, 32, 33, 39, 4, 40];

export const CO_PRE_STEPS: readonly number[] = [1, 70, 71];

export const CO_RETIRED_PAGES: readonly number[] = [5];

export const CO_STEP_TITLES: Record<number, string> = {
  70: "Quick Check",
  71: "Main contact and authority",
  72: "Institution details",
  30: "Institution profile",
  31: "Underlying clients",
  32: "Services & flows",
  33: "Compliance",
  39: "Existing relationships",
  4: "Ownership & control",
  40: "Your assessment summary",
};

export const CO_STEP_EYEBROWS: Record<number, string> = {
  70: "FINANCIAL INSTITUTION · QUICK CHECK",
  71: "FINANCIAL INSTITUTION",
  72: "FINANCIAL INSTITUTION · CORRESPONDENT / PAYMENT ACCOUNT",
};

/* ─── CR01 Institution types (shared ids) ──────────────────────────────────── */

/** Approved labels, in order. Cyprus investment firms use "investment_firm" with their actual jurisdiction. */
export const CO_INSTITUTION_CATEGORIES = [
  { id: "bank", label: "Bank" },
  { id: "private_bank", label: "Private bank" },
  { id: "payment_institution", label: "Payment institution" },
  { id: "emi", label: "Electronic money institution" },
  { id: "msb", label: "Money services business (MSB)" },
  { id: "casp", label: "Crypto-asset service provider (CASP)" },
  { id: "vasp", label: "Virtual asset service provider (VASP)" },
  { id: "investment_firm", label: "Investment firm / forex broker" },
  { id: "investment_fund", label: "Investment Fund / Private Debt Fund" },
] as const;

export type CoInstitutionCategoryId = (typeof CO_INSTITUTION_CATEGORIES)[number]["id"];

export function institutionCategoryLabel(id: string): string {
  return CO_INSTITUTION_CATEGORIES.find((c) => c.id === id)?.label ?? "";
}

export function isInstitutionCategoryId(id: string): boolean {
  return CO_INSTITUTION_CATEGORIES.some((c) => c.id === id);
}

/**
 * Explicit applicant -> provider institution-type mapping. A broader provider category (for example CASP) may match an
 * applicant subtype (VASP) ONLY through an entry here; nothing is inferred.
 */
export const CO_PROVIDER_TYPE_MAP: Record<string, readonly string[]> = {
  bank: ["Commercial bank", "Commercial & private bank"],
  private_bank: ["Private bank", "Commercial & private bank"],
  payment_institution: ["Payment institution", "Payment service provider (PSP)"],
  emi: ["Electronic money institution (EMI)"],
  msb: ["Money services business (MSB)"],
  casp: ["Crypto-asset service provider (CASP)"],
  vasp: ["Crypto-asset service provider (CASP)"],
  investment_firm: ["Investment firm"],
  investment_fund: [],
};

/** True when a provider's accepted institution types explicitly cover the applicant's category. */
export function providerAcceptsInstitutionType(accepted: readonly string[] | undefined, categoryId: string): boolean | undefined {
  if (!accepted || !accepted.length) return undefined;
  const allowed = CO_PROVIDER_TYPE_MAP[categoryId] ?? [];
  if (!allowed.length) return false;
  return accepted.some((a) => allowed.includes(a));
}

/** Suggest a category from a website summary / legal name (suggestion only; the applicant confirms or corrects). */
export function suggestInstitutionCategory(text: string): string {
  const t = text.toLowerCase();
  if (/private bank/.test(t)) return "private_bank";
  if (/\bvasp\b|virtual asset service/.test(t)) return "vasp";
  if (/\bcasp\b|crypto[- ]asset service|crypto exchange|crypto custody/.test(t)) return "casp";
  if (/electronic money|\be-?money\b|\bemi\b/.test(t)) return "emi";
  if (/payment institution|payment service provider|\bpsp\b/.test(t)) return "payment_institution";
  if (/money service|remittance|money transfer|\bmsb\b/.test(t)) return "msb";
  if (/private debt|investment fund|alternative investment fund|\baif\b/.test(t)) return "investment_fund";
  if (/forex|\bcfd\b|investment firm|brokerage|\bcif\b|securities firm/.test(t)) return "investment_firm";
  if (/\bbank\b|credit institution/.test(t)) return "bank";
  return "";
}

export const CO_REGULATORY_STATUS = [
  "Licensed / authorised",
  "Registered",
  "Pending authorisation",
  "Other",
] as const;

/** A pending application, a registration claim or a website statement is never treated as an active licence. */
export function isActiveAuthorisationStatus(status: string): boolean {
  return status === "Licensed / authorised";
}

/* ─── CR01 crypto branch ───────────────────────────────────────────────────── */

export const CO_CRYPTO_SERVICES = [
  { id: "exchange", label: "Exchange (crypto-to-fiat / fiat-to-crypto)" },
  { id: "custody", label: "Custody / wallet services" },
  { id: "transfer", label: "Transfer of crypto-assets" },
  { id: "brokerage", label: "Brokerage / order execution" },
  { id: "other", label: "Other crypto-asset service" },
] as const;

export function coCryptoServiceKey(id: string) {
  return `co-casp-svc:${id}`;
}

/* ─── Services (CR03) ──────────────────────────────────────────────────────── */

/**
 * Shared additional-services catalogue (applicant + provider). Other is always last.
 * `payment_clearing_settlement` is retired from this route (CR03.2) and kept only as inactive history.
 */
export const CO_SERVICES = [
  { id: "api_connectivity", label: "API connectivity", matchLabel: "API connectivity" },
  { id: "bulk_payments", label: "Bulk payments", matchLabel: "Bulk payments" },
  { id: "currency_conversion", label: "Currency conversion / FX", matchLabel: "Currency conversion and FX" },
  {
    id: "cross_border_collection_payouts",
    label: "Cross-border collection and payouts",
    matchLabel: "Cross border collection and payouts",
  },
  { id: "baas", label: "Banking-as-a-Service (BaaS)", matchLabel: "Banking as a Service (BaaS)" },
  { id: "white_label", label: "White Label", matchLabel: "White Label" },
  { id: "card_issuing", label: "Card issuing for your clients", matchLabel: "Card issuing" },
  { id: "crypto_on_ramp", label: "Crypto on-ramp (fiat to crypto)", matchLabel: "Crypto on ramp (fiat to crypto)" },
  { id: "crypto_off_ramp", label: "Crypto off-ramp (crypto to fiat)", matchLabel: "Crypto off ramp (crypto to fiat)" },
  {
    id: "client_funds_safeguarding",
    label: "Safeguarding of client funds",
    matchLabel: "Safeguarding of client funds",
    hint: "Regulatory safeguarding support is separate from a pooled account. Selecting this asks you to confirm a dedicated client-funds account.",
  },
  {
    id: "own_funds_fixed_deposits",
    label: "Fixed-term deposits (own funds)",
    matchLabel: "Fixed term deposits (institution own funds)",
    hint: "Applies to the institution’s own funds only — not safeguarded or other client funds.",
  },
  { id: "other", label: "Other", matchLabel: "Other" },
] as const;

export type CoServiceId = (typeof CO_SERVICES)[number]["id"];

/** Retired service ids: historical values stay readable but are never active (CR03.2). */
export const CO_RETIRED_SERVICES = ["payment_clearing_settlement"] as const;

/** Keys of retired fields: preserved as inactive history, excluded from validation, review, export and matching. */
export const CO_RETIRED_KEYS = [
  "fi-fund-model", // CR04.4 "Whose money will be held or transferred ..."
  "co-svc:payment_clearing_settlement",
  "co-existing-status-required",
  "fi-underlying-countries", // CR02.3 specific underlying client countries
  "fi-access", // CR02.4 replaced by `co-operator`
  "fi-access-text",
  "onboarding-method",
  "relationship-manager-language",
  "ddq",
] as const;

/* ─── Account scope / structures (CR00, CR03) ──────────────────────────────── */

export const CO_ACCOUNT_SCOPE_KEY = "co-account-scope";
export const CO_SCOPE_OPERATING = "operating";
export const CO_SCOPE_OPERATING_CLIENT = "operating_client_funds";

/** Exactly two choices. */
export const CO_ACCOUNT_SCOPES = [
  { id: CO_SCOPE_OPERATING, label: "Operating account — own funds" },
  { id: CO_SCOPE_OPERATING_CLIENT, label: "Operating account — own funds + dedicated client-funds account" },
] as const;

export const CO_ACCOUNT_STRUCTURES = [
  { id: "virtual_ibans", label: "Dedicated virtual IBANs for clients", legacy: "virtual_accounts" },
  { id: "pooled_omnibus", label: "Pooled omnibus account", legacy: "pooled_omnibus" },
] as const;

/** Whether the dedicated client-funds account is active. Reads the two-choice scope, then the legacy boolean. */
export function clientFundsActive(values: QuestionnaireValues): boolean {
  const scope = String(values[CO_ACCOUNT_SCOPE_KEY] ?? "");
  if (scope === CO_SCOPE_OPERATING_CLIENT) return true;
  if (scope === CO_SCOPE_OPERATING) return false;
  return values["co-client-funds"] === true;
}

export function accountScopeLabel(values: QuestionnaireValues): string {
  return clientFundsActive(values) ? CO_ACCOUNT_SCOPES[1].label : CO_ACCOUNT_SCOPES[0].label;
}

/** Writes the scope and the legacy boolean together so every reader agrees. */
export function setAccountScope(
  onChange: (key: string, value: string | boolean) => void,
  scope: typeof CO_SCOPE_OPERATING | typeof CO_SCOPE_OPERATING_CLIENT
) {
  onChange(CO_ACCOUNT_SCOPE_KEY, scope);
  onChange("co-client-funds", scope === CO_SCOPE_OPERATING_CLIENT);
}

/** Active structure ids. Only meaningful (and only active) with client funds. Legacy ids are mapped. */
export function activeStructures(values: QuestionnaireValues): string[] {
  if (!clientFundsActive(values)) return [];
  return CO_ACCOUNT_STRUCTURES.filter(
    (s) => values[coStructKey(s.id)] === true || values[coStructKey(s.legacy)] === true
  ).map((s) => s.id);
}

/* ─── Currencies, rails, bands (CR04) ──────────────────────────────────────── */

export const CO_CURRENCIES = ["EUR", "GBP", "USD"] as const;
export const CO_MULTICURRENCY_KEY = "co-curr-multi";
export const CO_MULTICURRENCY_LEVEL_KEY = "co-curr-multi-level";
export const CO_OTHER_CURRENCY_PICKER = "co-curr-other";

export const CO_PAYMENT_ROUTES = PAYMENT_ROUTES;

export const CO_CLIENT_TYPES = [
  { id: "individuals", label: "Individuals" },
  { id: "businesses", label: "Businesses" },
  { id: "other_fis", label: "Other financial institutions" },
] as const;

/* ─── CR02 regions ─────────────────────────────────────────────────────────── */

export const CO_REGIONS_KEY = "co-regions";

/** Display labels for the eight selectable groups (stable ids come from the shared G08 catalogue). */
const REGION_DISPLAY: Record<string, string> = {
  eu: "European Union (EU)",
  europe_ex_eu_uk: "Europe outside the EU and UK",
  uk: "United Kingdom",
  mena: "Middle East and North Africa (MENA)",
  sub_saharan_africa: "Sub-Saharan Africa",
  asia_pacific: "Asia-Pacific",
  north_america: "North America",
  latam_caribbean: "Latin America and Caribbean (LATAM)",
};

const REGION_ORDER = [
  "eu",
  "europe_ex_eu_uk",
  "uk",
  "mena",
  "sub_saharan_africa",
  "asia_pacific",
  "north_america",
  "latam_caribbean",
] as const;

export const CO_REGION_OPTIONS: ReadonlyArray<{ id: string; label: string }> = REGION_ORDER.map((id) => ({
  id,
  label: REGION_DISPLAY[id],
}));

export function regionDisplayLabel(id: string): string {
  return REGION_DISPLAY[id] ?? id;
}

/** Selected region ids (array, or legacy `co-region:<label>` booleans resolved through the shared aliases). */
export function selectedRegionIds(values: QuestionnaireValues): string[] {
  const raw = values[CO_REGIONS_KEY];
  const fromList = Array.isArray(raw)
    ? raw
    : typeof raw === "string" && raw.trim()
      ? raw.split(",").map((s) => s.trim())
      : [];
  const ids = fromList.map((x) => resolveRegionId(String(x)) ?? "").filter(Boolean);
  if (!ids.length) {
    for (const [key, value] of Object.entries(values)) {
      if (key.startsWith("co-region:") && value === true) {
        const id = resolveRegionId(key.slice("co-region:".length));
        if (id) ids.push(id);
      }
    }
  }
  return [...new Set(ids)].filter((id) => REGION_ORDER.includes(id as (typeof REGION_ORDER)[number]));
}

/** The selectable groups never overlap: every country code belongs to at most one of them. */
export function regionOverlaps(): string[] {
  const seen = new Map<string, string>();
  const clashes: string[] = [];
  for (const region of REGION_CATALOGUE) {
    if (!REGION_ORDER.includes(region.id as (typeof REGION_ORDER)[number])) continue;
    for (const code of region.countryCodes) {
      const other = seen.get(code);
      if (other && other !== region.id) clashes.push(`${code}: ${other} / ${region.id}`);
      seen.set(code, region.id);
    }
  }
  return clashes;
}

/* ─── CR02 operator of the account ─────────────────────────────────────────── */

export const CO_OPERATOR_KEY = "co-operator";
export const CO_OPERATOR_OPTIONS = [
  { id: "only_us", label: "Only our institution will operate it" },
  { id: "clients_direct", label: "Our clients will also have direct access" },
  { id: "undetermined", label: "Not yet determined" },
] as const;

export const CO_OPERATOR_EXPLAINER =
  "Direct access means your clients give instructions through the account provider. API connectivity and virtual IBANs alone do not count as direct access.";

/** Direct client access answer: new control first, then the legacy Yes/No/Not yet determined. */
export function directAccessState(values: QuestionnaireValues): "yes" | "no" | "undetermined" | "" {
  const op = String(values[CO_OPERATOR_KEY] ?? "");
  if (op === "clients_direct") return "yes";
  if (op === "only_us") return "no";
  if (op === "undetermined") return "undetermined";
  const legacy = String(values["fi-access"] ?? "");
  if (legacy === "Yes") return "yes";
  if (legacy === "No") return "no";
  if (legacy === "Not yet determined") return "undetermined";
  return "";
}

/* ─── Frequency bands ──────────────────────────────────────────────────────── */

export const CO_STATE_UNKNOWN = "Not yet known";
export const CO_STATE_NONE = "No activity";

export const CO_COUNT_RANGES = ["1–10", "11–50", "51–100", "Over 100"] as const;
export const CO_COUNT_BANDS = [CO_STATE_NONE, CO_STATE_UNKNOWN, ...CO_COUNT_RANGES] as const;

export const CO_AMOUNT_RANGES = [
  "Up to 50,000",
  "Over 50,000 to 200,000",
  "Over 200,000 to 500,000",
  "Over 500,000 to 1 million",
  "Over 1 million",
] as const;
export const CO_AMOUNT_BANDS = [CO_STATE_NONE, CO_STATE_UNKNOWN, ...CO_AMOUNT_RANGES] as const;

/** Numeric limits of each amount band in the declared currency (store numbers, not labels). */
export const CO_AMOUNT_LIMITS: Record<string, { min: number; max: number | null }> = {
  "Up to 50,000": { min: 0, max: 50_000 },
  "Over 50,000 to 200,000": { min: 50_000, max: 200_000 },
  "Over 200,000 to 500,000": { min: 200_000, max: 500_000 },
  "Over 500,000 to 1 million": { min: 500_000, max: 1_000_000 },
  "Over 1 million": { min: 1_000_000, max: null },
};

export const CO_COUNT_LIMITS: Record<string, { min: number; max: number | null }> = {
  "1–10": { min: 1, max: 10 },
  "11–50": { min: 11, max: 50 },
  "51–100": { min: 51, max: 100 },
  "Over 100": { min: 101, max: null },
};

/** Legacy labels ("1 to 10") are read as the current ranges so a saved answer stays valid. */
export function normaliseCountBand(raw: unknown): string {
  const s = String(raw ?? "").trim();
  const map: Record<string, string> = { "1 to 10": "1–10", "11 to 50": "11–50", "51 to 100": "51–100" };
  return map[s] ?? s;
}

/** Shows an amount band with the declared currency, e.g. "Up to €50,000". Stored value stays canonical. */
export function amountBandLabel(band: string, currency: string): string {
  if (!CO_AMOUNT_LIMITS[band]) return band;
  const fmt = (n: number) => {
    try {
      return new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
    } catch {
      return `${currency} ${n.toLocaleString("en-GB")}`;
    }
  };
  switch (band) {
    case "Up to 50,000":
      return `Up to ${fmt(50_000)}`;
    case "Over 50,000 to 200,000":
      return `Over ${fmt(50_000)} to ${fmt(200_000)}`;
    case "Over 200,000 to 500,000":
      return `Over ${fmt(200_000)} to ${fmt(500_000)}`;
    case "Over 500,000 to 1 million":
      return `Over ${fmt(500_000)} to ${fmt(1_000_000)}`;
    default:
      return `Over ${fmt(1_000_000)}`;
  }
}

export const CO_AMLRO_CHOICES = ["Internal", "External"] as const;

export const CO_MLRO_SHORTCUT_KEY = "co-mlro-in-incorp";
/** The incorporation country the shortcut was confirmed for; a later change clears the confirmation. */
export const CO_MLRO_SHORTCUT_FOR_KEY = "co-mlro-in-incorp-for";

export const CO_RELATIONSHIP_STATUS = ["Active", "Closing / replacing", "Previously held", "Other"] as const;

export const CO_UBO_COVERAGE_TARGET = 75;

/* ─── CR10 tools ───────────────────────────────────────────────────────────── */

export const CO_TOOLS_NEED_KEY = "co-tools-need";
export const CO_TOOLS = [
  { id: "core_banking", label: "Core banking or payments software" },
  { id: "onboarding_idv", label: "Customer onboarding and identity verification" },
  { id: "kyb", label: "Business verification (KYB)" },
  { id: "compliance_monitoring", label: "Compliance and monitoring tools" },
  { id: "baas_tools", label: "Banking-as-a-Service (BaaS)" },
] as const;

export function coToolKey(id: string) {
  return `co-tool:${id}`;
}

/** Requested tool ids; only active when the applicant answered Yes (No deactivates the list). */
export function activeTools(values: QuestionnaireValues): string[] {
  if (String(values[CO_TOOLS_NEED_KEY] ?? "") !== "Yes") return [];
  return CO_TOOLS.filter((t) => values[coToolKey(t.id)] === true).map((t) => t.id);
}

/* ─── Keys ─────────────────────────────────────────────────────────────────── */

export function coSvcKey(id: string) {
  return `co-svc:${id}`;
}

export function coCurrKey(code: string) {
  return `co-curr:${code}`;
}

export function coCurrLevelKey(code: string) {
  return `co-curr-level:${code}`;
}

export function coRailKey(id: string) {
  return `co-rail:${id}`;
}

export function coClientTypeKey(id: string) {
  return `co-client:${id}`;
}

export function coRegionKey(label: string) {
  return `co-region:${label}`;
}

export function coStructKey(id: string) {
  return `co-struct:${id}`;
}

export function railsForCurrency(code: string) {
  return CO_PAYMENT_ROUTES.filter((r) => r.currency === code);
}

export type CoFlowScope = "operating" | "client";
export type CoFlowDirection = "in" | "out";

export function flowKey(
  scope: CoFlowScope,
  currency: string,
  direction: CoFlowDirection,
  field: "amount" | "count" | "purpose" | "state"
) {
  return `co-flow:${scope}:${currency}:${direction}:${field}`;
}

export function flowCountriesKey(scope: CoFlowScope, currency: string, direction: CoFlowDirection) {
  return `co-flow-countries:${scope}:${currency}:${direction}`;
}

export function isInactiveActivity(value: unknown): boolean {
  return value === CO_STATE_NONE;
}

export function isUnknownActivity(value: unknown): boolean {
  return value === CO_STATE_UNKNOWN;
}

export function activityDeclared(value: unknown): boolean {
  const s = String(value ?? "").trim();
  return Boolean(s) && s !== CO_STATE_NONE && s !== CO_STATE_UNKNOWN;
}

/** Direction state: Unknown, No activity or Expected activity (three distinct states). */
export type CoFlowState = "expected" | "none" | "unknown" | "";

export function flowState(
  values: QuestionnaireValues,
  scope: CoFlowScope,
  currency: string,
  direction: CoFlowDirection
): CoFlowState {
  const explicit = String(values[flowKey(scope, currency, direction, "state")] ?? "");
  if (explicit === "expected" || explicit === "none" || explicit === "unknown") return explicit;
  // Legacy answers stored only the two bands.
  const amount = String(values[flowKey(scope, currency, direction, "amount")] ?? "");
  const count = normaliseCountBand(values[flowKey(scope, currency, direction, "count")]);
  if (!amount && !count) return "";
  if (isInactiveActivity(amount) || isInactiveActivity(count)) return "none";
  if (activityDeclared(amount) || activityDeclared(count)) return "expected";
  return "unknown";
}

export function websiteUnavailableKey() {
  return "co-website-unavailable";
}

/* ─── Quick Check keys (CR00) ──────────────────────────────────────────────── */

export const CO_QC_KEYS = {
  lookupStatus: "co-lookup-status",
  lookupSource: "co-lookup-source",
  lookupAt: "co-lookup-at",
  lookupSources: "co-lookup-sources",
  manual: "co-qc-manual",
  authSame: "co-auth-same",
  authCountry: "co-auth-country",
  runAt: "co-qc-run-at",
  savedAt: "co-qc-saved-at",
  hash: "co-qc-hash",
  noOptions: "co-qc-no-options",
} as const;

export const CO_QC_NOTICE =
  "These are preliminary results. The full assessment may show fewer options, including none.";

export const CO_LOOKUP_NOTE =
  "A website statement or your confirmation does not verify a licence. Confirm or correct every suggestion.";

export const CO_REGISTRY_NOTE =
  "The public registry could not be checked in this build, so registration and licence details are entered by you and are not verified.";

/** Authorisation jurisdiction: the incorporation country unless the applicant gives another. */
export function authorisationJurisdiction(values: QuestionnaireValues): string {
  const same = values[CO_QC_KEYS.authSame];
  if (same === false) return String(values[CO_QC_KEYS.authCountry] ?? "").trim();
  return String(values.incorporation ?? "").trim();
}

/* ─── CR00A contact and authority ──────────────────────────────────────────── */

export const CO_CONTACT_CAPACITIES = [
  "Director",
  "Employee",
  "Shareholder",
  "External lawyer",
  "External accountant",
  "Other",
] as const;

export const CO_DIRECTOR_CAPACITY = "Director";

/** Contact name/email/capacity reuse the shared corporate keys; privacy/signatory/status keys are route-specific. */
export const CO_CONTACT_KEYS = {
  name: "contact-name",
  email: "contact-email",
  capacity: "representative-role",
  capacityOther: "representative-role-other",
  declaration: "representative-authority",
  privacyAck: "co-privacy-ack",
  signatoryName: "co-signatory-name",
  signatoryEmail: "co-signatory-email",
  authorityStatus: "co-authority-status",
} as const;

function s(v: unknown): string {
  return String(v ?? "").trim();
}

export function normaliseCoCapacity(raw: unknown, other?: unknown): { capacity: string; other: string } {
  const t = s(raw);
  if (!t) return { capacity: "", other: s(other) };
  const hit = (CO_CONTACT_CAPACITIES as readonly string[]).find((c) => c.toLowerCase() === t.toLowerCase());
  if (hit) return { capacity: hit, other: hit === "Other" ? s(other) : "" };
  return { capacity: "Other", other: s(other) || t };
}

export function coCapacity(values: QuestionnaireValues): string {
  return normaliseCoCapacity(values[CO_CONTACT_KEYS.capacity], values[CO_CONTACT_KEYS.capacityOther]).capacity;
}

export function coCapacityLabel(values: QuestionnaireValues): string {
  const c = normaliseCoCapacity(values[CO_CONTACT_KEYS.capacity], values[CO_CONTACT_KEYS.capacityOther]);
  return c.capacity === "Other" ? c.other || "Other" : c.capacity;
}

export function coIsDirector(values: QuestionnaireValues): boolean {
  return coCapacity(values) === CO_DIRECTOR_CAPACITY;
}

/** True when the contact is not a director and needs accepted authority (upload or e-signature). */
export function coNeedsAuthority(values: QuestionnaireValues): boolean {
  const c = coCapacity(values);
  return Boolean(c) && c !== CO_DIRECTOR_CAPACITY;
}

export type CoAuthorityView = {
  status: string;
  method: string;
  service?: string | null;
  subjectName?: string | null;
  subjectIdentifier?: string | null;
  subjectJurisdiction?: string | null;
  representativeName?: string | null;
  authorityCapacity?: string | null;
  signatoryName?: string | null;
  signatoryEmail?: string | null;
} | null;

const norm = (v: unknown) => s(v).toLowerCase();

/** Client-side mirror of the server rule: accepted authority must still cover the current applicant, representative and scope. */
export function coAuthorityMatches(view: CoAuthorityView, values: QuestionnaireValues): boolean {
  if (!view || view.service !== "correspondent") return false;
  const identifier = values["registration-notissued"] === true ? "not issued" : norm(values.registration);
  const same =
    norm(view.subjectName) === norm(values["company-name"]) &&
    norm(view.subjectJurisdiction) === norm(values.incorporation) &&
    (!view.subjectIdentifier || norm(view.subjectIdentifier) === identifier) &&
    norm(view.representativeName) === norm(values[CO_CONTACT_KEYS.name]) &&
    norm(view.authorityCapacity) === norm(coCapacityLabel(values));
  if (!same) return false;
  if (view.method === "link") {
    return (
      norm(view.signatoryName) === norm(values[CO_CONTACT_KEYS.signatoryName]) &&
      norm(view.signatoryEmail) === norm(values[CO_CONTACT_KEYS.signatoryEmail])
    );
  }
  return true;
}

/* ─── CR05 / CR06 types and ownership ──────────────────────────────────────── */

export type CoCorporateShareholder = {
  id: string;
  /** Shareholder legal name (CR06.1). */
  name?: string;
  jurisdiction: string;
  shareholding: string;
};

export type CoUbo = {
  id: string;
  fullName?: string;
  /** yyyy-mm-dd */
  dob?: string;
  ownership: string;
  /** Directly or Indirectly only. */
  mode?: "Directly" | "Indirectly" | "";
  /** Optional intermediary company, nominee or trustee details (only when Indirectly). */
  intermediary?: string;
  nationalities: string[];
  residence: string;
  sameAsNationality: boolean;
  /** Control role for non-share structures. */
  role?: string;
};

export type CoExistingProvider = {
  id: string;
  name: string;
  country: string;
  status: string;
};

export const CO_OWNERSHIP_MODEL_KEY = "co-ownership-model";
export const CO_OWNERSHIP_MODELS = [
  { id: "shares", label: "Share ownership (private company)" },
  { id: "listed", label: "Listed company (PLC)" },
  { id: "partnership", label: "Partnership / LLP" },
  { id: "non_share", label: "Association, foundation, trust or other non-share structure" },
] as const;

export const CO_NON_SHARE_ROLES = [
  "Founder",
  "Council member / trustee",
  "Protector / guardian",
  "Beneficiary or class",
  "Governing committee / board",
  "Senior management with ultimate control",
  "Other control",
] as const;

export const CO_GROUP_PREFERENCE_LEVELS = [
  { id: "required", label: "Must-have" },
  { id: "preferred", label: "Good to have" },
  { id: "none", label: "No preference" },
] as const;

export type CoOwnershipModel = "shares" | "listed" | "partnership" | "non_share";

export function ownershipModel(values: QuestionnaireValues): CoOwnershipModel {
  const raw = s(values[CO_OWNERSHIP_MODEL_KEY]);
  return (CO_OWNERSHIP_MODELS.some((m) => m.id === raw) ? raw : "shares") as CoOwnershipModel;
}

/** Percentages describe ownership only on the share and partnership branches (75% convention). */
export function percentageBranch(values: QuestionnaireValues): boolean {
  const m = ownershipModel(values);
  return m === "shares" || m === "partnership";
}

export function parseJsonList<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as T[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ─── Currency helpers ─────────────────────────────────────────────────────── */

export function otherCurrencyCodes(pickers: CountryPickers, values?: QuestionnaireValues): string[] {
  const fromPicker = pickers[CO_OTHER_CURRENCY_PICKER] ?? [];
  const fromValues = Array.isArray(values?.[CO_OTHER_CURRENCY_PICKER]) ? (values?.[CO_OTHER_CURRENCY_PICKER] as string[]) : [];
  return [...new Set([...fromPicker, ...fromValues].map((c) => c.trim().toUpperCase()).filter(Boolean))].filter(
    (c) => !(CO_CURRENCIES as readonly string[]).includes(c)
  );
}

/** Concrete ISO codes (EUR/GBP/USD + Other). Multicurrency is never a code and never adds a schedule. */
export function coSelectedCurrencies(values: QuestionnaireValues, pickers: CountryPickers): string[] {
  const main = CO_CURRENCIES.filter((c) => values[coCurrKey(c)] === true) as string[];
  return [...new Set([...main, ...otherCurrencyCodes(pickers, values)])];
}

export function coMulticurrency(values: QuestionnaireValues): boolean {
  return values[CO_MULTICURRENCY_KEY] === true;
}

const ISO_SET: ReadonlySet<string> = new Set(ISO_4217_FIAT_CODES);

export function invalidCoCurrencies(codes: string[]): string[] {
  return codes.filter((c) => !ISO_SET.has(c.toUpperCase()));
}

/** Priority for a currency (null = unanswered). Stored value and visible value are the same. */
export function currencyLevel(values: QuestionnaireValues, code: string): "required" | "preferred" | "" {
  const v = s(values[coCurrLevelKey(code)]);
  return v === "required" || v === "preferred" ? v : "";
}

/** Rails inherit the priority of their currency; missing essentials exclude, missing Good to have does not. */
export function railLevel(values: QuestionnaireValues, currency: string): "essential" | "preferred" {
  return currencyLevel(values, currency) === "required" ? "essential" : "preferred";
}
