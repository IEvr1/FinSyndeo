/**
 * CR08 / CR10 / CR11 — deterministic Correspondent / Payment Account (and operational tools) matching.
 *
 * Pure functions over (a) the applicant's ACTIVE typed record (`requirements.correspondent`, see
 * correspondent-typed.ts) and (b) a provider's approved, active offering with verified permission and an effective
 * agreement. The rules (CR11):
 *  - applicant authorisation/country are matched separately from underlying-client type, geography and activity;
 *  - pending status is never an active licence;
 *  - operating and client-funds accounts are checked separately; currencies, rails (per direction) and limits are
 *    compared per account / currency / direction / unit / period;
 *  - a monthly band that CROSSES an essential limit, a region that covers unsupported or unknown countries, an
 *    unresolved direct-access answer or an unconfirmed provider fact needs targeted clarification, never silent success;
 *  - pooled omnibus, dedicated virtual IBANs and safeguarding are independent capabilities; a dedicated company IBAN is
 *    not a virtual IBAN for underlying clients; direct client access is separate from API connectivity and virtual IBANs;
 *  - non-EU Forex does not inherit EU eligibility;
 *  - Must-have missing excludes, unresolved material conditions need confirmation, Good to have only ranks;
 *  - tools are a separate group: a tool provider is matched on its own capabilities, never rejected for a failed account
 *    requirement, and never implies it covers the full account request.
 * No provider identity is produced here.
 */

import { CO_PROVIDER_TYPE_MAP, providerAcceptsInstitutionType } from "@/lib/questionnaire/correspondent-config";

export type CoAccount = "operating" | "client_funds";
export type CoVerdict = "yes" | "no" | "clarify";

type Bound = { amount?: number | null; count?: number | null };
type DirectionLimits = { incoming?: Bound; outgoing?: Bound };

export type CorrespondentOffering = {
  active: boolean;
  approved: boolean;
  /** Verified permission to offer the product. */
  verifiedPermission: boolean;
  /** Effective agreement with SOPHIMA. */
  agreementEffective: boolean;
  institutionTypes?: string[];
  /** Applicant regulatory statuses the provider accepts. Pending authorisation only if listed. */
  acceptedStatuses?: string[];
  accounts?: CoAccount[];
  /** Per currency: which accounts it is available on, rails (with accounts and directions) and monthly limits. */
  currencies?: Record<
    string,
    {
      accounts: CoAccount[];
      rails?: Record<string, { accounts?: CoAccount[]; incoming?: boolean; outgoing?: boolean }>;
      monthlyLimits?: Partial<Record<CoAccount, DirectionLimits>>;
      /** Largest single payment accepted in this currency. */
      maxSingle?: number;
    }
  >;
  limitsComplete?: boolean;
  multicurrency?: boolean;
  structures?: { pooledOmnibus?: boolean; virtualIbans?: boolean; safeguarding?: boolean };
  services?: Record<string, boolean>;
  underlyingClientTypes?: string[];
  underlyingRegions?: { supported?: string[]; unsupported?: string[]; countryLevelRules?: boolean };
  prohibitedUnderlyingIndustries?: string[];
  nestedProcessing?: "accepted" | "case_by_case" | "not_accepted";
  directClientAccess?: "accepted" | "case_by_case" | "not_accepted";
  /** Forex / gambling underlying clients: accepted products and the licence scope they are accepted under. */
  highRiskPolicy?: Record<string, { acceptsViban?: boolean; acceptsBaas?: boolean; licenceScope?: "eu" | "any" }>;
  mlroCountries?: string[];
  tools?: ToolsOffering;
};

export type ToolsOffering = {
  active: boolean;
  approved: boolean;
  verifiedPermission: boolean;
  agreementEffective: boolean;
  capabilities: string[];
  /** Location / market coverage (country names). Empty = unconfirmed. */
  locations?: string[];
  institutionTypes?: string[];
  acceptsPendingApplicants?: boolean;
  /** An approved BaaS delivery entity and its permission scope stay distinct from the account offering. */
  baasDeliveryEntity?: { name: string; permissionScope: string } | null;
  offersAccounts?: boolean;
};

type Schedule = {
  scope: "operating" | "client";
  currency: string;
  incoming: ScheduleDir;
  outgoing: ScheduleDir;
};
type ScheduleDir = {
  state: "expected" | "none" | "unknown";
  amountMin: number | null;
  amountMax: number | null;
  countMin: number | null;
  countMax: number | null;
  countries: string[];
};

export type ApplicantCorrespondent = {
  categoryId: string;
  status: string;
  statusActive: boolean;
  incorporation: string;
  authorisationJurisdiction: string;
  clientFunds: boolean;
  structures: string[];
  services: string[];
  currencies: Array<{ code: string; essential: boolean }>;
  multicurrency: { requested: boolean; essential: boolean };
  rails: Array<{ id: string; currency: string; essential: boolean }>;
  schedules: Schedule[];
  underlyingTypes: string[];
  underlyingRegions: string[];
  underlyingIndustryIds: string[];
  industryAmbiguous: boolean;
  highRisk: string[];
  nested: "Yes" | "No" | "Not yet determined" | "";
  directAccess: "Yes" | "No" | "Not yet determined" | "";
  mlroCountry: string;
  /** Typical largest single payment the applicant stated (not collected by default: unknown). */
  typicalMaxSingle: number | null;
  tools: string[];
};

type Typed = { requirements?: { correspondent?: Record<string, unknown> } } & Record<string, unknown>;

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const s = (v: unknown) => String(v ?? "").trim();

export function isCorrespondentSnapshot(snapshot: Record<string, unknown>): boolean {
  return snapshot?.route === "institution" && typeof (snapshot as Typed).requirements?.correspondent?.crVersion === "string";
}

export function applicantCorrespondentFromTyped(typed: Record<string, unknown>): ApplicantCorrespondent | null {
  const r = (typed as Typed).requirements?.correspondent;
  if (!r) return null;
  const applicant = (typed.applicant ?? {}) as Record<string, unknown>;
  const rails = arr<{ id: string; currency: string; level: string }>(r.rails);
  const currencies = arr<{ value: string; level: string }>(r.currencies);
  const multi = (r.multicurrency ?? {}) as { requested?: boolean; level?: string };
  const capabilities = arr<{ value: string }>(r.capabilities).map((c) => c.value);
  const tools = (r.tools ?? {}) as { capabilities?: Array<{ id: string }> };
  return {
    categoryId: s(r.institutionTypeId),
    status: s(r.status),
    statusActive: r.statusActive === true,
    incorporation: s(applicant.jurisdiction),
    authorisationJurisdiction: s(r.authorisationJurisdiction) || s(applicant.jurisdiction),
    clientFunds: r.clientFundsAccount === true,
    structures: arr<string>(r.accountStructures),
    services: capabilities,
    currencies: currencies.map((c) => ({ code: c.value, essential: c.level === "essential" })),
    multicurrency: { requested: multi.requested === true, essential: multi.level === "essential" },
    rails: rails.map((x) => ({ id: x.id, currency: x.currency, essential: x.level === "essential" })),
    schedules: [...arr<Schedule>(r.operationalSchedules), ...arr<Schedule>(r.clientFundsSchedules)],
    underlyingTypes: arr<string>(r.underlyingTypeIds),
    underlyingRegions: arr<string>(r.underlyingRegions),
    underlyingIndustryIds: [...arr<string>(r.underlyingIndustryIds), ...arr<string>(r.underlyingIndustryIdsInferred)],
    industryAmbiguous: r.underlyingIndustryAmbiguous === true,
    highRisk: arr<string>(r.highRiskUnderlying),
    nested: s(r.nestedProcessing) as ApplicantCorrespondent["nested"],
    directAccess: s(r.directClientAccess) as ApplicantCorrespondent["directAccess"],
    mlroCountry: s(r.mlroCountry),
    typicalMaxSingle: typeof r.typicalMaxSingle === "number" ? (r.typicalMaxSingle as number) : null,
    tools: arr<{ id: string }>(tools.capabilities).map((t) => t.id),
  };
}

/* ─── helpers ──────────────────────────────────────────────────────────────── */

/**
 * Compare a monthly band to a provider limit. "yes" = wholly inside, "no" = wholly above, "clarify" = the band
 * CROSSES the limit (or the limit is unknown): a crossing band is never silently accepted or rejected.
 */
export function bandVsLimit(
  band: { min: number | null; max: number | null },
  limit: number | null | undefined,
  limitsComplete = false
): CoVerdict {
  if (limit === undefined || limit === null) return limitsComplete ? "yes" : "clarify";
  if (band.min === null && band.max === null) return "clarify";
  const max = band.max; // null = open ended
  if (max !== null && max <= limit) return "yes";
  if (band.min !== null && band.min > limit) return "no";
  return "clarify";
}

export type CoEvaluation = { key: string; verdict: CoVerdict; essential: boolean; reason: string };
export type CoResult = {
  status: "eligible" | "conditional" | "unsupported";
  evaluations: CoEvaluation[];
  /** Targeted clarification prompts (no provider identity). */
  clarifications: string[];
  /** Good to have items that are not met (rank only). */
  preferenceMisses: string[];
  reason: string;
};

function finish(evals: CoEvaluation[]): CoResult {
  const essential = evals.filter((e) => e.essential);
  const failed = essential.filter((e) => e.verdict === "no");
  const unresolved = essential.filter((e) => e.verdict === "clarify");
  const status: CoResult["status"] = failed.length ? "unsupported" : unresolved.length ? "conditional" : "eligible";
  return {
    status,
    evaluations: evals,
    clarifications: unresolved.map((e) => e.reason),
    preferenceMisses: evals.filter((e) => !e.essential && e.verdict === "no").map((e) => e.reason),
    reason: failed[0]?.reason ?? unresolved[0]?.reason ?? "Meets the stated requirements.",
  };
}

const EU_COUNTRIES = [
  "Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany",
  "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland",
  "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden",
];

export function isEuJurisdiction(country: string): boolean | null {
  const c = country.trim();
  if (!c) return null;
  return EU_COUNTRIES.some((x) => x.toLowerCase() === c.toLowerCase());
}

const ACCOUNT_OF_SCOPE: Record<"operating" | "client", CoAccount> = { operating: "operating", client: "client_funds" };

/* ─── account provider evaluation (CR11) ───────────────────────────────────── */

export function matchCorrespondentOffering(a: ApplicantCorrespondent, o: CorrespondentOffering): CoResult {
  const ev: CoEvaluation[] = [];
  const add = (key: string, verdict: CoVerdict, reason: string, essential = true) => ev.push({ key, verdict, essential, reason });

  // Only an active approved offering with verified permission and an effective agreement is matched at all.
  if (!o.active || !o.approved) add("offering.active", "no", "The offering is not active and approved.");
  if (!o.verifiedPermission) add("offering.permission", "no", "Provider permission is not verified.");
  if (!o.agreementEffective) add("offering.agreement", "no", "There is no effective agreement.");

  // Applicant authorisation (separate from the underlying-client facts).
  const typeOk = providerAcceptsInstitutionType(o.institutionTypes, a.categoryId);
  add(
    "institution.type",
    typeOk === undefined ? "clarify" : typeOk ? "yes" : "no",
    typeOk === undefined
      ? "Provider acceptance of this institution type is not confirmed."
      : typeOk
        ? "Institution type accepted through an explicit mapping."
        : "This institution type is not accepted."
  );
  if (o.acceptedStatuses === undefined) {
    add("institution.status", "clarify", "Provider acceptance of the applicant's regulatory status is not confirmed.");
  } else {
    // "Pending authorisation" is only acceptable when the provider explicitly lists it; it is never an active licence.
    add(
      "institution.status",
      o.acceptedStatuses.includes(a.status) ? "yes" : "no",
      o.acceptedStatuses.includes(a.status)
        ? "Regulatory status accepted."
        : a.statusActive
          ? "Regulatory status is not accepted."
          : "A pending or unverified authorisation is not an active licence for this offering."
    );
  }

  // Accounts, separately.
  const requested: CoAccount[] = a.clientFunds ? ["operating", "client_funds"] : ["operating"];
  for (const acct of requested) {
    const offered = o.accounts?.includes(acct);
    add(
      `account.${acct}`,
      o.accounts === undefined ? "clarify" : offered ? "yes" : "no",
      o.accounts === undefined
        ? `Support for the ${acct === "operating" ? "operating" : "client-funds"} account is not confirmed.`
        : offered
          ? `${acct === "operating" ? "Operating" : "Client-funds"} account offered.`
          : `Does not offer the ${acct === "operating" ? "operating" : "client-funds"} account on this offering.`
    );
  }

  // Currencies per account (an essential currency must exist on EVERY requested account).
  for (const c of a.currencies) {
    for (const acct of requested) {
      const entry = o.currencies?.[c.code];
      const supported = entry ? entry.accounts.includes(acct) : o.currencies ? false : undefined;
      add(
        `currency.${c.code}.${acct}`,
        supported === undefined ? "clarify" : supported ? "yes" : "no",
        supported === undefined
          ? `${c.code} support is not confirmed.`
          : supported
            ? `${c.code} supported on the ${acct === "operating" ? "operating" : "client-funds"} account.`
            : `${c.code} is not supported on the ${acct === "operating" ? "operating" : "client-funds"} account.`,
        c.essential
      );
    }
  }
  if (a.multicurrency.requested) {
    add(
      "multicurrency",
      o.multicurrency === undefined ? "clarify" : o.multicurrency ? "yes" : "no",
      o.multicurrency === undefined
        ? "Multicurrency (holding several balances) is not confirmed."
        : o.multicurrency
          ? "Multicurrency supported."
          : "Does not support a Multicurrency account.",
      a.multicurrency.essential
    );
  }

  // Rails: the selection applies to every selected account type and, for expected flows, to each direction.
  for (const r of a.rails) {
    for (const acct of requested) {
      const rail = o.currencies?.[r.currency]?.rails?.[r.id];
      const accountOk = rail ? (rail.accounts ?? o.currencies?.[r.currency]?.accounts ?? []).includes(acct) : undefined;
      add(
        `rail.${r.id}.${acct}`,
        rail === undefined ? (o.currencies ? "no" : "clarify") : accountOk ? "yes" : "no",
        rail === undefined
          ? o.currencies
            ? `${r.id} is not offered for ${r.currency}.`
            : `${r.id} support is not confirmed.`
          : accountOk
            ? `${r.id} supported on the ${acct === "operating" ? "operating" : "client-funds"} account.`
            : `${r.id} is not supported on the ${acct === "operating" ? "operating" : "client-funds"} account.`,
        r.essential
      );
      if (rail) {
        for (const sch of a.schedules.filter((x) => x.currency === r.currency && ACCOUNT_OF_SCOPE[x.scope] === acct)) {
          if (sch.incoming.state === "expected" && rail.incoming === false) {
            add(`rail.${r.id}.${acct}.in`, "no", `${r.id} does not support incoming payments.`, r.essential);
          }
          if (sch.outgoing.state === "expected" && rail.outgoing === false) {
            add(`rail.${r.id}.${acct}.out`, "no", `${r.id} does not support outgoing payments.`, r.essential);
          }
        }
      }
    }
  }

  // Monthly forecast vs matching monthly provider limits only (account, currency, direction, unit, period).
  for (const sch of a.schedules) {
    const acct = ACCOUNT_OF_SCOPE[sch.scope];
    for (const dir of ["incoming", "outgoing"] as const) {
      const d = sch[dir];
      if (d.state === "none") continue; // inactive: cannot affect matching
      if (d.state === "unknown") continue; // unknown stays unknown, never a failure
      const lim = o.currencies?.[sch.currency]?.monthlyLimits?.[acct]?.[dir];
      const label = `${sch.currency} ${dir} ${acct === "operating" ? "operating" : "client-funds"}`;
      const amount = bandVsLimit({ min: d.amountMin, max: d.amountMax }, lim?.amount, o.limitsComplete);
      const count = bandVsLimit({ min: d.countMin, max: d.countMax }, lim?.count, o.limitsComplete);
      add(
        `limit.amount.${sch.currency}.${acct}.${dir}`,
        amount,
        amount === "no"
          ? `The expected ${label} amount is above the provider's monthly limit.`
          : amount === "clarify"
            ? `The expected ${label} amount band may cross the provider's monthly limit: please confirm a narrower range.`
            : `${label} amount within limits.`
      );
      add(
        `limit.count.${sch.currency}.${acct}.${dir}`,
        count,
        count === "no"
          ? `The expected ${label} transaction count is above the provider's monthly limit.`
          : count === "clarify"
            ? `The expected ${label} transaction count band may cross the provider's monthly limit: please confirm a narrower range.`
            : `${label} count within limits.`
      );
    }
  }
  // An essential single-transfer limit needs a typical maximum single amount.
  for (const c of a.currencies) {
    const max = o.currencies?.[c.code]?.maxSingle;
    if (max === undefined) continue;
    if (a.typicalMaxSingle === null) {
      add(`limit.single.${c.code}`, "clarify", `A typical maximum single ${c.code} payment is needed to check the provider's single-transfer limit.`);
    } else {
      add(
        `limit.single.${c.code}`,
        a.typicalMaxSingle <= max ? "yes" : "no",
        a.typicalMaxSingle <= max ? "Single payments within limit." : `A typical single ${c.code} payment exceeds the provider's single-transfer limit.`
      );
    }
  }

  // Underlying clients: type, geography and activity, each separately.
  if (a.underlyingTypes.length) {
    if (!o.underlyingClientTypes) add("underlying.type", "clarify", "Provider acceptance of the underlying client types is not confirmed.");
    else {
      const missing = a.underlyingTypes.filter((t) => !o.underlyingClientTypes!.includes(t));
      add("underlying.type", missing.length ? "no" : "yes", missing.length ? "An underlying client type is not accepted." : "Underlying client types accepted.");
    }
  }
  for (const industry of a.underlyingIndustryIds) {
    if (o.prohibitedUnderlyingIndustries?.includes(industry)) {
      add(`underlying.industry.${industry}`, "no", "A downstream activity is prohibited by this provider's policy.");
    }
  }
  if (a.industryAmbiguous) add("underlying.industry", "clarify", "The underlying client industries need to be structured: please confirm the main industries.");
  // A region never implies every country: it only passes where the provider explicitly supports the whole region.
  for (const region of a.underlyingRegions) {
    const rules = o.underlyingRegions;
    if (!rules) {
      add(`underlying.region.${region}`, "clarify", "Provider coverage of the underlying client regions is not confirmed.");
    } else if (rules.unsupported?.includes(region)) {
      add(`underlying.region.${region}`, "no", "An underlying client region is not supported.");
    } else if (rules.supported?.includes(region) && !rules.countryLevelRules) {
      add(`underlying.region.${region}`, "yes", "Region supported.");
    } else {
      add(`underlying.region.${region}`, "clarify", "The region may include countries the provider does not support: country-level detail is needed.");
    }
  }

  // Nested processing, direct access: independent facts.
  if (a.nested === "Yes" || a.nested === "Not yet determined") {
    const v = a.nested === "Not yet determined" ? "clarify" : policyVerdict(o.nestedProcessing);
    add("nested", v, v === "yes" ? "Nested processing accepted." : v === "no" ? "Nested institution processing is not accepted." : "Nested processing needs confirmation.");
  }
  if (a.directAccess === "Yes" || a.directAccess === "Not yet determined") {
    const v = a.directAccess === "Not yet determined" ? "clarify" : policyVerdict(o.directClientAccess);
    add("access", v, v === "yes" ? "Direct client access accepted." : v === "no" ? "Direct client access is not accepted." : "Direct client access needs clarification before a confirmed fit.");
  }

  // Services and structures are independent capabilities.
  for (const id of a.services) {
    if (id === "client_funds_safeguarding") continue; // its own capability, below
    const sup = o.services?.[id];
    add(`service.${id}`, sup === undefined ? "clarify" : sup ? "yes" : "no", sup === undefined ? `${id.replace(/_/g, " ")} support is not confirmed.` : sup ? "Service supported." : `${id.replace(/_/g, " ")} is not supported.`);
  }
  for (const st of a.structures) {
    const sup = st === "pooled_omnibus" ? o.structures?.pooledOmnibus : o.structures?.virtualIbans;
    add(`structure.${st}`, sup === undefined ? "clarify" : sup ? "yes" : "no", sup === undefined ? `${st.replace(/_/g, " ")} support is not confirmed.` : sup ? "Structure supported." : `${st.replace(/_/g, " ")} is not supported.`, false);
  }
  // Safeguarding is its own capability (pooled accounts and virtual IBANs do not establish it).
  if (a.services.includes("client_funds_safeguarding")) {
    const sup = o.structures?.safeguarding ?? o.services?.client_funds_safeguarding;
    add(
      "safeguarding",
      sup === undefined ? "clarify" : sup ? "yes" : "no",
      sup === undefined ? "Safeguarding of client funds is not confirmed." : sup ? "Safeguarding supported." : "Safeguarding of client funds is not supported."
    );
  }

  // Underlying-client virtual IBAN / BaaS for Forex or Gambling: provider industry, licence jurisdiction, product.
  const vibanRequested = a.structures.includes("virtual_ibans");
  const baasRequested = a.services.includes("baas");
  for (const industry of a.highRisk) {
    const policy = o.highRiskPolicy?.[industry];
    for (const [asked, key] of [[vibanRequested, "acceptsViban"], [baasRequested, "acceptsBaas"]] as const) {
      if (!asked) continue;
      const label = key === "acceptsViban" ? "virtual IBANs for underlying clients" : "BaaS";
      if (!policy || policy[key] === undefined) {
        add(`highrisk.${industry}.${key}`, "clarify", `Provider acceptance of ${label} for this underlying activity is not confirmed.`);
      } else if (!policy[key]) {
        add(`highrisk.${industry}.${key}`, "no", `${label} are not accepted for this underlying activity.`);
      } else if (policy.licenceScope === "eu") {
        // Non-EU Forex does not inherit EU eligibility.
        const eu = isEuJurisdiction(a.authorisationJurisdiction);
        add(
          `highrisk.${industry}.${key}.licence`,
          eu === null ? "clarify" : eu ? "yes" : "no",
          eu === null ? "The licence jurisdiction needs confirming." : eu ? "EU licence scope satisfied." : "Only EU-licensed activity is accepted for this product."
        );
      } else add(`highrisk.${industry}.${key}`, "yes", "Accepted for this underlying activity.");
    }
  }

  // MLRO location conditions, when the provider states them.
  if (o.mlroCountries?.length && a.mlroCountry) {
    add("compliance.mlro", o.mlroCountries.includes(a.mlroCountry) ? "yes" : "no", o.mlroCountries.includes(a.mlroCountry) ? "MLRO location accepted." : "The MLRO location is not accepted.");
  }

  return finish(ev);
}

function policyVerdict(v: "accepted" | "case_by_case" | "not_accepted" | undefined): CoVerdict {
  if (v === "accepted") return "yes";
  if (v === "not_accepted") return "no";
  return "clarify";
}

/* ─── tools (CR10) ─────────────────────────────────────────────────────────── */

export type ToolsResult = CoResult & { covered: string[]; notCovered: string[] };

/**
 * Tools are matched on their own offering: capabilities (subset coverage), location, institution types served and
 * whether applicants awaiting authorisation are accepted. A failed or unresolved ACCOUNT requirement never rejects a tool.
 */
export function matchToolsOffering(a: ApplicantCorrespondent, t: ToolsOffering): ToolsResult {
  const ev: CoEvaluation[] = [];
  const add = (key: string, verdict: CoVerdict, reason: string, essential = true) => ev.push({ key, verdict, essential, reason });
  if (!a.tools.length) {
    return { ...finish([{ key: "tools.requested", verdict: "no", essential: true, reason: "No tools were requested." }]), covered: [], notCovered: [] };
  }
  if (!t.active || !t.approved) add("tools.active", "no", "The tools offering is not active and approved.");
  if (!t.verifiedPermission) add("tools.permission", "no", "Provider permission is not verified.");
  if (!t.agreementEffective) add("tools.agreement", "no", "There is no effective agreement.");

  const covered = a.tools.filter((c) => t.capabilities.includes(c));
  const notCovered = a.tools.filter((c) => !t.capabilities.includes(c));
  add("tools.capability", covered.length ? "yes" : "no", covered.length ? "Covers part or all of the requested tools." : "None of the requested tools are offered.");

  if (t.institutionTypes === undefined) add("tools.institutionType", "clarify", "The institution types served are not confirmed.");
  else {
    const ok = providerAcceptsToolsType(t.institutionTypes, a.categoryId);
    add("tools.institutionType", ok ? "yes" : "no", ok ? "Serves this institution type." : "Does not serve this institution type.");
  }
  if (t.locations === undefined) add("tools.location", "clarify", "Location / market coverage is not confirmed.");
  else {
    const ok = !t.locations.length || t.locations.some((l) => l.toLowerCase() === a.incorporation.toLowerCase());
    add("tools.location", ok ? "yes" : "no", ok ? "Location covered." : "The applicant's market is not covered.");
  }
  if (!a.statusActive) {
    add(
      "tools.pending",
      t.acceptsPendingApplicants === undefined ? "clarify" : t.acceptsPendingApplicants ? "yes" : "no",
      t.acceptsPendingApplicants ? "Accepts applicants awaiting authorisation." : t.acceptsPendingApplicants === false ? "Does not accept applicants awaiting authorisation." : "Acceptance of applicants awaiting authorisation is not confirmed."
    );
  }
  return { ...finish(ev), covered, notCovered };
}

function providerAcceptsToolsType(accepted: string[], categoryId: string): boolean {
  if (!accepted.length) return true;
  // Either the shared id or one of the provider labels the explicit mapping lists.
  return accepted.includes(categoryId) || (CO_PROVIDER_TYPE_MAP[categoryId] ?? []).some((l) => accepted.includes(l));
}

/* ─── result groups (CR08.5-6) ─────────────────────────────────────────────── */

export type CoGroupedResults<T> = { accounts: T[]; tools: T[]; noAccountProviders: boolean; noToolProviders: boolean };

/** The two groups render independently: a tools-only result exists when no account provider is suitable. */
export function groupResults<T extends { group: "accounts" | "tools"; status: string }>(rows: T[]): CoGroupedResults<T> {
  const visible = (r: T) => r.status === "eligible" || r.status === "conditional";
  const accounts = rows.filter((r) => r.group === "accounts" && visible(r));
  const tools = rows.filter((r) => r.group === "tools" && visible(r));
  return { accounts, tools, noAccountProviders: accounts.length === 0, noToolProviders: tools.length === 0 };
}

/* ─── engine hook ──────────────────────────────────────────────────────────── */

type MatchLike = { status: string; essential?: boolean; conditional?: boolean; reason?: string; missing?: string[] };
type ProfileLike = { correspondentOffering?: CorrespondentOffering } & Record<string, unknown>;

/**
 * When a provider profile carries an approved `correspondentOffering`, its evaluation decides the status (the legacy
 * fixture engine has no such data and is left untouched). Without one the legacy result stands.
 */
export function applyCorrespondentDeclarations<T extends MatchLike>(match: T, snapshot: Record<string, unknown>, profile: ProfileLike | undefined): T {
  if (!isCorrespondentSnapshot(snapshot) || !profile?.correspondentOffering) return match;
  const applicant = applicantCorrespondentFromTyped(snapshot);
  if (!applicant) return match;
  const res = matchCorrespondentOffering(applicant, profile.correspondentOffering);
  return {
    ...match,
    status: res.status,
    essential: res.status === "eligible",
    conditional: res.status === "conditional",
    reason: res.reason,
    missing: res.clarifications,
  };
}
