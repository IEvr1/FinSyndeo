/**
 * CR09.3 / CR11 — typed record for the Financial institution / Correspondent route.
 *
 * Only ACTIVE answers are exported: retired fields, inactive branches (other categories, client funds off, tools No,
 * group No, hidden ownership branches) and inactive history never reach `requirements`, the review parties, the Admin
 * profile or matching. Validation, review, export and matching all read the same active-branch helpers.
 */

import { industryLabel, resolveIndustryId } from "@/lib/catalogues/industries";
import {
  CO_AMOUNT_LIMITS,
  CO_CLIENT_TYPES,
  CO_COUNT_LIMITS,
  CO_CRYPTO_SERVICES,
  CO_MLRO_SHORTCUT_KEY,
  CO_MULTICURRENCY_LEVEL_KEY,
  CO_OPERATOR_KEY,
  CO_PAYMENT_ROUTES,
  CO_QC_KEYS,
  CO_TOOLS,
  authorisationJurisdiction,
  clientFundsActive,
  coCapacityLabel,
  coCryptoServiceKey,
  coClientTypeKey,
  coRailKey,
  coSvcKey,
  currencyLevel,
  flowCountriesKey,
  flowKey,
  flowState,
  institutionCategoryLabel,
  isActiveAuthorisationStatus,
  normaliseCountBand,
  parseJsonList,
  percentageBranch,
  railLevel,
  regionDisplayLabel,
  type CoCorporateShareholder,
  type CoFlowScope,
  type CoUbo,
} from "./correspondent-config";
import { PB_EXCLUSIONS_PICKER, PB_SCOPE_COUNTRIES_PICKER, PB_SCOPE_TYPES_PICKER } from "./pb-helpers";
import { activeCorrespondentBranch, activeExistingProviders } from "./validate-correspondent";
import type { CountryPickers, QuestionnaireValues } from "./types";

type Rec = Record<string, unknown>;

function v(values: QuestionnaireValues, id: string): string {
  const raw = values[id];
  if (raw === undefined || raw === null) return "";
  if (typeof raw === "boolean") return raw ? "Yes" : "";
  if (Array.isArray(raw)) return raw.join(", ");
  return String(raw).trim();
}

function b(values: QuestionnaireValues, id: string): boolean {
  return values[id] === true;
}

function req(key: string, value: unknown, level: "essential" | "preferred" = "essential") {
  return { value, level, key };
}

/** The legacy engine catalogue labels for the five types it knows; other ids stay unmapped (-> clarification). */
export function legacyEngineType(categoryId: string): string {
  switch (categoryId) {
    case "bank":
      return "Bank";
    case "payment_institution":
      return "Payment institution";
    case "emi":
      return "Electronic money institution";
    case "msb":
      return "Money services business";
    case "casp":
      return "Crypto asset service provider";
    default:
      return institutionCategoryLabel(categoryId);
  }
}

/** Keyword hints that translate a clear client narrative into shared industry ids (never a silent Other). */
const NARRATIVE_INDUSTRY_HINTS: Array<[string, RegExp]> = [
  ["forex_cfd", /\b(forex|fx brokerage|cfd|contracts? for difference)\b/i],
  ["gambling_betting", /\b(gambling|betting|casino|igaming|sportsbook|wagering)\b/i],
  ["crypto_asset_services", /\b(crypto|digital asset|virtual asset|exchange wallet)\b/i],
  ["money_transfer_remittance", /\b(remittance|money transfer)\b/i],
  ["financial_services_fintech", /\b(fintech|payment service|payment institution|e-?money|financial services)\b/i],
  ["ecommerce_retail", /\b(e-?commerce|online retail|merchants?|retail)\b/i],
  ["software_it_telecom", /\b(software|saas|telecom|it services)\b/i],
  ["import_export_wholesale", /\b(import|export|wholesale|trading company)\b/i],
  ["real_estate", /\b(real estate|property)\b/i],
  ["shipping_logistics", /\b(shipping|logistics|freight)\b/i],
  ["fiduciary_corporate", /\b(fiduciary|corporate services|trust services)\b/i],
  ["adult_industry", /\b(adult|escort)\b/i],
  ["arms_defence", /\b(arms|weapons|defence|defense)\b/i],
];

export function inferIndustryIds(text: string): string[] {
  return NARRATIVE_INDUSTRY_HINTS.filter(([, re]) => re.test(text)).map(([id]) => id);
}

/** Underlying-client industries: selected shared ids first, then ids inferred from the narrative (flagged). */
export function underlyingIndustryIds(values: QuestionnaireValues): { ids: string[]; inferred: string[]; ambiguous: boolean } {
  const selectedRaw = Array.isArray(values["co-underlying-industries"]) ? (values["co-underlying-industries"] as string[]) : [];
  const ids = [...new Set(selectedRaw.map((x) => resolveIndustryId(x) ?? "").filter(Boolean))];
  const narrative = v(values, "fi-client-profile");
  const inferred = inferIndustryIds(narrative).filter((id) => !ids.includes(id));
  // A narrative with no structured industry (selected or recognised) needs targeted clarification, not a guess.
  const ambiguous = Boolean(narrative) && !ids.length && !inferred.length;
  return { ids, inferred, ambiguous };
}

const HIGH_RISK_UNDERLYING = ["forex_cfd", "gambling_betting"];

/** Forex / Gambling underlying clients keep their industry and licence conditions (CR03.5). */
export function highRiskUnderlying(values: QuestionnaireValues): string[] {
  const { ids, inferred } = underlyingIndustryIds(values);
  return [...ids, ...inferred].filter((id) => HIGH_RISK_UNDERLYING.includes(id));
}

export function bandToNumbers(
  kind: "amount" | "count",
  raw: string
): { min: number | null; max: number | null } {
  const limits = kind === "amount" ? CO_AMOUNT_LIMITS : CO_COUNT_LIMITS;
  const hit = limits[kind === "count" ? normaliseCountBand(raw) : raw];
  return hit ? { min: hit.min, max: hit.max } : { min: null, max: null };
}

/** One direction of one schedule: Unknown, No activity and Expected activity are three distinct states. */
export function directionSchedule(
  values: QuestionnaireValues,
  pickers: CountryPickers,
  scope: CoFlowScope,
  currency: string,
  dir: "in" | "out"
) {
  const state = flowState(values, scope, currency, dir) || "unknown";
  const expected = state === "expected";
  const amount = bandToNumbers("amount", v(values, flowKey(scope, currency, dir, "amount")));
  const count = bandToNumbers("count", v(values, flowKey(scope, currency, dir, "count")));
  return {
    state: state as "expected" | "none" | "unknown",
    currency,
    amountMin: expected ? amount.min : null,
    amountMax: expected ? amount.max : null,
    countMin: expected ? count.min : null,
    countMax: expected ? count.max : null,
    countries: expected ? (pickers[flowCountriesKey(scope, currency, dir)] ?? []) : [],
    purpose: expected ? v(values, flowKey(scope, currency, dir, "purpose")) || null : null,
  };
}

export function accountSchedules(
  values: QuestionnaireValues,
  pickers: CountryPickers,
  scope: CoFlowScope,
  currencies: readonly string[]
) {
  return currencies.map((currency) => ({
    scope,
    currency,
    incoming: directionSchedule(values, pickers, scope, currency, "in"),
    outgoing: directionSchedule(values, pickers, scope, currency, "out"),
  }));
}

/** People for the manual SOPHIMA review: applicant owners and control parties only (no director questions added). */
export function correspondentReviewParties(values: QuestionnaireValues, pickers: CountryPickers): Rec[] {
  void pickers;
  const out: Rec[] = [];
  const at = new Date().toISOString();
  const model = activeCorrespondentBranch(values).ownershipModel;
  if (model === "listed") return out;
  for (const o of parseJsonList<CoUbo>(values["co-ubos"])) {
    if (!(o.fullName ?? "").trim()) continue;
    out.push({
      id: `ubo-${o.id}`,
      kind: "individual",
      name: o.fullName ?? "",
      roles: [model === "non_share" ? "control_person" : "beneficial_owner"],
      country: o.residence,
      nationalities: o.nationalities ?? [],
      dateOfBirth: o.dob || null,
      relationship:
        model === "non_share"
          ? o.role || "control person"
          : `${o.mode || "beneficial"} owner (${o.ownership || "?"}%)`,
      intermediary: o.mode === "Indirectly" ? o.intermediary || null : null,
      source: "declared",
      recordedAt: at,
    });
  }
  if (percentageBranch(values) && v(values, "corporate") === "Yes") {
    for (const c of parseJsonList<CoCorporateShareholder>(values["co-corporate-shareholders"])) {
      out.push({
        id: `shareholder-${c.id}`,
        kind: "entity",
        name: c.name ?? "",
        roles: ["entity_shareholder"],
        country: c.jurisdiction,
        relationship: `entity shareholder (${c.shareholding || "?"}%)`,
        source: "declared",
        recordedAt: at,
      });
    }
  }
  return out;
}

/** Group preference with its priority. "Must-have" maps to the engine's essential, "Good to have" to preferred. */
function groupPreference(values: QuestionnaireValues, key: string): { label: string | null; level: "essential" | "preferred" | null } {
  const raw = v(values, key);
  if (raw === "Must-have") return { label: raw, level: "essential" };
  if (raw === "Good to have") return { label: raw, level: "preferred" };
  if (/essential|required/i.test(raw)) return { label: "Must-have", level: "essential" };
  if (/preferred/i.test(raw)) return { label: "Good to have", level: "preferred" };
  return { label: raw && raw !== "No" ? raw : null, level: null };
}

export function applyCorrespondent(base: Rec, values: QuestionnaireValues, pickers: CountryPickers): void {
  const branch = activeCorrespondentBranch(values, pickers);
  const catLabel = institutionCategoryLabel(branch.category) || branch.category;
  const currencies = branch.selectedCurrencies;
  const clientFunds = clientFundsActive(values);
  const status = v(values, "fi-status");
  const authCountry = authorisationJurisdiction(values);

  const applicant = base.applicant as Rec;
  applicant.website = b(values, "co-website-unavailable") ? null : v(values, "fi-website") || null;
  applicant.websiteUnavailable = b(values, "co-website-unavailable") ? { reason: v(values, "co-website-reason") || null } : null;
  applicant.authorisationJurisdiction = authCountry || null;

  const parties = correspondentReviewParties(values, pickers);
  const ubos = parseJsonList<CoUbo>(values["co-ubos"]).filter((u) => (u.fullName ?? "").trim());
  const model = branch.ownershipModel;
  applicant.shareholders =
    model === "listed" || !branch.corporateYes
      ? []
      : parseJsonList<CoCorporateShareholder>(values["co-corporate-shareholders"]).map((c) => ({
          name: c.name || null,
          jurisdiction: c.jurisdiction || null,
          shareholdingPct: Number(c.shareholding) || null,
        }));
  applicant.persons =
    model === "listed"
      ? []
      : ubos.map((u, i) => ({
          id: `ubo-${i + 1}`,
          roles: [model === "non_share" ? "control_person" : "beneficial_owner"],
          fullName: u.fullName,
          dateOfBirth: u.dob || null,
          ownershipPct: model === "non_share" ? null : Number(u.ownership) || null,
          holding: model === "non_share" ? null : u.mode || null,
          intermediary: u.mode === "Indirectly" ? u.intermediary || null : null,
          role: model === "non_share" ? u.role || null : null,
          nationalities: u.nationalities ?? [],
          residence: u.residence || null,
        }));
  applicant.ownershipModel = model;
  applicant.listing =
    model === "listed"
      ? { exchange: v(values, "co-listing-exchange"), ticker: v(values, "co-listing-ticker"), url: v(values, "co-listing-url") || null }
      : null;
  const same = groupPreference(values, "group-same-institution");
  const uboPersonal = groupPreference(values, "group-ubo-personal");
  applicant.group = {
    member: branch.groupYes,
    name: branch.groupYes ? v(values, "group-name") || null : null,
    sameInstitution: branch.groupYes ? (same.level === "essential" ? "essential" : same.label) : null,
    sameInstitutionLevel: branch.groupYes ? same.level : null,
    uboPersonalAccount: branch.groupYes ? (uboPersonal.level === "essential" ? "essential" : uboPersonal.label) : null,
    uboPersonalAccountLevel: branch.groupYes ? uboPersonal.level : null,
  };

  // Contact + authority: the accepted representative stays the main contact (CR00A.5).
  const ctx = base.context as Rec;
  ctx.contact = {
    name: v(values, "contact-name"),
    email: v(values, "contact-email"),
    capacity: coCapacityLabel(values),
    authority: v(values, "co-authority-status") === "accepted" || b(values, "representative-authority"),
  };

  const underlying = underlyingIndustryIds(values);
  const clientTypes = CO_CLIENT_TYPES.filter((t) => b(values, coClientTypeKey(t.id)));
  const serviceReq = branch.selectedServices.map((s) => {
    const svcId = s.id;
    // Safeguarding is only meaningful with client funds; it never silently ticks that account.
    return req(`correspondent.capability.${svcId}`, svcId, "essential");
  });

  const rails = CO_PAYMENT_ROUTES.filter((r) => b(values, coRailKey(r.id)) && currencies.includes(r.currency)).map((r) => ({
    id: r.id,
    currency: r.currency,
    label: r.label,
    level: railLevel(values, r.currency),
    /** Applies to every selected account type. */
    accounts: clientFunds ? ["operating", "client_funds"] : ["operating"],
  }));

  const operating = accountSchedules(values, pickers, "operating", currencies);
  const client = clientFunds ? accountSchedules(values, pickers, "client", currencies) : [];

  // Legacy-engine compatible flow for the primary currency (optimistic lower bound; crossing is handled in coverage).
  const primary = currencies[0];
  const legacyFlow = (rows: ReturnType<typeof accountSchedules>) => {
    const row = rows.find((r) => r.currency === primary);
    if (!row) return null;
    return {
      countriesIn: row.incoming.countries,
      countriesOut: row.outgoing.countries,
      incoming: { amount: row.incoming.amountMin, count: row.incoming.countMin },
      outgoing: { amount: row.outgoing.amountMin, count: row.outgoing.countMin },
    };
  };

  const currencyReqs = currencies.map((code) =>
    req(`correspondent.currency.${code}`, code, currencyLevel(values, code) === "required" ? "essential" : "preferred")
  );

  const tools = branch.tools;
  const operatorState = branch.directAccess;

  const correspondent: Rec = {
    crVersion: "2026-11-19.CR",
    institutionCategory: branch.category || null,
    institutionCategoryLabel: catLabel || null,
    /** Shared institution id; `type` is the label the matching engine knows (unmapped types stay unresolved). */
    institutionTypeId: branch.category || null,
    type: legacyEngineType(branch.category) || null,
    capabilities: serviceReq,
    otherCapability: b(values, coSvcKey("other")) ? v(values, "co-svc-other-text") : null,
    currencies: currencyReqs,
    multicurrency: branch.multicurrency
      ? { requested: true, level: v(values, CO_MULTICURRENCY_LEVEL_KEY) === "required" ? "essential" : "preferred", currencies }
      : { requested: false },
    reportCurrency: primary ?? null,
    rails,
    operatingAccount: true,
    clientFundsAccount: clientFunds,
    // Structures exist only with client funds; a virtual IBAN for clients is not a dedicated company IBAN.
    accountStructures: branch.structures,
    // Authorisation is matched separately from incorporation. Pending / registered / website claims are not an active licence.
    status,
    statusActive: isActiveAuthorisationStatus(status),
    authority: v(values, "fi-regulatory"),
    permission: v(values, "fi-reference") || null,
    authorisationJurisdiction: authCountry || null,
    registerLink: v(values, "fi-register-link") || null,
    permittedActivities: v(values, "fi-permitted") || null,
    operatingModel: v(values, "fi-activities") || null,
    underlyingTypes: clientTypes.map((t) => t.label),
    underlyingTypeIds: clientTypes.map((t) => t.id),
    underlyingDescription: v(values, "fi-client-profile"),
    underlyingIndustryIds: underlying.ids,
    underlyingIndustryIdsInferred: underlying.inferred,
    underlyingIndustryAmbiguous: underlying.ambiguous,
    underlyingSectors: [...underlying.ids, ...underlying.inferred].map(industryLabel),
    underlyingRegions: branch.regions,
    underlyingRegionLabels: branch.regions.map(regionDisplayLabel),
    // A region never implies every country; exact exposure is clarified through review, not a mandatory field.
    underlyingCountries: [],
    broadRegions: branch.regions,
    downstream: v(values, "fi-downstream") || null,
    nestedProcessing: v(values, "fi-downstream") || null,
    nestedProcessingDetails: branch.nestedYes ? v(values, "fi-downstream-text") || null : null,
    // Three independent answers: underlying-client activity, nested processing and who operates the account.
    operatorChoice: v(values, CO_OPERATOR_KEY) || null,
    directClientAccess: operatorState === "yes" ? "Yes" : operatorState === "no" ? "No" : operatorState === "undetermined" ? "Not yet determined" : null,
    directClientAccessDetails: operatorState === "yes" ? v(values, "co-operator-text") || null : null,
    highRiskUnderlying: highRiskUnderlying(values),
    highRiskNotes:
      highRiskUnderlying(values).length && (branch.selectedServices.some((s) => s.id === "baas") || branch.structures.includes("virtual_ibans"))
        ? v(values, "co-highrisk-notes") || null
        : null,
    operationalSchedules: operating,
    clientFundsSchedules: client,
    operational: legacyFlow(operating),
    clientFunds: clientFunds ? legacyFlow(client) : null,
    // MLRO: an explicit shortcut country, or the separately chosen country. Never silently assumed.
    mlro: v(values, "fi-mlro"),
    mlroCountry: b(values, CO_MLRO_SHORTCUT_KEY) ? v(values, "incorporation") : v(values, "fi-mlro-country"),
    mlroCountryFromIncorporation: b(values, CO_MLRO_SHORTCUT_KEY),
    aml: v(values, "fi-aml"),
    // The questionnaire/DDQ availability + year questions are removed; the independent review stays a distinct field.
    ddq: null,
    audit: v(values, "fi-audit"),
    auditYear: branch.auditYes ? v(values, "fi-audit-year") : null,
    relationshipReason: v(values, "fi-reason"),
    existingProviders: activeExistingProviders(values).map((p) => ({ name: p.name || null, country: p.country || null, status: p.status || null })),
    msbCanada: branch.isMsbCanada
      ? {
          office: v(values, "msb-office"),
          director: v(values, "msb-director"),
          bankOfCanada: v(values, "msb-boc"),
          reference: v(values, "msb-boc-reference") || null,
          registrationCountry: "Canada",
        }
      : null,
    casp: branch.isCrypto
      ? {
          category: branch.category,
          services: CO_CRYPTO_SERVICES.filter((c) => b(values, coCryptoServiceKey(c.id))).map((c) => c.id),
          assets: v(values, "casp-assets"),
          wallets: v(values, "casp-wallets"),
          selfHosted: v(values, "casp-wallets"),
          travelRule: v(values, "casp-travel"),
          chainScreening: v(values, "casp-chain"),
          euActivity: v(values, "casp-eu") === "Yes",
          // MiCA only for a stated EU crypto activity.
          mica: branch.micaApplies ? v(values, "casp-mica") : null,
          micaAuthority: branch.micaApplies ? v(values, "casp-authority") || null : null,
          micaReference: branch.micaApplies ? v(values, "casp-reference") || null : null,
        }
      : null,
    // CR10 tools: only an explicit Yes activates the list.
    tools: {
      requested: tools.length > 0,
      capabilities: tools.map((id) => ({ id, label: CO_TOOLS.find((t) => t.id === id)?.label ?? id })),
      applicantStatus: status,
      awaitingAuthorisation: !isActiveAuthorisationStatus(status),
    },
    ownershipClarification: v(values, "ownership-clarification") || null,
  };
  (base.requirements as Rec).correspondent = correspondent;

  // CR07: no applicant onboarding preferences. Provider remote-onboarding/languages are display-only.
  correspondent.onboardingMethods = [];
  correspondent.relationshipLanguage = null;
  correspondent.relationshipLanguageLevel = null;

  base.searchScope = {
    types: pickers[PB_SCOPE_TYPES_PICKER] ?? [],
    countries: pickers[PB_SCOPE_COUNTRIES_PICKER] ?? [],
  };
  base.exclusions = pickers[PB_EXCLUSIONS_PICKER] ?? [];
  base.quickCheck = {
    runAt: v(values, CO_QC_KEYS.runAt) || null,
    savedAt: v(values, CO_QC_KEYS.savedAt) || null,
  };
  base.lookup = {
    status: v(values, CO_QC_KEYS.lookupStatus) || "not_run",
    source: v(values, CO_QC_KEYS.lookupSource) || null,
    at: v(values, CO_QC_KEYS.lookupAt) || null,
    verified: false,
  };
  // Related parties prepared for manual SOPHIMA review (no automated screening); the caller appends them.
  base.reviewParties = parties;
}
