/**
 * Doc 06 Digital / Crypto Wallet helpers (CW01–CW11). Pure functions shared by validation, typed-data build, UI,
 * Quick Check, server rules and tests. No browser or database access.
 */

import { isKnownIsoCurrencyCode } from "@/lib/catalogues/currencies";
import { INDUSTRY_CATALOGUE, resolveIndustryId } from "@/lib/catalogues/industries";
import { REGION_CATALOGUE, resolveRegionId } from "@/lib/catalogues/regions";
import {
  CRYPTO_ASSETS,
  CRYPTO_CAPACITIES,
  CRYPTO_CONTACT_KEYS,
  CRYPTO_FIAT_OPERATIONS,
  CRYPTO_FUNDING_KEYS,
  CRYPTO_FUNDING_SOURCES,
  CRYPTO_MEASURED_OPERATIONS,
  CRYPTO_OFFICER_CAPACITIES,
  CRYPTO_OTHER_ASSET_KEYS,
  CRYPTO_OWNERSHIP_KEYS,
  CRYPTO_QC_PICKER,
  CRYPTO_SERVICES,
  CRYPTO_WALLET_KEYS,
  actKey,
  assetKey,
  assetNetworksKey,
  cryptoLegalFormId,
  cryptoOwnershipBranch,
  fiatCurrenciesKey,
  fiatRailsKey,
  fundingKey,
  railsForCurrency,
  wholeNumber,
  cwSvcKey,
  type CryptoLegalForm,
  type CryptoOwnershipBranch,
} from "./crypto-config";
import { blockedCountryCodes, bool, licenceMode, meaningful, num, parseJsonList, str, type LicenceMode } from "./merchant-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

export { bool, meaningful, num, parseJsonList, str };

/* ─── route ─────────────────────────────────────────────────────────────── */

/** True when this typed/draft record is on the crypto route (company-only; a stale Individual record is not). */
export function isCryptoValues(values: QuestionnaireValues): boolean {
  return str(values.applicant) === "company" && str(values["account-type"]) === "crypto";
}

/** A crypto account type combined with any applicant other than Legal entity (CW01.2). */
export function isIndividualCryptoCarry(values: QuestionnaireValues): boolean {
  return str(values["account-type"]) === "crypto" && str(values.applicant) !== "" && str(values.applicant) !== "company";
}

/* ─── industries and website ────────────────────────────────────────────── */

export function cryptoIndustryIds(values: QuestionnaireValues, pickers: CountryPickers): string[] {
  const picked = (pickers[CRYPTO_QC_PICKER.industries] ?? [])
    .map((x) => (INDUSTRY_CATALOGUE.some((i) => i.id === x) ? x : (resolveIndustryId(x) ?? "")))
    .filter(Boolean);
  const legacy = picked.length ? "" : (resolveIndustryId(str(values.industry)) ?? "");
  return [...new Set([...picked, ...(legacy ? [legacy] : [])])];
}

export function cryptoWebsiteStatus(values: QuestionnaireValues): string {
  const raw = str(values["website-status"]);
  return raw === "not applicable" ? "not_applicable" : raw;
}

export function cryptoWebsiteUsable(values: QuestionnaireValues): boolean {
  return cryptoWebsiteStatus(values) === "available" && /^https?:\/\/\S+\.\S+/i.test(str(values.website));
}

/* ─── legal form ────────────────────────────────────────────────────────── */

export function cryptoForm(values: QuestionnaireValues): CryptoLegalForm {
  return cryptoLegalFormId(str(values["entity-type"]));
}

export function cryptoBranch(values: QuestionnaireValues): CryptoOwnershipBranch {
  return cryptoOwnershipBranch(cryptoForm(values), str(values[CRYPTO_OWNERSHIP_KEYS.listed]));
}

/** Companies (private limited / public limited) collect natural owners with percentages. */
export function isCompanyForm(form: CryptoLegalForm): boolean {
  return form === "private_limited_company" || form === "public_limited_company";
}

/* ─── services and wallet requirements (CW04) ───────────────────────────── */

export function selectedServices(values: QuestionnaireValues): string[] {
  return CRYPTO_SERVICES.filter((s) => bool(values[cwSvcKey(s.id)])).map((s) => s.id);
}

export function serviceSelected(values: QuestionnaireValues, id: string): boolean {
  return bool(values[cwSvcKey(id)]);
}

export type Level = "essential" | "preferred";
export const levelOf = (raw: unknown): Level => (str(raw) === "required" ? "essential" : "preferred");

export function custodyActive(values: QuestionnaireValues): boolean {
  return serviceSelected(values, "custody");
}

/** Key-control choice only applies while Wallets and custody is selected. */
export function activeKeyControl(values: QuestionnaireValues): string {
  return custodyActive(values) ? str(values[CRYPTO_WALLET_KEYS.keyControl]) : "";
}

/** Segregated custody is only relevant to provider-managed custody or no preference (never to self-custody). */
export function segregatedRelevant(values: QuestionnaireValues): boolean {
  const k = activeKeyControl(values);
  return k === "provider_managed" || k === "no_preference";
}

export function segregatedRequested(values: QuestionnaireValues): boolean {
  return segregatedRelevant(values) && bool(values[CRYPTO_WALLET_KEYS.segregated]);
}

export function multiUserRequested(values: QuestionnaireValues): boolean {
  return custodyActive(values) && bool(values[CRYPTO_WALLET_KEYS.multiUser]);
}

export function apiRequested(values: QuestionnaireValues): boolean {
  return custodyActive(values) && bool(values[CRYPTO_WALLET_KEYS.api]);
}

/** Fund-ownership question applies as soon as any wallet service is selected. */
export function fundsOwnerActive(values: QuestionnaireValues): string {
  return selectedServices(values).length ? str(values[CRYPTO_WALLET_KEYS.fundsOwner]) : "";
}

export function clientFundsActive(values: QuestionnaireValues): boolean {
  const o = fundsOwnerActive(values);
  return o === "client" || o === "both";
}

export function receiveOwnWallet(values: QuestionnaireValues): boolean {
  return serviceSelected(values, "receive") && bool(values[CRYPTO_WALLET_KEYS.receiveOwnWallet]);
}
export function receiveThirdParty(values: QuestionnaireValues): boolean {
  return serviceSelected(values, "receive") && bool(values[CRYPTO_WALLET_KEYS.receiveThirdParty]);
}
export function sendOwnWallet(values: QuestionnaireValues): boolean {
  return serviceSelected(values, "send") && bool(values[CRYPTO_WALLET_KEYS.sendOwnWallet]);
}
export function sendThirdParty(values: QuestionnaireValues): boolean {
  return serviceSelected(values, "send") && bool(values[CRYPTO_WALLET_KEYS.sendThirdParty]);
}
/** A third-party purpose is asked when either third-party direction applies. */
export function thirdPartyPurposeApplies(values: QuestionnaireValues): boolean {
  return receiveThirdParty(values) || sendThirdParty(values);
}

/* ─── fiat operations (CW05) ────────────────────────────────────────────── */

/** Active fiat operations: buy/convert from services, plus the optional deposits, withdrawals and balances. */
export function activeFiatOperations(values: QuestionnaireValues): string[] {
  return CRYPTO_FIAT_OPERATIONS.filter((o) =>
    "service" in o ? serviceSelected(values, o.service) : bool(values[o.optionalKey])
  ).map((o) => o.id);
}

/** Crypto-only use: no fiat operation is active, so every fiat field is hidden and no fiat requirement exists. */
export function cryptoOnly(values: QuestionnaireValues): boolean {
  return activeFiatOperations(values).length === 0;
}

export function fiatCurrencies(values: QuestionnaireValues, op: string): string[] {
  return [
    ...new Set(
      parseJsonList<string>(values[fiatCurrenciesKey(op)])
        .map((c) => str(c).toUpperCase())
        .filter(Boolean)
    ),
  ];
}

export function fiatRails(values: QuestionnaireValues, op: string, code: string): string[] {
  const valid = new Set(railsForCurrency(code).map((r) => r.id));
  return [...new Set(parseJsonList<string>(values[fiatRailsKey(op, code)]).map(str))].filter((id) => valid.has(id));
}

export type ActiveFiatOperation = { op: string; currencies: Array<{ code: string; rails: string[] }> };

/** Only ACTIVE operations: a deselected operation deactivates its currencies, rails and estimates (CW05.4). */
export function activeFiatDetails(values: QuestionnaireValues): ActiveFiatOperation[] {
  return activeFiatOperations(values).map((op) => ({
    op,
    currencies: fiatCurrencies(values, op).map((code) => ({ code, rails: fiatRails(values, op, code) })),
  }));
}

export function invalidFiatCodes(codes: string[]): string[] {
  return codes.filter((c) => !isKnownIsoCurrencyCode(c));
}

/** Multiple fiat balances are only possible when Fiat balances / accounts is active. */
export function multiBalanceRequested(values: QuestionnaireValues): boolean {
  return activeFiatOperations(values).includes("balance") && fiatCurrencies(values, "balance").length > 1;
}

/** Quick Check currency suggestion: a common selection offered per selected fiat operation, confirmed independently. */
export function qcFiatSuggestion(pickers: CountryPickers): string[] {
  return (pickers[CRYPTO_QC_PICKER.fiat] ?? []).map((c) => c.toUpperCase());
}

/** The Quick Check fiat question only appears when a fiat need exists (buy, convert or additional operation). */
export function qcFiatApplies(values: QuestionnaireValues): boolean {
  return serviceSelected(values, "buy") || serviceSelected(values, "convert") || activeFiatOperations(values).length > 0;
}

/* ─── digital assets and networks (CW05.1) ──────────────────────────────── */

export type ActiveAsset = { asset: string; networks: string[]; other: boolean; name?: string; reference?: string };

/** Every selected asset with its optional linked networks. A blank selection (no assets) is valid. */
export function activeAssets(values: QuestionnaireValues): ActiveAsset[] {
  const out: ActiveAsset[] = [];
  for (const a of CRYPTO_ASSETS) {
    if (!bool(values[assetKey(a.id)])) continue;
    const nets = parseJsonList<string>(values[assetNetworksKey(a.id)])
      .map(str)
      .filter((n) => (a.networks as readonly string[]).includes(n));
    out.push({ asset: a.id, networks: [...new Set(nets)], other: false });
  }
  if (bool(values[CRYPTO_OTHER_ASSET_KEYS.selected])) {
    const name = str(values[CRYPTO_OTHER_ASSET_KEYS.name]);
    const network = str(values[CRYPTO_OTHER_ASSET_KEYS.network]);
    const reference = str(values[CRYPTO_OTHER_ASSET_KEYS.reference]);
    if (name || network || reference) {
      out.push({ asset: name || "Other", networks: network ? [network] : [], other: true, name, reference });
    } else out.push({ asset: "Other", networks: [], other: true });
  }
  return out;
}

/** Linked asset/network identifiers, `ASSET:Network`, shared with the provider side. Blank networks stay unknown. */
export function assetNetworkPairs(values: QuestionnaireValues): Array<{ asset: string; network: string }> {
  return activeAssets(values).flatMap((a) => a.networks.map((n) => ({ asset: a.asset, network: n })));
}

/* ─── expected activity (CW06.1) ────────────────────────────────────────── */

/** Operations that can carry an expected-activity estimate: selected services and active fiat operations. */
export function measuredOperations(values: QuestionnaireValues): string[] {
  const fiat = new Set(activeFiatOperations(values));
  return CRYPTO_MEASURED_OPERATIONS.filter((m) => {
    if (m.id === "deposit" || m.id === "withdrawal") return fiat.has(m.id);
    return serviceSelected(values, m.id);
  }).map((m) => m.id);
}

export type OperationActivity = {
  op: string;
  unknown: boolean;
  /** Monthly EUR-equivalent volume. */
  volume: number | null;
  /** Whole transactions per month. */
  count: number | null;
};

export function operationActivities(values: QuestionnaireValues): OperationActivity[] {
  return measuredOperations(values).map((op) => {
    const unknown = bool(values[actKey(op, "unknown")]);
    return {
      op,
      unknown,
      volume: unknown ? null : num(values[actKey(op, "volume")]),
      count: unknown ? null : wholeNumber(values[actKey(op, "count")]),
    };
  });
}

/* ─── funding (CW06.2–CW06.4) ───────────────────────────────────────────── */

export function activeFundingSources(values: QuestionnaireValues): string[] {
  return CRYPTO_FUNDING_SOURCES.filter((s) => bool(values[fundingKey(s.id)])).map((s) => s.id);
}

export function fundingSelected(values: QuestionnaireValues, id: string): boolean {
  return bool(values[fundingKey(id)]);
}

/** Own-name bank/payment account question: only for fiat operations. */
export function ownBankAccountApplies(values: QuestionnaireValues): boolean {
  return !cryptoOnly(values);
}

export function activeOwnBankAccount(values: QuestionnaireValues): string {
  return ownBankAccountApplies(values) ? str(values[CRYPTO_FUNDING_KEYS.ownBankAccount]) : "";
}

/** Fiat corridors (incoming origins / outgoing destinations) only exist for fiat operations. */
export function corridorsApply(values: QuestionnaireValues): boolean {
  return !cryptoOnly(values);
}

export type RegionOrCountry = { countries: string[]; regions: string[] };

/** Splits a mixed country / region selection into explicit countries and G08 region ids. */
export function splitRegionSelection(list: string[]): RegionOrCountry {
  const countries: string[] = [];
  const regions: string[] = [];
  for (const raw of list.map(str).filter(Boolean)) {
    const id = resolveRegionId(raw);
    if (id) regions.push(id);
    else countries.push(raw);
  }
  return { countries: [...new Set(countries)], regions: [...new Set(regions)] };
}

/**
 * A region that spans countries with different provider restrictions (policy-blocked countries inside it) needs the
 * material corridor clarified before it is confirmed (CW06.4). Returns the region ids needing clarification.
 */
export function regionsNeedingCorridor(list: string[]): string[] {
  const blocked = blockedCountryCodes();
  return splitRegionSelection(list).regions.filter((id) => {
    const def = REGION_CATALOGUE.find((r) => r.id === id);
    return Boolean(def?.countryCodes.some((c) => blocked.has(c)));
  });
}

export function incomingSelection(values: QuestionnaireValues, pickers: CountryPickers): string[] {
  if (!corridorsApply(values) || bool(values[CRYPTO_FUNDING_KEYS.incomingUnknown])) return [];
  return pickers[CRYPTO_FUNDING_KEYS.incoming] ?? [];
}
export function outgoingSelection(values: QuestionnaireValues, pickers: CountryPickers): string[] {
  if (!corridorsApply(values) || bool(values[CRYPTO_FUNDING_KEYS.outgoingUnknown])) return [];
  return pickers[CRYPTO_FUNDING_KEYS.outgoing] ?? [];
}

export function corridorClarificationNeeded(values: QuestionnaireValues, pickers: CountryPickers): string[] {
  return [
    ...new Set([...regionsNeedingCorridor(incomingSelection(values, pickers)), ...regionsNeedingCorridor(outgoingSelection(values, pickers))]),
  ];
}

/* ─── capacity and authority (CW02) ─────────────────────────────────────── */

export function normaliseCryptoCapacity(raw: unknown, other?: unknown): { capacity: string; other: string } {
  const t = str(raw);
  if (!t) return { capacity: "", other: str(other) };
  const low = t.toLowerCase();
  if (low === "partner" || low === "member" || low === "partner/member") return { capacity: "Partner / member", other: "" };
  if (["trustee", "council member", "council member/trustee", "council member / trustee"].includes(low)) {
    return { capacity: "Council member / trustee", other: "" };
  }
  const hit = (CRYPTO_CAPACITIES as readonly string[]).find((c) => c.toLowerCase() === low);
  if (hit) return { capacity: hit, other: hit === "Other" ? str(other) : "" };
  return { capacity: "Other", other: str(other) || t };
}

export function cryptoCapacity(values: QuestionnaireValues): string {
  return normaliseCryptoCapacity(values[CRYPTO_CONTACT_KEYS.capacity], values[CRYPTO_CONTACT_KEYS.capacityOther]).capacity;
}

export function cryptoCapacityLabel(values: QuestionnaireValues): string {
  const c = normaliseCryptoCapacity(values[CRYPTO_CONTACT_KEYS.capacity], values[CRYPTO_CONTACT_KEYS.capacityOther]);
  return c.capacity === "Other" ? c.other || "Other" : c.capacity;
}

/**
 * CW02.1: an authorised officer confirms capacity on their own declaration, using the signatory role that suits the
 * legal form (a director for a company, a partner/member for a partnership or LLP, a council member/trustee for a
 * foundation, association or trust). Every other capacity goes through accepted authority.
 */
export function isOfficerCapacity(values: QuestionnaireValues): boolean {
  const cap = cryptoCapacity(values);
  const form = cryptoForm(values);
  if (!cap) return false;
  if (!form) return cap === "Director";
  return CRYPTO_OFFICER_CAPACITIES[form].includes(cap);
}

export function cryptoNeedsAuthorityRoute(values: QuestionnaireValues): boolean {
  return Boolean(cryptoCapacity(values)) && !isOfficerCapacity(values);
}

export function officerDeclarationLabel(values: QuestionnaireValues): string {
  const name = str(values["company-name"]) || "the applicant";
  const cap = cryptoCapacity(values);
  const role =
    cap === "Partner / member"
      ? "an authorised partner or member"
      : cap === "Council member / trustee"
        ? "an authorised council member or trustee"
        : "a director";
  return `I am ${role} of ${name} and am authorised to act and provide information on its behalf.`;
}

function fnv(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** CW02.2: authority is bound to the applicant, representative, capacity and signatory. */
export function cryptoAuthorityFingerprint(values: QuestionnaireValues): string {
  const K = CRYPTO_CONTACT_KEYS;
  return fnv(
    [
      str(values["company-name"]).toLowerCase(),
      str(values.registration).toLowerCase(),
      str(values.incorporation).toLowerCase(),
      str(values[K.name]).toLowerCase(),
      str(values[K.email]).toLowerCase(),
      cryptoCapacityLabel(values).toLowerCase(),
      str(values[K.signatoryName]).toLowerCase(),
      str(values[K.signatoryEmail]).toLowerCase(),
    ].join("|")
  );
}

export type CryptoAuthorityView = {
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

/** True when the accepted authority still covers the current applicant, representative, capacity and signatory. */
export function cryptoAuthorityMatches(view: CryptoAuthorityView, values: QuestionnaireValues): boolean {
  if (!view || view.service !== "crypto") return false;
  const K = CRYPTO_CONTACT_KEYS;
  const identifier = values["registration-notissued"] === true ? "not issued" : normText(values.registration);
  const same =
    normText(view.subjectName) === normText(values["company-name"]) &&
    normText(view.subjectJurisdiction) === normText(values.incorporation) &&
    (!view.subjectIdentifier || normText(view.subjectIdentifier) === identifier) &&
    normText(view.representativeName) === normText(values[K.name]) &&
    normText(view.authorityCapacity) === normText(cryptoCapacityLabel(values));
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

/* ─── ownership (CW07) ──────────────────────────────────────────────────── */

export type CryptoPerson = {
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

export type CryptoEntityHolder = {
  id: string;
  legalName?: string;
  jurisdiction?: string;
  interest?: string;
  /** Natural persons behind the entity holding are recorded in the persons list; this explains an unresolved chain. */
  lookThrough?: string;
};

export type CryptoRole = {
  id: string;
  role?: string;
  holderKind?: "person" | "entity";
  fullName?: string;
  dob?: string;
  nationalities?: string[];
  residence?: string;
  /** Beneficiary class description (no personal identity needed). */
  classDescription?: string;
  entityName?: string;
  entityJurisdiction?: string;
  /** Names of the natural persons behind an entity-held role. */
  behind?: string;
  behindExplanation?: string;
  note?: string;
};

export function cryptoPersons(values: QuestionnaireValues): CryptoPerson[] {
  return parseJsonList<CryptoPerson>(values[CRYPTO_OWNERSHIP_KEYS.persons]);
}
export function cryptoEntityHolders(values: QuestionnaireValues): CryptoEntityHolder[] {
  return parseJsonList<CryptoEntityHolder>(values[CRYPTO_OWNERSHIP_KEYS.entityHolders]);
}
export function cryptoRoles(values: QuestionnaireValues): CryptoRole[] {
  return parseJsonList<CryptoRole>(values[CRYPTO_OWNERSHIP_KEYS.roles]);
}

/** Percentages describe ownership on the company branch and on partnerships with fixed interests only (CW07.2). */
export function percentagesApply(values: QuestionnaireValues): boolean {
  const b = cryptoBranch(values);
  if (b === "company") return true;
  if (b === "partnership") return str(values[CRYPTO_OWNERSHIP_KEYS.fixedInterests]) === "Yes";
  return false;
}

/** Natural-person records apply to the company and partnership branches; role records to the non-share branches. */
export function usesPersons(values: QuestionnaireValues): boolean {
  const b = cryptoBranch(values);
  return b === "company" || b === "partnership";
}

export function usesRoles(values: QuestionnaireValues): boolean {
  const b = cryptoBranch(values);
  return b === "foundation" || b === "association" || b === "trust";
}

/** Entity shareholders/members: company and partnership branches only (look-through for entity members). */
export function activeEntityHolders(values: QuestionnaireValues): CryptoEntityHolder[] {
  if (!usesPersons(values)) return [];
  return str(values.corporate) === "Yes" ? cryptoEntityHolders(values) : [];
}

export function activePersons(values: QuestionnaireValues): CryptoPerson[] {
  return usesPersons(values) ? cryptoPersons(values) : [];
}

export function activeRoles(values: QuestionnaireValues): CryptoRole[] {
  if (!usesRoles(values)) return [];
  const allowed = new Set<string>(
    cryptoBranch(values) === "foundation"
      ? ["Founder", "Council member / trustee", "Protector / guardian", "Beneficiary or class", "Other control"]
      : cryptoBranch(values) === "association"
        ? ["Governing body", "Senior management", "Actual control"]
        : ["Settlor", "Trustee", "Protector", "Beneficiary or class", "Other control"]
  );
  return cryptoRoles(values).filter((r) => allowed.has(str(r.role)));
}

export function ownershipCoverage(persons: CryptoPerson[]): number {
  return persons.reduce((s, p) => s + (num(p.ownership) ?? 0), 0);
}

export function personNationalities(p: { id: string; nationalities?: string[] }, pickers: CountryPickers, prefix = "cw-person-nat"): string[] {
  const picked = pickers[`${prefix}-${p.id}`];
  return [...new Set((picked && picked.length ? picked : (p.nationalities ?? [])).filter(Boolean))];
}

/** The listed-PLC branch records the exchange and ticker; hidden owner fields are never validated or exported. */
export function listedPlc(values: QuestionnaireValues): boolean {
  return cryptoBranch(values) === "listed_plc";
}

/** Group name only while "part of a group" is Yes (conditional, optional). */
export function groupMember(values: QuestionnaireValues): boolean {
  return str(values.group) === "Yes";
}

/* ─── trust / licence details (CW03) ────────────────────────────────────── */

export function isTrustForm(values: QuestionnaireValues): boolean {
  return cryptoForm(values) === "trust";
}

/* ─── licensing (CW03.4) ────────────────────────────────────────────────── */

export const CRYPTO_LICENCE_STATUS_KEY = "cw-licence-status";

export const CRYPTO_LICENCE_STATUSES = [
  { value: "authorised", label: "Authorised / registered" },
  { value: "pending", label: "Application pending" },
  { value: "not_required", label: "Not required for this activity" },
  { value: "unclear", label: "Unclear / to be confirmed" },
] as const;

export type CryptoLicenceState = {
  mode: LicenceMode;
  /** The licence status question is asked (activity is licence-relevant). */
  asks: boolean;
  status: string;
  /** Licence name, reference, issuer and jurisdiction are collected (authorised or pending). */
  needsDetails: boolean;
  /** A reference is required (authorised only; a pending application may not have one yet). */
  needsReference: boolean;
  /** Pending authorisation is never treated as an active licence. */
  pending: boolean;
  /** Unclear goes to clarification and is distinct from pending. */
  unclear: boolean;
  allowNotRequired: boolean;
};

export function cryptoLicenceState(values: QuestionnaireValues, industryIds: string[]): CryptoLicenceState {
  const mode = licenceMode(industryIds);
  if (mode === "none") {
    return { mode, asks: false, status: "", needsDetails: false, needsReference: false, pending: false, unclear: false, allowNotRequired: false };
  }
  const allowNotRequired = mode === "conditional";
  let status = str(values[CRYPTO_LICENCE_STATUS_KEY]);
  if (status === "not_required" && !allowNotRequired) status = "";
  return {
    mode,
    asks: true,
    status,
    needsDetails: status === "authorised" || status === "pending",
    needsReference: status === "authorised",
    pending: status === "pending",
    unclear: status === "unclear",
    allowNotRequired,
  };
}

/* ─── sensitive content (CW06.5) ────────────────────────────────────────── */

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

/**
 * Returns a message when free text looks like a credential, seed phrase, private key or payment card. With
 * `allowPublicIdentifiers` (the optional public token / asset reference) wallet-style public addresses are tolerated,
 * because a public token contract identifier is a legitimate reference; secrets never are.
 */
export function sensitiveContentIssue(text: unknown, opts: { allowPublicIdentifiers?: boolean } = {}): string | null {
  const t = String(text ?? "");
  if (!t.trim()) return null;
  const words = t.trim().split(/\s+/);
  if ([12, 15, 18, 21, 24].includes(words.length) && words.every((w) => /^[a-z]{3,8}$/.test(w))) {
    return "This looks like a recovery (seed) phrase. Never enter one here.";
  }
  if (/\b(seed phrase|recovery phrase|mnemonic|private key|passphrase|password|api[_ -]?secret|secret key)\s*[:=]/i.test(t)) {
    return "Please do not enter credentials, seed phrases or private keys.";
  }
  if (/\b[0-9a-f]{64}\b/i.test(t) || /\b[xyz]prv[1-9A-HJ-NP-Za-km-z]{40,}\b/.test(t) || /\b[5KL][1-9A-HJ-NP-Za-km-z]{50,51}\b/.test(t)) {
    return "This looks like a private key. Never enter one here.";
  }
  const cardCandidates = t.match(/\b(?:\d[ -]?){13,19}\b/g) ?? [];
  for (const c of cardCandidates) {
    const digits = c.replace(/[^\d]/g, "");
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return "Please do not enter payment-card details.";
  }
  if (!opts.allowPublicIdentifiers) {
    if (
      /\b0x[a-fA-F0-9]{40}\b/.test(t) ||
      /\b(?:bc1|tb1)[a-z0-9]{25,60}\b/.test(t) ||
      /\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b/.test(t) ||
      /\bT[1-9A-HJ-NP-Za-km-z]{33}\b/.test(t)
    ) {
      return "Please do not enter wallet addresses in this assessment.";
    }
  }
  return null;
}

/* ─── exclusions ────────────────────────────────────────────────────────── */

export function exclusionEntries(pickers: CountryPickers): string[] {
  return (pickers[CRYPTO_QC_PICKER.exclusions] ?? []).map((s) => String(s).trim()).filter(Boolean);
}

/* ─── numbers ───────────────────────────────────────────────────────────── */

export const eurFormat = (n: number) => `€${n.toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
export { wholeNumber };
