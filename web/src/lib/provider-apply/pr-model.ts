/**
 * Doc 07 Provider Registration — typed accessors, defaults and legacy migration for the PR journey.
 *
 * The draft stays a `ProviderDraftState` (core / licenses / offers / documents) so earlier drafts keep working; this
 * module reads and writes the PR-specific blocks inside it and maps legacy answers onto them without silently deleting
 * anything (legacy values are kept as inactive history under `legacy*` keys).
 */

import { INDUSTRY_CATALOGUE, industryLabels, resolveIndustryId } from "@/lib/catalogues/industries";
import { isKnownIsoCurrencyCode } from "@/lib/catalogues/currencies";
import type { FactSource } from "@/lib/catalogues/provenance";
import {
  AUTH_ACTIVE_STATUSES,
  CRYPTO_FINANCE_TABS,
  FINANCE_TABS,
  PR_FAMILY_AVAILABILITY,
  PR_FAMILY_ORDER,
  authFramework,
  decisionFromStatus,
  institutionTypeId,
  institutionTypeLabel,
  migrateLegacyAuthStatus,
  statusFromDecision,
  type FinanceTabId,
  type PrFamily,
} from "./pr-config";
import { SERVICES } from "./config";
import type { ProviderDraftState, ProviderLicense, ProviderOffer } from "./types";

export const PR_STATE_VERSION = "pr-2026-11-19";

/* ─── tiny accessors ──────────────────────────────────────────────────────────────────────────────────────── */

export const str = (v: unknown): string => String(v ?? "").trim();
export const arr = <T = string>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
export const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
export const bool = (v: unknown): boolean => v === true;
export const num = (v: unknown): number | null => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(String(v).replace(/[,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};

/* ─── currencies (G01 / PR05 / PR09) ──────────────────────────────────────────────────────────────────────── */

export type CurrencySet = {
  /** Selected EUR / GBP / USD. */
  fiat: string[];
  /** A multicurrency balance set is offered. Not a currency code. */
  multi: boolean;
  /** The actual currencies held together under Multicurrency. */
  balances: string[];
  /** Additional real ISO fiat codes (for example CHF). */
  other: string[];
};

export const emptyCurrencySet = (): CurrencySet => ({ fiat: [], multi: false, balances: [], other: [] });

export function readCurrencySet(raw: unknown): CurrencySet {
  const r = rec(raw);
  return {
    fiat: arr(r.fiat).map(str).filter(Boolean),
    multi: r.multi === true,
    balances: arr(r.balances).map((c) => str(c).toUpperCase()).filter(Boolean),
    other: arr(r.other).map((c) => str(c).toUpperCase()).filter(Boolean),
  };
}

/** Concrete ISO codes (the Multicurrency token itself is never a code). */
export function currencyCodes(set: CurrencySet): string[] {
  const out = new Set<string>();
  for (const c of [...set.fiat, ...set.other]) if (c && c.toLowerCase() !== "multicurrency") out.add(c.toUpperCase());
  if (set.multi) for (const c of set.balances) out.add(c.toUpperCase());
  return [...out];
}

export function currencySetErrors(set: CurrencySet, label: string, opts: { required?: boolean } = {}): string[] {
  const errors: string[] = [];
  if (opts.required && !currencyCodes(set).length && !set.multi) errors.push(`${label}: select at least one currency.`);
  if (set.multi && set.balances.length < 2) {
    errors.push(`${label}: Multicurrency needs the actual currencies held together (at least two).`);
  }
  for (const c of [...set.other, ...set.balances]) {
    if (!isKnownIsoCurrencyCode(c)) errors.push(`${label}: “${c}” is not a valid ISO fiat currency code.`);
  }
  return errors;
}

/** Legacy `currencies: ["EUR","Multicurrency","Other"]` + `otherCurrencies: "CHF, SEK"` → structured set. */
export function currencySetFromLegacy(legacy: string[], otherCsv?: string): CurrencySet {
  const fiat = legacy.filter((c) => ["EUR", "GBP", "USD"].includes(c));
  const multi = legacy.includes("Multicurrency");
  const other = String(otherCsv ?? "")
    .split(/[,;\s]+/)
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{3}$/.test(c) && !["EUR", "GBP", "USD"].includes(c));
  return { fiat, multi, balances: multi ? [...fiat, ...other] : [], other };
}

/* ─── PR03 families ───────────────────────────────────────────────────────────────────────────────────────── */

export function softwareOnly(core: Record<string, unknown>): boolean {
  return core.softwareOnly === true;
}

/** Families shown for the chosen institution type. Software-only providers see tools only. */
export function familyChoices(core: Record<string, unknown>): {
  shown: PrFamily[];
  optional: PrFamily[];
} {
  if (softwareOnly(core)) return { shown: ["tools"], optional: [] };
  const id = institutionTypeId(core.type);
  if (!id) return { shown: [], optional: [] };
  const a = PR_FAMILY_AVAILABILITY[id];
  const order = (list: PrFamily[]) => PR_FAMILY_ORDER.filter((f) => list.includes(f));
  return { shown: order(a.default), optional: order(a.withBasis) };
}

export function familyRequiresBasis(core: Record<string, unknown>, family: PrFamily): boolean {
  const id = institutionTypeId(core.type);
  if (!id || softwareOnly(core)) return false;
  return PR_FAMILY_AVAILABILITY[id].withBasis.includes(family);
}

export function familyAllowed(core: Record<string, unknown>, family: PrFamily): boolean {
  const { shown, optional } = familyChoices(core);
  return shown.includes(family) || optional.includes(family);
}

export function isPrFamily(v: string): v is PrFamily {
  return (PR_FAMILY_ORDER as readonly string[]).includes(v);
}

/** Active offers that are allowed for this institution type. Inactive / disallowed branches are history only. */
export function effectiveOffers(state: ProviderDraftState): ProviderOffer[] {
  return state.offers.filter((o) => o.active !== false && isPrFamily(o.family) && familyAllowed(state.core, o.family));
}

export function effectiveFamilies(state: ProviderDraftState): PrFamily[] {
  return effectiveOffers(state).map((o) => o.family as PrFamily);
}

export function offerOf(state: ProviderDraftState, family: PrFamily): ProviderOffer | undefined {
  return effectiveOffers(state).find((o) => o.family === family);
}

/** Financing tabs the institution may select. CASP/VASP only see eligible crypto financing. */
export function selectableFinanceTabs(core: Record<string, unknown>): FinanceTabId[] {
  const id = institutionTypeId(core.type);
  if (id === "casp" || id === "vasp") return CRYPTO_FINANCE_TABS;
  return FINANCE_TABS.map((t) => t.id);
}

export function financeTabIdFromLabel(label: string): FinanceTabId | null {
  const t = FINANCE_TABS.find((x) => x.label === label || x.id === label);
  return t?.id ?? null;
}

/** Selected financing tab ids (only valid tabs for the institution type). */
export function selectedFinanceTabs(state: ProviderDraftState): FinanceTabId[] {
  const o = offerOf(state, "finance");
  if (!o) return [];
  const allowed = new Set(selectableFinanceTabs(state.core));
  return arr(o.data.services)
    .map((s) => financeTabIdFromLabel(s))
    .filter((id): id is FinanceTabId => Boolean(id) && allowed.has(id as FinanceTabId));
}

/* ─── PR01 identity ───────────────────────────────────────────────────────────────────────────────────────── */

export function normaliseName(s: unknown): string {
  return str(s)
    .toLowerCase()
    .replace(/[.,'’]/g, "")
    .replace(/\b(ltd|limited|llc|llp|plc|inc|gmbh|sa|ag|bv|corp|corporation|co)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * PR01 acceptance: a name shared with another group entity must not merge their credentials or approval.
 * The identity key is registration + jurisdiction (legal name alone never identifies an entity).
 */
export function entityKey(e: { legalName?: unknown; registration?: unknown; country?: unknown }): string {
  const reg = str(e.registration).toLowerCase().replace(/[^a-z0-9]/g, "");
  const country = str(e.country).toLowerCase();
  if (reg && country) return `${country}:${reg}`;
  return `name:${normaliseName(e.legalName)}:${country}`;
}

export type GroupEntity = { id: string; legalName: string; registration: string; country: string };

export function groupEntities(core: Record<string, unknown>): GroupEntity[] {
  return arr<Record<string, unknown>>(core.groupEntities).map((g, i) => ({
    id: str(g.id) || `grp-${i + 1}`,
    legalName: str(g.legalName),
    registration: str(g.registration),
    country: str(g.country),
  }));
}

export function registeringEntity(core: Record<string, unknown>): GroupEntity {
  return { id: "self", legalName: str(core.legalName), registration: str(core.registration), country: str(core.country) };
}

/** Entities that can hold an authorisation or deliver a service: the registering entity plus declared group entities. */
export function holdingEntityOptions(core: Record<string, unknown>): GroupEntity[] {
  return [registeringEntity(core), ...groupEntities(core).filter((g) => g.legalName)];
}

export function fieldSource(core: Record<string, unknown>, field: string): FactSource {
  const s = str(rec(core.fieldSources)[field]);
  return s === "website_extracted" || s === "independently_confirmed" ? s : "declared";
}

/* ─── PR02 authorisations ─────────────────────────────────────────────────────────────────────────────────── */

export type AuthRecord = {
  id: string;
  framework: string;
  statusId: string;
  holderId: string;
  authority: string;
  country: string;
  reference: string;
  issuedOn: string;
  expiresOn: string;
  registerUrl: string;
  conditions: string;
  fiCategory: string;
  services: string[];
  territories: string[];
  explain: string;
  /** Internal verification — set by Admin only, never by the provider. */
  verification: { status: "unverified" | "verified" | "rejected"; source: string; assessor: string; date: string };
};

export function readAuthRecord(l: ProviderLicense): AuthRecord {
  const d = l.data;
  const legacy = migrateLegacyAuthStatus(str(d.status));
  const v = rec(d.verification);
  const vs = str(v.status);
  return {
    id: l.id,
    framework: str(d.framework) || legacy.framework || "",
    statusId: str(d.statusId) || legacy.status || "",
    holderId: str(d.holderId) || "self",
    authority: str(d.authority),
    country: str(d.country),
    reference: str(d.reference),
    issuedOn: str(d.issuedOn),
    expiresOn: str(d.expiresOn),
    registerUrl: str(d.registerUrl) || str(d.register),
    conditions: str(d.conditions) || str(d.scope),
    fiCategory: str(d.fiCategory),
    services: arr(d.services).map(str),
    territories: arr(d.territories).map(str),
    explain: str(d.explain),
    verification: {
      status: vs === "verified" || vs === "rejected" ? vs : "unverified",
      source: str(v.source),
      assessor: str(v.assessor),
      date: str(v.date),
    },
  };
}

export function authRecords(state: ProviderDraftState): AuthRecord[] {
  return state.licenses.map(readAuthRecord);
}

/**
 * PR02.2: a registration, pending application or public claim provides NO automatic service approval. A record backs a
 * service only when its status is active AND the approved source verified it.
 */
export function authBacksServices(r: AuthRecord): boolean {
  return (
    (AUTH_ACTIVE_STATUSES as readonly string[]).includes(r.statusId) &&
    r.verification.status === "verified" &&
    r.framework !== "none"
  );
}

/** Records that could support a family (framework-compatible), regardless of verification. */
export function recordsForFamily(state: ProviderDraftState, family: PrFamily): AuthRecord[] {
  return authRecords(state).filter((r) => authFramework(r.framework)?.families.includes(family));
}

/** Does any verified record of the right framework cover this service for this territory? */
export function permissionCovers(
  state: ProviderDraftState,
  family: PrFamily,
  opts: { service?: string; territory?: string; holderId?: string } = {}
): boolean {
  return recordsForFamily(state, family).some((r) => {
    if (!authBacksServices(r)) return false;
    if (opts.holderId && r.holderId !== opts.holderId) return false;
    if (opts.service && r.services.length && !r.services.includes(opts.service)) return false;
    if (opts.territory && r.territories.length && !r.territories.includes(opts.territory)) return false;
    return true;
  });
}

export type DeliveryRecord = {
  who: "self" | "group" | "partner" | "";
  entityName: string;
  role: string;
  licenceId: string;
  evidence: string;
};

export function deliveryFor(offer: ProviderOffer | undefined, key: string): DeliveryRecord {
  const d = rec(rec(offer?.data.delivery)[key]);
  const who = str(d.who);
  return {
    who: who === "self" || who === "group" || who === "partner" ? who : "",
    entityName: str(d.entityName),
    role: str(d.role),
    licenceId: str(d.licenceId),
    evidence: str(d.evidence),
  };
}

/**
 * PR02.3: with one applicable verified authorisation it is shown automatically; with several the association must be
 * explicit. A partner's permission never silently becomes the provider's.
 */
export function deliveryAssociation(
  state: ProviderDraftState,
  family: PrFamily,
  key: string
): { mode: "auto" | "choose" | "none"; licenceId?: string; options: AuthRecord[] } {
  const offer = state.offers.find((o) => o.family === family);
  const rec0 = deliveryFor(offer, key);
  const options = recordsForFamily(state, family).filter((r) =>
    rec0.who === "self" ? r.holderId === "self" : rec0.who === "group" ? r.holderId !== "self" : true
  );
  if (rec0.who === "partner") return { mode: "none", options: [] };
  if (options.length === 1) return { mode: "auto", licenceId: options[0].id, options };
  if (options.length === 0) return { mode: "none", options };
  return { mode: "choose", licenceId: rec0.licenceId || undefined, options };
}

/* ─── industry policy (G08 / PR04) ────────────────────────────────────────────────────────────────────────── */

/** `core.industryPolicy`: industry id → status code (yes / review / no / unknown). */
export function industryPolicy(core: Record<string, unknown>): Record<string, string> {
  const raw = rec(core.industryPolicy);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const id = resolveIndustryId(k);
    if (id) out[id] = statusFromDecision(decisionFromStatus(v));
  }
  return out;
}

export function lowMediumIndustryIds(): string[] {
  return INDUSTRY_CATALOGUE.filter((i) => !i.higherRisk).map((i) => i.id);
}

/* ─── legacy migration ────────────────────────────────────────────────────────────────────────────────────── */

const LEGACY_FINANCE_MAP: Record<string, string> = {
  "Business loans / working-capital finance": "Business loans",
  "Revolving credit / overdraft facilities": "Credit facilities / credit lines",
  "Trade finance": "Trade finance",
  "Letters of credit (LCs)": "Trade finance",
  "Letters of guarantee (LGs)": "Trade finance",
  "Lombard loans / lending against pledged financial assets": "Lombard / asset-backed lending",
  "Project finance": "Project finance",
  "Maritime / vessel finance": "Shipping / vessel finance",
};

const LEGACY_CORRESPONDENT_MAP: Record<string, string> = {
  "Currency conversion and FX": "Foreign exchange (FX)",
  "Banking as a Service (BaaS)": "Banking-as-a-Service (BaaS)",
  "Card issuing": "Card issuing for clients",
  "Crypto on ramp (fiat to crypto)": "Crypto on-ramp",
  "Crypto off ramp (crypto to fiat)": "Crypto off-ramp",
  "Fixed term deposits (institution own funds)": "Fixed-term deposits (own funds)",
};

const LEGACY_BANK_MAP: Record<string, string> = {
  "Corporate cards": "Corporate cards",
  "Foreign exchange (FX)": "Foreign exchange (FX)",
  "Fixed-term deposits": "Savings / fixed deposits",
};

const LEGACY_PRIVATE_MAP: Record<string, string> = {
  "Investment advisory services": "Investment advice / management",
  "Discretionary portfolio management": "Investment advice / management",
};

const LEGACY_MERCHANT_MAP: Record<string, string> = {
  "Online card payments": "Online payments",
  "In-person card payments / POS": "In-person POS",
};

function mapServices(
  services: string[],
  current: string[],
  legacyMap: Record<string, string>
): { services: string[]; legacy: string[] } {
  const keep = new Set(current);
  const out: string[] = [];
  const legacy: string[] = [];
  for (const s of services) {
    if (keep.has(s)) out.push(s);
    else if (legacyMap[s]) out.push(legacyMap[s]);
    else legacy.push(s);
  }
  return { services: [...new Set(out)], legacy };
}

/**
 * Idempotent migration of an earlier draft onto the PR model. Nothing is deleted: answers that have no PR equivalent
 * are kept as inactive `legacy*` history and never reach validation, summaries or matching.
 */
export function migrateProviderState(input: ProviderDraftState): ProviderDraftState {
  if (input.prVersion === PR_STATE_VERSION) return input;

  const core: Record<string, unknown> = { ...input.core };

  // PR01: institution type onto the shared catalogue.
  const typeId = institutionTypeId(core.type);
  if (core.type && !typeId) {
    core.typeLegacy = core.type;
    core.type = "";
  } else if (typeId) core.type = institutionTypeLabel(typeId);

  // G08: index-keyed industry matrix → id-keyed policy (old index order = current catalogue order).
  if (!core.industryPolicy && core.sharedIndustries && typeof core.sharedIndustries === "object") {
    const labels = industryLabels();
    const policy: Record<string, string> = {};
    for (const [idx, status] of Object.entries(core.sharedIndustries as Record<string, string>)) {
      const label = labels[Number(idx)];
      const id = label ? resolveIndustryId(label) : null;
      if (id && status) policy[id] = statusFromDecision(decisionFromStatus(status));
    }
    core.industryPolicy = policy;
  }

  const licenses: ProviderLicense[] = input.licenses.map((l) => {
    const migrated = migrateLegacyAuthStatus(str(l.data.status));
    return {
      ...l,
      data: {
        ...l.data,
        framework: l.data.framework ?? migrated.framework ?? "",
        statusId: l.data.statusId ?? migrated.status ?? "",
        holderId: l.data.holderId ?? "self",
        registerUrl: l.data.registerUrl ?? l.data.register ?? "",
        conditions: l.data.conditions ?? l.data.scope ?? "",
      },
    };
  });

  const offers: ProviderOffer[] = input.offers.map((o) => {
    const data: Record<string, unknown> = { ...o.data };
    const services = arr(data.services).map(str);
    const family = o.family;
    if (SERVICES[family]) {
      const legacyMap =
        family === "finance"
          ? LEGACY_FINANCE_MAP
          : family === "correspondent"
            ? LEGACY_CORRESPONDENT_MAP
            : family === "bank"
              ? LEGACY_BANK_MAP
              : family === "private"
                ? LEGACY_PRIVATE_MAP
                : family === "merchant"
                  ? LEGACY_MERCHANT_MAP
                  : {};
      const mapped = mapServices(services, SERVICES[family], legacyMap);
      data.services = mapped.services;
      if (mapped.legacy.length) data.legacyServices = [...new Set([...arr(data.legacyServices), ...mapped.legacy])];
    }
    if (!data.currencySet) {
      data.currencySet = currencySetFromLegacy(arr(data.currencies).map(str), str(data.otherCurrencies));
    }
    return { ...o, data };
  });

  return { ...input, core, licenses, offers, prVersion: PR_STATE_VERSION };
}

/** Inactive history: keys that exist on a draft but must not reach validation, summaries or matching. */
export function hasLegacyHistory(state: ProviderDraftState): boolean {
  return state.offers.some((o) => arr(o.data.legacyServices).length > 0) || Boolean(state.core.typeLegacy);
}
