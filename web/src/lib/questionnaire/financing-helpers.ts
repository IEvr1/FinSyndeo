/**
 * Doc 05 financing helpers (FN00–FN18). Pure functions shared by validation, typed-data build, UI, Quick Check,
 * server rules and tests. No browser or database access.
 */

import { isKnownIsoCurrencyCode } from "@/lib/catalogues/currencies";
import { INDUSTRY_CATALOGUE, resolveIndustryId } from "@/lib/catalogues/industries";
import {
  FINANCE_BANKS_KEY,
  FINANCE_CAPACITIES,
  FINANCE_CONTACT_KEYS,
  FINANCE_CURRENCIES,
  FINANCE_CURRENCY_OTHER,
  FINANCE_DIRECTOR_CAPACITY,
  FINANCE_OWNERSHIP_KEYS,
  FINANCE_PARTNER_CAPACITY,
  FINANCE_QC_PICKER,
  auditYearKey,
  canonicalFinanceEntityType,
  completedFinancialYears,
  facilityKey,
  financeLegalFormId,
  financePurposeKey,
  isPartnershipForm,
  refinanceTargetKey,
} from "./financing-config";
import { bool, meaningful, num, parseJsonList, str } from "./merchant-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

export { bool, meaningful, num, parseJsonList, str };

/* ─── industries ───────────────────────────────────────────────────────── */

/** Selected catalogue ids from the shared G08 catalogue (multi-select, no Other). Legacy labels resolve via aliases. */
export function financeIndustryIds(values: QuestionnaireValues, pickers: CountryPickers): string[] {
  const picked = (pickers[FINANCE_QC_PICKER.industries] ?? [])
    .map((x) => (INDUSTRY_CATALOGUE.some((i) => i.id === x) ? x : (resolveIndustryId(x) ?? "")))
    .filter(Boolean);
  const legacy = picked.length ? "" : (resolveIndustryId(str(values.industry)) ?? "");
  return [...new Set([...picked, ...(legacy ? [legacy] : [])])];
}

/* ─── website ──────────────────────────────────────────────────────────── */

export function financeWebsiteStatus(values: QuestionnaireValues): string {
  const raw = str(values["website-status"] || values["finance-website-status"]);
  return raw === "not applicable" ? "not_applicable" : raw;
}

export function financeWebsiteUsable(values: QuestionnaireValues): boolean {
  return financeWebsiteStatus(values) === "available" && /^https?:\/\/\S+\.\S+/i.test(str(values.website));
}

/* ─── currency ─────────────────────────────────────────────────────────── */

/**
 * FN04.1: the choice is EUR, GBP, USD or Other; Other needs an actual ISO fiat code (stored separately). Returns the
 * actual currency code, or "" when the answer is incomplete or invalid (so "CHF" as a direct choice is rejected).
 */
export function resolveFinanceCurrency(choice: unknown, other: unknown): string {
  const c = str(choice).toUpperCase();
  if ((FINANCE_CURRENCIES as readonly string[]).includes(c)) return c;
  if (str(choice) === FINANCE_CURRENCY_OTHER) {
    const code = str(other).toUpperCase();
    return isKnownIsoCurrencyCode(code) ? code : "";
  }
  return "";
}

export function currencyChoiceError(choice: unknown, other: unknown, label: string): string | null {
  const c = str(choice);
  if (!c) return `Please select the ${label}.`;
  if (!([...FINANCE_CURRENCIES, FINANCE_CURRENCY_OTHER] as readonly string[]).includes(c)) {
    return `Please choose EUR, GBP, USD or Other for the ${label}.`;
  }
  if (c === FINANCE_CURRENCY_OTHER) {
    const code = str(other).toUpperCase();
    if (!code) return `Enter the ISO currency code for the ${label}.`;
    if (!isKnownIsoCurrencyCode(code)) return `"${code}" is not a valid ISO fiat currency code.`;
  }
  return null;
}

const SYMBOLS: Record<string, string> = { EUR: "€", GBP: "£", USD: "$" };
export function currencySymbol(code: string): string {
  return SYMBOLS[code.toUpperCase()] ?? code.toUpperCase();
}

/** Display "1,234,567.5" for the digits-only stored amount. */
export function formatThousands(raw: string): string {
  const cleaned = String(raw ?? "").replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const [int, ...rest] = cleaned.split(".");
  const grouped = (int || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return rest.length ? `${grouped}.${rest.join("").slice(0, 2)}` : grouped;
}

/** Strip display separators back to a plain stored amount. */
export function unformatAmount(raw: string): string {
  const cleaned = String(raw ?? "").replace(/[^\d.]/g, "");
  const [int, ...rest] = cleaned.split(".");
  return rest.length ? `${int}.${rest.join("").slice(0, 2)}` : int;
}

/** Positive finite amount or null. Zero/negative/NaN/Infinity are never valid financing amounts. */
export function positiveAmount(raw: unknown): number | null {
  const n = num(raw);
  return n !== null && n > 0 && Number.isFinite(n) ? n : null;
}

/* ─── capacity and authority (FN00A) ───────────────────────────────────── */

export function normaliseFinanceCapacity(raw: unknown, other?: unknown): { capacity: string; other: string } {
  const t = str(raw);
  if (!t) return { capacity: "", other: str(other) };
  // Legacy shared labels: "Partner" / "Member" map onto the combined partner/member capacity.
  const low = t.toLowerCase();
  if (low === "partner" || low === "member" || low === "partner/member") {
    return { capacity: FINANCE_PARTNER_CAPACITY, other: "" };
  }
  const hit = (FINANCE_CAPACITIES as readonly string[]).find((c) => c.toLowerCase() === low);
  if (hit) return { capacity: hit, other: hit === "Other" ? str(other) : "" };
  return { capacity: "Other", other: str(other) || t };
}

export function financeCapacity(values: QuestionnaireValues): string {
  return normaliseFinanceCapacity(values[FINANCE_CONTACT_KEYS.capacity], values[FINANCE_CONTACT_KEYS.capacityOther]).capacity;
}

export function financeCapacityLabel(values: QuestionnaireValues): string {
  const c = normaliseFinanceCapacity(values[FINANCE_CONTACT_KEYS.capacity], values[FINANCE_CONTACT_KEYS.capacityOther]);
  return c.capacity === "Other" ? c.other || "Other" : c.capacity;
}

/**
 * FN00A.1: entity-appropriate officer check. A Director confirms for a private company; a partner/member confirms for
 * a partnership or LLP. Any other combination goes through accepted authority.
 */
export function isOfficerCapacity(values: QuestionnaireValues): boolean {
  const cap = financeCapacity(values);
  const form = financeLegalFormId(str(values["entity-type"]));
  if (cap === FINANCE_DIRECTOR_CAPACITY) return form === "private_limited_company" || form === "";
  if (cap === FINANCE_PARTNER_CAPACITY) return form === "partnership" || form === "llp";
  return false;
}

export function financeNeedsAuthorityRoute(values: QuestionnaireValues): boolean {
  return Boolean(financeCapacity(values)) && !isOfficerCapacity(values);
}

/** Wording of the officer declaration shown for this entity. */
export function officerDeclarationLabel(values: QuestionnaireValues): string {
  const name = str(values["company-name"]) || "the applicant";
  return financeCapacity(values) === FINANCE_PARTNER_CAPACITY
    ? `I am an authorised partner or member of ${name} and am authorised to act and provide information on its behalf.`
    : `I am a director of ${name} and am authorised to act and provide information on its behalf.`;
}

function fnv(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** FN00A.5: authority is bound to the entity, representative, capacity and signatory. */
export function financeAuthorityFingerprint(values: QuestionnaireValues): string {
  const K = FINANCE_CONTACT_KEYS;
  return fnv(
    [
      str(values["company-name"]).toLowerCase(),
      str(values.registration).toLowerCase(),
      str(values.incorporation).toLowerCase(),
      str(values[K.name]).toLowerCase(),
      str(values[K.email]).toLowerCase(),
      financeCapacityLabel(values).toLowerCase(),
      str(values[K.signatoryName]).toLowerCase(),
      str(values[K.signatoryEmail]).toLowerCase(),
    ].join("|")
  );
}

export type FinanceAuthorityView = {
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

const normText = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** True when the accepted authority still covers the current entity, representative, capacity and signatory. */
export function financeAuthorityMatches(view: FinanceAuthorityView, values: QuestionnaireValues): boolean {
  if (!view || view.service !== "financing") return false;
  const K = FINANCE_CONTACT_KEYS;
  const identifier = values["registration-notissued"] === true ? "not issued" : normText(values.registration);
  const same =
    normText(view.subjectName) === normText(values["company-name"]) &&
    normText(view.subjectJurisdiction) === normText(values.incorporation) &&
    (!view.subjectIdentifier || normText(view.subjectIdentifier) === identifier) &&
    normText(view.representativeName) === normText(values[K.name]) &&
    normText(view.authorityCapacity) === normText(financeCapacityLabel(values));
  if (!same) return false;
  // An uploaded authority is not signed by the named signatory; only a signed link binds the signatory.
  if (view.method === "link") {
    return (
      normText(view.signatoryName) === normText(values[K.signatoryName]) &&
      normText(view.signatoryEmail) === normText(values[K.signatoryEmail])
    );
  }
  return true;
}

/* ─── FN01 scope ───────────────────────────────────────────────────────── */

/** The entity type stored on the assessment, canonicalised. Unsupported values are returned unchanged for reporting. */
export function financeEntityTypeOf(values: QuestionnaireValues): { raw: string; canonical: string; allowed: boolean } {
  const raw = str(values["entity-type"]);
  const canonical = canonicalFinanceEntityType(raw);
  return { raw, canonical: canonical || raw, allowed: canonical !== "" };
}

/* ─── FN04 timing / repayment ──────────────────────────────────────────── */

export function timelineIsSpecificDate(value: unknown): boolean {
  const v = str(value);
  return v === "specific_date" || v === "On a specific date";
}

/* ─── FN06 / FN07 financial years ──────────────────────────────────────── */

export function financeFyEndMonth(values: QuestionnaireValues): number {
  const m = num(values["finance-fy-end-month"]);
  return m !== null && Number.isInteger(m) && m >= 1 && m <= 12 ? m : 12;
}

export function applicableFinancialYears(values: QuestionnaireValues, now = new Date()): number[] {
  return completedFinancialYears(now, 5, financeFyEndMonth(values));
}

/** Selected available audited years, only while availability is Yes, intersected with the applicable rolling years. */
export function activeAuditedYears(values: QuestionnaireValues, now = new Date()): number[] {
  if (str(values["finance-audited"]) !== "Yes") return [];
  return applicableFinancialYears(values, now).filter((y) => bool(values[auditYearKey(y)]));
}

/** Pre-revenue: turnover is not asked (no invented historical turnover); unknown stays unknown. */
export function turnoverApplies(values: QuestionnaireValues): boolean {
  return str(values["finance-revenue-status"]) !== "Pre-revenue / no revenue yet";
}

export function activeTurnover(values: QuestionnaireValues): number | null {
  if (!turnoverApplies(values)) return null;
  return num(values["finance-revenue"]);
}

export function activeProfit(values: QuestionnaireValues): number | null {
  return num(values["finance-profit"]);
}

/** The single financial year both figures belong to; only meaningful when a figure is supplied. */
export function activeFinancialYear(values: QuestionnaireValues): string | null {
  if (activeTurnover(values) === null && activeProfit(values) === null) return null;
  return str(values["finance-revenue-year"]) || null;
}

/* ─── FN05 branch fields ───────────────────────────────────────────────── */

export function activePurposeKey(values: QuestionnaireValues): string {
  return financePurposeKey(str(values["finance-purpose"]));
}

export function structureApplies(values: QuestionnaireValues): boolean {
  return activePurposeKey(values) === "project_finance";
}

/** Quick Check structures that were offered (several allowed). */
export function quickCheckStructures(pickers: CountryPickers): string[] {
  return pickers[FINANCE_QC_PICKER.structures] ?? [];
}

/* ─── FN08 facilities ──────────────────────────────────────────────────── */

export type FinanceFacility = {
  index: number;
  lender: string;
  type: string;
  amount: number | null;
  currency: string;
  maturity: string | null;
  maturityUnknown: boolean;
};

export function facilityCount(values: QuestionnaireValues): number {
  return Math.max(1, Math.min(10, Math.floor(num(values["finance-facility-count"]) ?? 1)));
}

export function existingFinancingYes(values: QuestionnaireValues): boolean {
  return str(values["finance-existing"]) === "Yes";
}

/** Active facilities only while existing financing is Yes. Blank rows are skipped. */
export function activeFinanceFacilities(values: QuestionnaireValues): FinanceFacility[] {
  if (!existingFinancingYes(values)) return [];
  const out: FinanceFacility[] = [];
  const count = facilityCount(values);
  for (let i = 0; i < count; i += 1) {
    const lender = str(values[facilityKey(i, "lender")]);
    const type = str(values[facilityKey(i, "type")]);
    const amountRaw = str(values[facilityKey(i, "amount")]);
    if (!lender && !type && !amountRaw) continue;
    const unknown = bool(values[facilityKey(i, "maturity-unknown")]);
    out.push({
      index: i,
      lender,
      type,
      amount: amountRaw === "" ? null : num(amountRaw),
      currency: resolveFinanceCurrency(values[facilityKey(i, "currency")], values[facilityKey(i, "currency-other")]),
      maturity: unknown ? null : str(values[facilityKey(i, "maturity")]) || null,
      maturityUnknown: unknown,
    });
  }
  return out;
}

/** Selected refinancing targets (declared facility indexes) — refinancing with existing financing only. */
export function activeRefinanceTargets(values: QuestionnaireValues): number[] {
  if (activePurposeKey(values) !== "refinancing" || !existingFinancingYes(values)) return [];
  const declared = new Set(activeFinanceFacilities(values).map((f) => f.index));
  const out: number[] = [];
  for (let i = 0; i < facilityCount(values); i += 1) {
    if (bool(values[refinanceTargetKey(i)]) && declared.has(i)) out.push(i);
  }
  return out;
}

/* ─── FN09 security ────────────────────────────────────────────────────── */

export function securityYes(values: QuestionnaireValues): boolean {
  return str(values["finance-security"]) === "Yes";
}

/* ─── FN10 banking ─────────────────────────────────────────────────────── */

export type FinanceBank = { id: string; name?: string; country?: string };

export function activeBanks(values: QuestionnaireValues): Array<{ name: string; country: string | null }> {
  if (str(values["finance-existing-banking"]) !== "Yes") return [];
  return parseJsonList<FinanceBank>(values[FINANCE_BANKS_KEY])
    .map((b) => ({ name: str(b.name), country: str(b.country) || null }))
    .filter((b) => b.name);
}

/* ─── FN11 ownership ───────────────────────────────────────────────────── */

export type FinanceEntityHolder = { id: string; legalName?: string; jurisdiction?: string; interest?: string };
export type FinancePerson = {
  id: string;
  fullName?: string;
  dob?: string;
  ownership?: string;
  holding?: string;
  chain?: string;
  basis?: string;
  nationalities?: string[];
  residence?: string;
};

export function entityHolders(values: QuestionnaireValues): FinanceEntityHolder[] {
  return parseJsonList<FinanceEntityHolder>(values[FINANCE_OWNERSHIP_KEYS.entityHolders]);
}

export function financePersons(values: QuestionnaireValues): FinancePerson[] {
  return parseJsonList<FinancePerson>(values[FINANCE_OWNERSHIP_KEYS.persons]);
}

/** True when percentage ownership applies: companies always; partnerships/LLPs only with fixed interests. */
export function percentagesApply(values: QuestionnaireValues): boolean {
  const entityType = str(values["entity-type"]);
  if (!isPartnershipForm(entityType)) return true;
  return str(values[FINANCE_OWNERSHIP_KEYS.fixedInterests]) === "Yes";
}

export function activeEntityHolders(values: QuestionnaireValues): FinanceEntityHolder[] {
  return str(values.corporate) === "Yes" ? entityHolders(values) : [];
}

export function ownershipCoverage(persons: FinancePerson[]): number {
  return persons.reduce((s, p) => s + (num(p.ownership) ?? 0), 0);
}

export function personNationalities(p: FinancePerson, pickers: CountryPickers): string[] {
  const picked = pickers[`finance-person-nat-${p.id}`];
  return [...new Set((picked && picked.length ? picked : (p.nationalities ?? [])).filter(Boolean))];
}

/* ─── exclusions ───────────────────────────────────────────────────────── */

export function exclusionEntries(pickers: CountryPickers): string[] {
  return (pickers[FINANCE_QC_PICKER.exclusions] ?? []).map((s) => String(s).trim()).filter(Boolean);
}

/** True when this typed/draft record is on the financing route. */
export function isFinancingValues(values: QuestionnaireValues): boolean {
  return str(values.applicant) === "company" && str(values["account-type"]) === "financing";
}
