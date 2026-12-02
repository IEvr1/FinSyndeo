/**
 * Doc 03 merchant helpers (MC01–MC13). Pure functions shared by validation, typed-data build, UI, Quick Check,
 * server rules and tests. No browser or database access.
 */

import { INDUSTRY_CATALOGUE, resolveIndustryId } from "@/lib/catalogues/industries";
import { REGION_CATALOGUE, resolveRegionId } from "@/lib/catalogues/regions";
import { isKnownIsoCurrencyCode } from "@/lib/catalogues/currencies";
import { getAllCountries, getActiveCountryPolicy } from "@/lib/country-policy";
import { EU, PAYMENT_ROUTES } from "@/lib/provider-apply/config";
import {
  CONTACT_CAPACITIES,
  MERCHANT_CONTACT_KEYS,
  MERCHANT_DIRECTOR_CAPACITY,
  MERCHANT_EU_AGENT_INDUSTRIES,
  MERCHANT_HISTORY_KEYS,
  MERCHANT_LICENCE_CONDITIONAL_INDUSTRIES,
  MERCHANT_LICENCE_REQUIRED_INDUSTRIES,
  MERCHANT_MAX_CHARGEBACK_MONTHS,
  MERCHANT_MIN_ACTIVITY_CHARS,
  MERCHANT_MIN_ACTIVITY_WORDS,
  MERCHANT_QC_PICKER,
  MERCHANT_SETTLEMENT_KEYS,
  settlementCurrencyKey,
  type MerchantMarketRow,
  type MerchantMethodRow,
  parseMarkets,
  parseMethodRows,
} from "./merchant-config";
import type { CountryPickers, QuestionnaireValues } from "./types";

export function str(v: unknown): string {
  return String(v ?? "").trim();
}

export function bool(v: unknown): boolean {
  return v === true || v === "true" || v === "Yes" || v === "on";
}

export function num(v: unknown): number | null {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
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

/* ─── text quality ──────────────────────────────────────────────────────── */

const FILLERS = new Set(["n/a", "na", "none", "test", "asdf", "xxx", "tba", "tbd", ".", "-", "--", "nothing"]);

export function isFiller(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (t.length === 1) return true;
  if (/^(.)\1+$/i.test(t)) return true;
  return FILLERS.has(t.toLowerCase());
}

export function meaningful(text: string): boolean {
  return !isFiller(text);
}

/** MC03: a single letter, filler, or a trivially short phrase never passes as a business description. */
export function isMeaningfulActivity(text: string): boolean {
  const t = text.trim();
  if (!meaningful(t)) return false;
  if (t.length < MERCHANT_MIN_ACTIVITY_CHARS) return false;
  return t.split(/\s+/).filter(Boolean).length >= MERCHANT_MIN_ACTIVITY_WORDS;
}

export function isValidUrl(raw: string): boolean {
  return /^https?:\/\/\S+\.\S+/i.test(raw.trim());
}

/* ─── MC02 capacity and authority ───────────────────────────────────────── */

/** Normalised capacity: the visible choice and the validated value always agree. */
export function normaliseCapacity(raw: unknown, other?: unknown): { capacity: string; other: string } {
  const t = str(raw);
  if (!t) return { capacity: "", other: str(other) };
  const hit = (CONTACT_CAPACITIES as readonly string[]).find((c) => c.toLowerCase() === t.toLowerCase());
  if (hit) return { capacity: hit, other: hit === "Other" ? str(other) : "" };
  // A legacy free-text capacity becomes "Other" with the original text preserved.
  return { capacity: "Other", other: str(other) || t };
}

export function merchantCapacity(values: QuestionnaireValues): string {
  return normaliseCapacity(values[MERCHANT_CONTACT_KEYS.capacity], values[MERCHANT_CONTACT_KEYS.capacityOther]).capacity;
}

export function capacityLabelForDocument(values: QuestionnaireValues): string {
  const c = normaliseCapacity(values[MERCHANT_CONTACT_KEYS.capacity], values[MERCHANT_CONTACT_KEYS.capacityOther]);
  return c.capacity === "Other" ? c.other || "Other" : c.capacity;
}

export function isDirectorCapacity(values: QuestionnaireValues): boolean {
  return merchantCapacity(values) === MERCHANT_DIRECTOR_CAPACITY;
}

function fnv(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * MC02.4: changing the entity, representative or signatory invalidates the affected authority approval.
 * The fingerprint covers exactly those facts.
 */
export function authorityFingerprint(values: QuestionnaireValues): string {
  const parts = [
    str(values["company-name"]).toLowerCase(),
    str(values["registration"]).toLowerCase(),
    str(values["incorporation"]).toLowerCase(),
    str(values[MERCHANT_CONTACT_KEYS.name]).toLowerCase(),
    str(values[MERCHANT_CONTACT_KEYS.email]).toLowerCase(),
    merchantCapacity(values).toLowerCase(),
    str(values[MERCHANT_CONTACT_KEYS.signatoryName]).toLowerCase(),
    str(values[MERCHANT_CONTACT_KEYS.signatoryEmail]).toLowerCase(),
  ];
  return fnv(parts.join("|"));
}

/** True when the main contact is not a director and therefore needs the limited-authorisation route. */
export function merchantNeedsAuthorityRoute(values: QuestionnaireValues): boolean {
  const capacity = merchantCapacity(values);
  return Boolean(capacity) && capacity !== MERCHANT_DIRECTOR_CAPACITY;
}

/* ─── MC03 industries and licences ──────────────────────────────────────── */

/** Selected catalogue ids (multi-select). Legacy single `industry` labels are resolved through aliases. */
export function merchantIndustryIds(values: QuestionnaireValues, pickers: CountryPickers): string[] {
  const fromPicker = (pickers[MERCHANT_QC_PICKER.industries] ?? []).map((x) => resolveIndustryId(x) ?? "");
  const legacy = resolveIndustryId(str(values.industry)) ?? "";
  const ids = [...fromPicker, ...(fromPicker.length ? [] : [legacy])].filter(Boolean);
  return [...new Set(ids)];
}

export type LicenceMode = "none" | "required" | "conditional";

export function licenceMode(industryIds: string[]): LicenceMode {
  if (industryIds.some((i) => (MERCHANT_LICENCE_REQUIRED_INDUSTRIES as readonly string[]).includes(i))) {
    return "required";
  }
  if (industryIds.some((i) => (MERCHANT_LICENCE_CONDITIONAL_INDUSTRIES as readonly string[]).includes(i))) {
    return "conditional";
  }
  return "none";
}

export type LicenceState = {
  mode: LicenceMode;
  /** Licence details (name, reference, regulator, jurisdiction) must be supplied. */
  needsDetails: boolean;
  /** The conditional "is authorisation required?" question is asked. */
  asksRequirement: boolean;
  /** Unresolved material licence: goes to clarification, not a hard block. */
  clarification: boolean;
};

export function licenceState(values: QuestionnaireValues, industryIds: string[]): LicenceState {
  const mode = licenceMode(industryIds);
  if (mode === "none") return { mode, needsDetails: false, asksRequirement: false, clarification: false };
  const answer = str(values.licence);
  if (mode === "required") {
    const unresolved = bool(values["licence-unresolved"]) || answer === "Not yet confirmed";
    return { mode, needsDetails: !unresolved, asksRequirement: false, clarification: unresolved };
  }
  // conditional
  if (answer === "Yes") return { mode, needsDetails: true, asksRequirement: true, clarification: false };
  if (answer === "Not yet confirmed") return { mode, needsDetails: false, asksRequirement: true, clarification: true };
  return { mode, needsDetails: false, asksRequirement: true, clarification: false };
}

/* ─── website / checkout (MC03–MC04) ────────────────────────────────────── */

export function websiteStatusOf(values: QuestionnaireValues): string {
  return str(values["website-status"] || values["merchant-website-status"]);
}

export function companyWebsiteUsable(values: QuestionnaireValues): boolean {
  return websiteStatusOf(values) === "available" && isValidUrl(str(values.website));
}

/** MC04.2: "Use the company website for checkout" only while an active valid company website exists. */
export function checkoutSameAsWebsite(values: QuestionnaireValues): boolean {
  return bool(values["checkout-same-as-website"]) && companyWebsiteUsable(values);
}

export function normaliseCheckoutStatus(values: QuestionnaireValues): string {
  const s = str(values["checkout-status"]);
  if (s === "available") return "live";
  return s;
}

/** The checkout URL that is currently effective (never a stale hidden URL). */
export function effectiveCheckoutUrl(values: QuestionnaireValues): string {
  if (normaliseCheckoutStatus(values) !== "live") return "";
  if (checkoutSameAsWebsite(values)) return str(values.website);
  return str(values["checkout-url"] || values["payment-website"]);
}

export function isCrmIndustry(industryIds: string[]): boolean {
  return industryIds.some((i) => (MERCHANT_EU_AGENT_INDUSTRIES as readonly string[]).includes(i));
}

export function isEcommerce(industryIds: string[]): boolean {
  return industryIds.includes("ecommerce_retail");
}

/* ─── country / region handling (MC05, G08) ─────────────────────────────── */

const regionDisplay =
  typeof Intl !== "undefined" && typeof (Intl as { DisplayNames?: unknown }).DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

const NAME_ALIASES: Record<string, string> = {
  "united states": "US",
  "united states of america": "US",
  usa: "US",
  uk: "GB",
  "united kingdom": "GB",
  turkey: "TR",
  türkiye: "TR",
  czechia: "CZ",
  "czech republic": "CZ",
  "congo (drc)": "CD",
  congo: "CG",
  "hong kong": "HK",
  "hong kong sar china": "HK",
  "macau": "MO",
  macao: "MO",
  "bosnia & herzegovina": "BA",
  "bosnia and herzegovina": "BA",
  "north macedonia": "MK",
  "ivory coast": "CI",
  "côte d’ivoire": "CI",
  "cote d'ivoire": "CI",
  russia: "RU",
  "south korea": "KR",
  "north korea": "KP",
  eswatini: "SZ",
  palestine: "PS",
  "vatican city": "VA",
  kosovo: "XK",
  "cape verde": "CV",
  "east timor": "TL",
  "myanmar (burma)": "MM",
  burma: "MM",
};

let reverseNames: Map<string, string> | null = null;
function reverseMap(): Map<string, string> {
  if (reverseNames) return reverseNames;
  const m = new Map<string, string>();
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (regionDisplay) {
    for (const a of letters) {
      for (const b of letters) {
        const code = `${a}${b}`;
        let name: string | undefined;
        try {
          name = regionDisplay.of(code);
        } catch {
          name = undefined;
        }
        // Keep the first (assigned) code: reserved codes such as FX also render as "France".
        if (name && name !== code && !m.has(name.toLowerCase())) m.set(name.toLowerCase(), code);
      }
    }
  }
  reverseNames = m;
  return m;
}

/** Best-effort country-name → ISO 3166-1 alpha-2 (null when the name is not recognised). */
export function countryToCode(name: string): string | null {
  const key = str(name).toLowerCase();
  if (!key) return null;
  if (NAME_ALIASES[key]) return NAME_ALIASES[key];
  return reverseMap().get(key) ?? null;
}

export function blockedCountryCodes(): Set<string> {
  const out = new Set<string>();
  for (const name of getActiveCountryPolicy().group1Exclusions) {
    const code = countryToCode(name);
    if (code) out.add(code);
  }
  return out;
}

/** G08 region id for a stored label (null when not an agreed region). */
export function marketRegionId(name: string): string | null {
  return resolveRegionId(name);
}

export type MarketAllocation = {
  id: string;
  kind: "country" | "region";
  name: string;
  /** Region id, or country ISO code when recognised. */
  ref: string | null;
  share: number;
  /** Effective country codes after removing separately listed countries and blocked countries. */
  countries: string[];
};

/**
 * MC05.8: positive-share rows only. Separately listed countries are excluded from their regional allocation
 * internally (no "remaining region" checkbox). Blocked processing countries never enter a region's scope.
 */
export function marketAllocations(rows: MerchantMarketRow[]): MarketAllocation[] {
  const positive = rows.filter((r) => str(r.name) && (num(r.sharePercent) ?? 0) > 0);
  const listed = new Set<string>();
  for (const r of positive) {
    if (r.kind === "country") {
      const c = countryToCode(r.name);
      if (c) listed.add(c);
    }
  }
  const blocked = blockedCountryCodes();
  return positive.map((r) => {
    const share = num(r.sharePercent) ?? 0;
    if (r.kind === "region") {
      const rid = marketRegionId(r.name);
      const def = REGION_CATALOGUE.find((x) => x.id === rid);
      const effective = (def?.countryCodes ?? []).filter((c) => !listed.has(c) && !blocked.has(c));
      return { id: r.id, kind: "region", name: r.name, ref: rid, share, countries: effective };
    }
    const code = countryToCode(r.name);
    return {
      id: r.id,
      kind: "country",
      name: r.name,
      ref: code,
      share,
      countries: code && !blocked.has(code) ? [code] : [],
    };
  });
}

export function allocationsFromValues(values: QuestionnaireValues): MarketAllocation[] {
  return marketAllocations(parseMarkets(values));
}

/** Country names that are valid, policy-permitted market countries. */
export function selectableMarketCountries(): string[] {
  const blocked = new Set(getActiveCountryPolicy().group1Exclusions);
  return getAllCountries().filter((c) => !["Caribbean", "World"].includes(c) && !blocked.has(c));
}

/* ─── currencies (MC05) ─────────────────────────────────────────────────── */

export function invalidCurrencyCodes(codes: string[]): string[] {
  return codes.filter((c) => !isKnownIsoCurrencyCode(c));
}

export function methodCurrencies(rows: MerchantMethodRow[]): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    for (const c of r.currencies) out.add(c.toUpperCase());
    for (const l of r.local ?? []) for (const c of l.currencies) out.add(c.toUpperCase());
  }
  return [...out];
}

export function methodRowsFromValues(values: QuestionnaireValues): MerchantMethodRow[] {
  return parseMethodRows(values);
}

/** True when Quick Check/full form selected local account-to-account payments. */
export function localPaymentsSelected(rows: MerchantMethodRow[]): boolean {
  return rows.some((r) => r.id === "local_a2a");
}

/* ─── MC06 history ──────────────────────────────────────────────────────── */

export function ymOf(year: number, monthIndex0: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, "0")}`;
}

/** Latest completed calendar month before `now` as YYYY-MM. */
export function latestCompletedMonth(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  d.setUTCMonth(d.getUTCMonth() - 1);
  return ymOf(d.getUTCFullYear(), d.getUTCMonth());
}

export function monthsBackFrom(ym: string, count: number): string[] {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m || count <= 0) return [];
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(ymOf(d.getUTCFullYear(), d.getUTCMonth()));
    d.setUTCMonth(d.getUTCMonth() - 1);
  }
  return out;
}

export function isValidYearMonth(raw: string, now = new Date()): boolean {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) return false;
  return raw <= latestCompletedMonth(now);
}

/**
 * MC06: applicable chargeback months, newest first, at most six.
 * - currently: backwards from the latest completed month.
 * - previously: backwards from the last month cards were processed (never presumes the latest calendar months).
 * - never: none.
 */
export function applicableHistoryMonths(values: QuestionnaireValues, now = new Date()): string[] {
  const status = str(values[MERCHANT_HISTORY_KEYS.status] || values.history);
  if (status !== "currently" && status !== "previously") return [];
  const completed = num(values[MERCHANT_HISTORY_KEYS.months] ?? values["history-months"] ?? values["completed-months"]);
  if (completed === null || completed <= 0) return [];
  const count = Math.min(MERCHANT_MAX_CHARGEBACK_MONTHS, Math.floor(completed));
  if (status === "currently") return monthsBackFrom(latestCompletedMonth(now), count);
  const last = str(values[MERCHANT_HISTORY_KEYS.lastMonth]);
  if (!isValidYearMonth(last, now)) return [];
  return monthsBackFrom(last, count);
}

/* ─── MC10 EU payment agent ─────────────────────────────────────────────── */

export function isIncorporatedInEu(values: QuestionnaireValues): boolean {
  const inc = str(values.incorporation).toLowerCase();
  return Boolean(inc) && EU.some((c) => c.toLowerCase() === inc);
}

export type EuAgentState = {
  applicable: boolean;
  /** Licence status is unknown/unresolved: clarify before assessing a subsidiary option. */
  needsLicenceClarification: boolean;
};

/**
 * MC10.1: only when the applicant is incorporated outside the EU and a qualifying licensed activity is
 * Forex brokerage & CFD dealing or Gambling & betting.
 */
export function euAgentState(values: QuestionnaireValues, industryIds: string[]): EuAgentState {
  const none = { applicable: false, needsLicenceClarification: false };
  if (!str(values.incorporation) || isIncorporatedInEu(values)) return none;
  const qualifying = industryIds.some((i) => (MERCHANT_EU_AGENT_INDUSTRIES as readonly string[]).includes(i));
  if (!qualifying) return none;
  const lic = licenceState(values, industryIds);
  if (str(values.licence) === "No") return none;
  return { applicable: true, needsLicenceClarification: lic.clarification || !lic.needsDetails };
}

/* ─── catalogue convenience ─────────────────────────────────────────────── */

export function industryLabelsFor(ids: string[]): string[] {
  return ids.map((id) => INDUSTRY_CATALOGUE.find((i) => i.id === id)?.label ?? id);
}

/* ─── exclusions (MC11) ─────────────────────────────────────────────────── */

export function exclusionEntriesFromPickers(pickers: CountryPickers): string[] {
  return (pickers[MERCHANT_QC_PICKER.exclusions] ?? []).map((s) => s.trim()).filter(Boolean);
}

/* ─── MC08 settlement helpers ───────────────────────────────────────────── */

export type ReceiveRailOption = { id: string; label: string };

/** Receiving rails per fiat currency. EUR/GBP/USD reuse provider rails; other ISO codes get generic rails. */
export function receivingRailOptions(code: string): ReceiveRailOption[] {
  const upper = code.toUpperCase();
  const main = PAYMENT_ROUTES.filter((r) => r.currency === upper).map((r) => ({ id: r.id, label: r.label }));
  if (main.length) return main;
  return [
    { id: `${upper.toLowerCase()}_swift`, label: `${upper} SWIFT` },
    { id: `${upper.toLowerCase()}_local`, label: `${upper} local bank transfer` },
  ];
}

export function settlementIncludesFiat(type: string): boolean {
  return type === "bank" || type === "both";
}

export function settlementIncludesCrypto(type: string): boolean {
  return type === "crypto" || type === "both";
}

/** Active fiat settlement currencies: ticked EUR/GBP/USD plus valid Other codes. */
export function activeSettlementCurrencies(values: QuestionnaireValues, pickers: CountryPickers): string[] {
  const type = str(values[MERCHANT_SETTLEMENT_KEYS.type] || values["settlement-type"]);
  if (!settlementIncludesFiat(type)) return [];
  const main = (["EUR", "GBP", "USD"] as const).filter(
    (c) => bool(values[settlementCurrencyKey(c)]) || bool(values[`settle-curr:${c}`])
  ) as string[];
  const other = (pickers[SETTLE_OTHER_PICKER] ?? []).map((c) => c.toUpperCase());
  return [...new Set([...main, ...other])];
}

export const SETTLE_OTHER_PICKER = "merchant-settle-other-currencies";

export type CryptoPair = { id: string; asset: string; network: string };

export function activeCryptoPairs(values: QuestionnaireValues): CryptoPair[] {
  const type = str(values[MERCHANT_SETTLEMENT_KEYS.type] || values["settlement-type"]);
  if (!settlementIncludesCrypto(type)) return [];
  return parseJsonList<CryptoPair>(values[MERCHANT_SETTLEMENT_KEYS.cryptoPairs]).map((p) => ({
    id: str(p.id),
    asset: str(p.asset),
    network: str(p.network),
  }));
}

/** Fiat share requested when Both required + a specific split; crypto remainder derived. */
export function settlementSplit(values: QuestionnaireValues): { fiat: number; crypto: number } | null {
  const type = str(values[MERCHANT_SETTLEMENT_KEYS.type]);
  if (type !== "both") return null;
  if (str(values[MERCHANT_SETTLEMENT_KEYS.bothMode]) !== "both_required") return null;
  if (str(values[MERCHANT_SETTLEMENT_KEYS.splitRequested]) !== "Yes") return null;
  const fiat = num(values[MERCHANT_SETTLEMENT_KEYS.fiatPercent]);
  if (fiat === null || fiat <= 0 || fiat >= 100) return null;
  return { fiat, crypto: Math.round((100 - fiat) * 100) / 100 };
}
/* ─── MC02 authority binding (client-side mirror of the server rule) ───── */

export type AuthorityViewLike = {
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

/** True when the accepted authority still covers the current entity, representative and signatory. */
export function authorityViewMatches(view: AuthorityViewLike, values: QuestionnaireValues): boolean {
  if (!view || view.service !== "merchant") return false;
  const identifier = values["registration-notissued"] === true ? "not issued" : normText(values.registration);
  const same =
    normText(view.subjectName) === normText(values["company-name"]) &&
    normText(view.subjectJurisdiction) === normText(values.incorporation) &&
    (!view.subjectIdentifier || normText(view.subjectIdentifier) === identifier) &&
    normText(view.representativeName) === normText(values[MERCHANT_CONTACT_KEYS.name]) &&
    normText(view.authorityCapacity) === normText(capacityLabelForDocument(values));
  if (!same) return false;
  if (view.method === "link") {
    return (
      normText(view.signatoryName) === normText(values[MERCHANT_CONTACT_KEYS.signatoryName]) &&
      normText(view.signatoryEmail) === normText(values[MERCHANT_CONTACT_KEYS.signatoryEmail])
    );
  }
  return true;
}