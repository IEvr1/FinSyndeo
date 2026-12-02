/**
 * Typed-data builder for the Legal Entity → Business bank account journey (LE01–LE23, CB00–CB07A).
 * Called from buildTypedData() after the common envelope has been created; it replaces the
 * applicant / business / requirements.bank blocks with structure-aware data.
 *
 * Active-branch rules are shared with validation: inactive/obsolete branches (listed PLC UBO rows, client-funds
 * schedules after deselection, hidden facilities, inactive groups) never enter the typed record.
 */

import { criteria } from "@/lib/matching";
import { PB_EXCLUSIONS_PICKER, PB_SCOPE_COUNTRIES_PICKER, PB_SCOPE_TYPES_PICKER } from "./pb-helpers";
import {
  LE_ACCOUNTS,
  LE_BANK_REL_COUNT,
  LE_CF_STRUCTURES,
  LE_INCORPORATION_DATE_KEY,
  LE_PURPOSES,
  LE_QC_RUN_AT,
  LE_QC_SAVED_AT,
  LE_RAILS,
  LE_REMOTE_KEY,
  LE_REMOTE_METHODS,
  LE_SERVICES,
  LE_SUB_COUNT,
  LE_UNDERLYING_FACILITIES,
  LE_WEB_RETRIEVED_AT_KEY,
  LE_WEB_STATUS_KEY,
  LE_WEB_SUMMARY_KEY,
  LE_ACTIVITY_CONFIRMED_KEY,
  activityConfirmed,
  cbPurposes,
  controlMode,
  directionActive,
  euAgentApplicable,
  facilityActive,
  flowActive,
  flowPurposes,
  flowState,
  isDescriptionOnlyRole,
  isTrust,
  leAmountKey,
  leBankRelKey,
  leCfStructureKey,
  leClientDescKey,
  leCorpJurKey,
  leCorpPctKey,
  leCountKey,
  leCountriesId,
  leCountriesUnknownKey,
  leCounterpartyKey,
  leCurrLevelKey,
  leFlowPurposeKey,
  leFlowPurposeOtherKey,
  leNoteKey,
  leQcKey,
  leSubKey,
  licenceActive,
  lePersonCountKey,
  lePersonKey,
  lePersonNatId,
  lePurposeKey,
  leRailKey,
  leSvcKey,
  leSvcLevelKey,
  listedPlc,
  multicurrencyRequested,
  otherCurrencies,
  ownershipGroup,
  personPrefix,
  priorityOf,
  purposeQuestionApplies,
  rowCount,
  selectedAccounts,
  selectedCurrencies,
  selectedIndustries,
  selectedIndustryIds,
  structureByLabel,
  subsidiaryEntriesApply,
  uboPersonalRequestApplies,
  whoIsApplying,
  type LeDirection,
} from "./legal-entity-bank-config";
import type { CountryPickers, QuestionnaireValues } from "./types";

const C = criteria as {
  expandCountries: (list: string[]) => string[];
  capability: (family: string, label: string) => string | null;
};

function s(values: QuestionnaireValues, key: string): string {
  const raw = values[key];
  if (raw === undefined || raw === null || typeof raw === "boolean") return "";
  return Array.isArray(raw) ? raw.join(", ") : String(raw).trim();
}

function b(values: QuestionnaireValues, key: string): boolean {
  return values[key] === true;
}

function req(key: string, value: unknown, level: "essential" | "preferred") {
  return { value, level, key };
}

function expand(pickers: CountryPickers, id: string): string[] {
  return C.expandCountries(pickers[id] ?? []);
}

const COUNT_MAX: Record<string, number | null> = { "1-10": 10, "11-50": 50, "51-100": 100, "over-100": 101, none: 0, unknown: null };
const AMOUNT_MAX: Record<string, number | null> = {
  "0-50k": 50_000,
  "50k-200k": 200_000,
  "200k-500k": 500_000,
  "500k-1m": 1_000_000,
  "over-1m": 1_000_000,
  none: 0,
  unknown: null,
};

/** Upper bound of a band (lower bound for the open-ended top band). Unknown → null. */
function bandNumber(table: Record<string, number | null>, id: string): number | null {
  return id in table ? table[id] : null;
}

function directionTotals(
  values: QuestionnaireValues,
  dir: LeDirection,
  accounts: string[],
  currency: string
): { count: number | null; amount: number | null } {
  let count: number | null = 0;
  let amount: number | null = 0;
  for (const account of accounts) {
    const c = bandNumber(COUNT_MAX, s(values, leCountKey(dir, account, currency)));
    const a = bandNumber(AMOUNT_MAX, s(values, leAmountKey(dir, account, currency)));
    count = count === null || c === null ? null : count + c;
    amount = amount === null || a === null ? null : amount + a;
  }
  return { count, amount };
}

/** One account, one direction: per-currency schedules keep countries, purposes and counterparties separate. */
function schedule(
  values: QuestionnaireValues,
  pickers: CountryPickers,
  dir: LeDirection,
  account: string,
  currencies: string[]
) {
  const byCurrency = currencies.map((code) => {
    const state = flowState(values, dir, account, code);
    const active = flowActive(values, dir, account, code);
    const unknownCountries = b(values, leCountriesUnknownKey(dir, account, code));
    return {
      currency: code,
      state: state || null,
      active,
      countBand: s(values, leCountKey(dir, account, code)),
      amountBand: s(values, leAmountKey(dir, account, code)),
      countriesUnknown: active ? unknownCountries : false,
      countries: active && !unknownCountries ? expand(pickers, leCountriesId(dir, account, code)) : [],
      purposes:
        active && account !== "client_funds"
          ? flowPurposes(dir, account)
              .filter((p) => b(values, leFlowPurposeKey(dir, account, p.id, code)))
              .map((p) => p.id)
          : [],
      purposeOther:
        active && account !== "client_funds" && b(values, leFlowPurposeKey(dir, account, "other", code))
          ? s(values, leFlowPurposeOtherKey(dir, account, code))
          : "",
      clientMoneyDescription: active && account === "client_funds" ? s(values, leClientDescKey(dir, account, code)) : "",
      counterparties: active ? s(values, leCounterpartyKey(dir, account, code)) : "",
      explanation: active ? s(values, leNoteKey(dir, account, code)) : "",
    };
  });
  const active = byCurrency.some((c) => c.active);
  return {
    active,
    countriesUnknown: byCurrency.some((c) => c.active && c.countriesUnknown),
    countries: [...new Set(byCurrency.flatMap((c) => c.countries))].sort(),
    purposes: [...new Set(byCurrency.flatMap((c) => c.purposes))],
    purposeOther: byCurrency.map((c) => c.purposeOther).filter(Boolean).join("; "),
    byCurrency,
  };
}

/** Person rows for the active ownership branch (natural persons, entity holders and descriptive control parties). */
function ownershipBlock(values: QuestionnaireValues, pickers: CountryPickers) {
  const group = ownershipGroup(values);
  const prefix = personPrefix(group);
  const listed = listedPlc(values);
  const control = controlMode(values);
  const count = listed ? 0 : rowCount(values, lePersonCountKey(prefix));

  const persons: Array<Record<string, unknown>> = [];
  const controlParties: Array<Record<string, unknown>> = [];
  const entityHolders: Array<Record<string, unknown>> = [];
  let coverage = 0;

  const defaultRole = group === "company" ? "beneficial_owner" : group === "partnership" ? "partner" : "controller";

  for (let i = 0; i < count; i += 1) {
    const role = s(values, lePersonKey(prefix, "role", i));
    const pctRaw = Number(s(values, lePersonKey(prefix, "pct", i)));
    const pct = !control && Number.isFinite(pctRaw) && pctRaw > 0 ? pctRaw : null;
    const desc = s(values, lePersonKey(prefix, "desc", i));
    if (isDescriptionOnlyRole(role)) {
      controlParties.push({ id: `${prefix}-${i}`, role, description: desc });
      continue;
    }
    if (s(values, lePersonKey(prefix, "holder", i)) === "entity") {
      entityHolders.push({
        id: `${prefix}-${i}`,
        role: role || defaultRole,
        jurisdiction: s(values, lePersonKey(prefix, "ejur", i)),
        name: s(values, lePersonKey(prefix, "ename", i)) || null,
        underlyingPersonIds: [] as string[],
        clarification: desc,
        isUltimateNaturalPerson: false,
      });
      continue;
    }
    if (pct !== null && (group === "company" || group === "partnership")) coverage += pct;
    const link = s(values, lePersonKey(prefix, "link", i));
    persons.push({
      id: `${prefix}-${i}`,
      anonymous: false,
      fullName: s(values, lePersonKey(prefix, "name", i)),
      dateOfBirth: s(values, lePersonKey(prefix, "dob", i)) || null,
      nationalities: expand(pickers, lePersonNatId(prefix, i)),
      residence: s(values, lePersonKey(prefix, "res", i)),
      sharePercentage: pct,
      holding: pct !== null ? s(values, lePersonKey(prefix, "hold", i)) || null : null,
      intermediary:
        s(values, lePersonKey(prefix, "hold", i)) === "Indirectly" ? s(values, lePersonKey(prefix, "via", i)) || null : null,
      decisionMakingBasis: control ? s(values, lePersonKey(prefix, "basis", i)) || null : null,
      controlRoles: [role || defaultRole],
      linkedEntityRow: link || null,
    });
  }
  // Link underlying individuals to their entity holder (look-through).
  for (const holder of entityHolders) {
    const number = String(Number(String(holder.id).split("-").pop()) + 1);
    holder.underlyingPersonIds = persons
      .filter((p) => p.linkedEntityRow === number)
      .map((p) => p.id as string);
  }

  const shareholders: Array<Record<string, unknown>> = [];
  const entityOwnersApply = !listed && (group === "company" || group === "partnership");
  if (entityOwnersApply && s(values, "corporate") === "Yes") {
    const n = rowCount(values, "le-corp-count");
    for (let i = 0; i < n; i += 1) {
      const pctRaw = Number(s(values, leCorpPctKey(i)));
      shareholders.push({
        id: `corp-${i}`,
        anonymous: true,
        jurisdiction: s(values, leCorpJurKey(i)),
        sharePercentage: Number.isFinite(pctRaw) ? pctRaw : null,
      });
    }
  }

  return {
    group,
    persons,
    controlParties,
    entityHolders,
    shareholders,
    coverage: (group === "company" || group === "partnership") && !listed && !control ? Math.round(coverage * 100) / 100 : null,
    listed: listed
      ? {
          exchange: s(values, "plc-exchange"),
          ticker: s(values, "plc-ticker") || s(values, "plc-listing-ref") || null,
          url: s(values, "plc-listing-url") || null,
          verified: false,
        }
      : null,
    partnerRoute: group === "partnership" ? s(values, "le-partner-route") : null,
    controlMode: control,
    protector: group === "trust" ? s(values, "le-trust-protector") : null,
    controlDescription: group === "nonshare" ? s(values, "nonshare-structure") : "",
  };
}

function subsidiaries(values: QuestionnaireValues) {
  if (!subsidiaryEntriesApply(values) || s(values, "le-has-subs") !== "Yes") return [];
  const n = rowCount(values, LE_SUB_COUNT);
  return Array.from({ length: n }, (_, i) => ({
    id: `sub-${i}`,
    legalName: s(values, leSubKey("name", i)),
    incorporationCountry: s(values, leSubKey("country", i)),
    activities: s(values, leSubKey("activity", i)),
    website: s(values, leSubKey("mode", i)) === "website" ? s(values, leSubKey("website", i)) || null : null,
    confirmed: b(values, leSubKey("confirmed", i)) || s(values, leSubKey("mode", i)) === "manual",
    source: s(values, leSubKey("mode", i)) === "website" ? "website" : "declared",
  }));
}

function groupFile(values: QuestionnaireValues) {
  const raw = values["le-group-file"];
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as { name?: string; mime?: string; size?: number; sha256?: string };
    return {
      name: parsed.name ?? "group-structure",
      mime: parsed.mime ?? "",
      size: parsed.size ?? 0,
      sha256: parsed.sha256 ?? "",
      // Restricted to authorised SOPHIMA roles; never shown to providers.
      restricted: true,
    };
  } catch {
    return null;
  }
}

function currentBanking(values: QuestionnaireValues) {
  const n = rowCount(values, LE_BANK_REL_COUNT);
  const relationships = Array.from({ length: n }, (_, i) => ({
    name: s(values, leBankRelKey("name", i)),
    country: s(values, leBankRelKey("country", i)) || null,
  })).filter((r) => r.name);
  // Blank means "Not provided" — never a declaration that no bank account exists.
  return {
    state: relationships.length ? "provided" : "not_provided",
    open: false,
    closed: false,
    bankName: relationships[0]?.name ?? null,
    bankCountry: relationships[0]?.country ?? null,
    relationships,
  };
}

export function applyLegalEntityBank(
  base: Record<string, unknown>,
  values: QuestionnaireValues,
  pickers: CountryPickers
) {
  const structure = structureByLabel(values["entity-type"]);
  const trust = isTrust(values);
  const ownership = ownershipBlock(values, pickers);
  const notIssued = b(values, "registration-notissued");
  const who = whoIsApplying(values);
  const industries = selectedIndustries(values);

  base.applicant = {
    ...(base.applicant as Record<string, unknown>),
    kind: "entity",
    name: s(values, "company-name"),
    jurisdiction: s(values, "incorporation"),
    registration: notIssued ? null : s(values, "registration") || null,
    incorporationDate: s(values, LE_INCORPORATION_DATE_KEY) || null,
    entityType: structure?.match ?? s(values, "entity-type"),
    legalStructure: structure?.contract ?? null,
    legalStructureLabel: s(values, "entity-type") === "Other" ? s(values, "entity-type-other") || "Other" : s(values, "entity-type"),
    structureExplanation: s(values, "entity-type") === "Other" ? s(values, "entity-type-clarification") || null : null,
    trust: trust
      ? {
          name: s(values, "company-name"),
          establishedIn: s(values, "incorporation"),
          governingLaw: s(values, "trust-governing-law"),
          registration: notIssued ? null : s(values, "registration") || null,
          administrationJurisdictions: expand(pickers, "le-trust-admin"),
        }
      : null,
    personal: null,
    persons: ownership.persons,
    shareholders: ownership.shareholders,
    ownership: {
      group: ownership.group,
      coverage: ownership.coverage,
      listed: ownership.listed ? `${ownership.listed.exchange}${ownership.listed.ticker ? ` (${ownership.listed.ticker})` : ""}` : null,
      listing: ownership.listed,
      partnerRoute: ownership.partnerRoute,
      controlMode: ownership.controlMode,
      protector: ownership.protector,
      controlParties: ownership.controlParties,
      entityHolders: ownership.entityHolders,
      controlDescription: ownership.controlDescription,
      anonymous: false,
    },
    group: {
      member: s(values, "group") === "Yes",
      name: s(values, "group") === "Yes" ? s(values, "group-name") : "",
      sameInstitution: s(values, "group") === "Yes" ? s(values, "group-same-institution") : "",
      sameInstitutionLevel:
        s(values, "group") === "Yes" && s(values, "group-same-institution") === "Yes"
          ? s(values, "group-same-institution-level") || "preferred"
          : null,
    },
    subsidiaries: subsidiaries(values),
    groupStructureFile: groupFile(values),
    // Optional related service request — separate from the corporate account; inactive for listed PLCs.
    uboPersonalAccount: uboPersonalRequestApplies(values)
      ? { requested: s(values, "le-ubo-personal") === "Yes", level: s(values, "le-ubo-personal-level") || "preferred" }
      : { requested: false, level: null },
  };

  const licensed = licenceActive(values);
  const websiteStatus = s(values, "website-status");
  const officeMode = s(values, "offices");
  const licenceStatus = s(values, "licence-status");
  base.business = {
    industry: industries[0] ?? "",
    industries,
    industryIds: selectedIndustryIds(values),
    otherIndustry: "",
    activity: s(values, "activity"),
    website: websiteStatus === "available" ? s(values, "website") : "",
    websiteStatus,
    websiteReason: websiteStatus === "available" ? "" : s(values, "website-reason"),
    websiteReview:
      websiteStatus === "available"
        ? {
            sourceUrl: s(values, "website"),
            retrievalStatus: s(values, LE_WEB_STATUS_KEY) || null,
            retrievedAt: s(values, LE_WEB_RETRIEVED_AT_KEY) || null,
            summary: s(values, LE_WEB_SUMMARY_KEY) || null,
            confirmed: activityConfirmed(values) && b(values, LE_ACTIVITY_CONFIRMED_KEY),
          }
        : null,
    permissionRequired: licensed,
    licenceAnswer: licensed ? "Yes" : s(values, "licence"),
    licenceStatus: licensed ? licenceStatus || "Authorised" : null,
    licenceClarification: licensed && licenceStatus && licenceStatus !== "Authorised" ? s(values, "licence-clarification") : "",
    permissions:
      licensed && (licenceStatus === "" || licenceStatus === "Authorised")
        ? [
            {
              name: s(values, "licence-name"),
              number: s(values, "licence-reference"),
              authority: s(values, "licence-authority"),
              jurisdiction: s(values, "licence-jurisdiction"),
              holder: s(values, "licence-holder"),
              // A typed licence is not verified authorisation; scope is verified independently.
              verified: false,
            },
          ]
        : [],
    // Matching engine expects "Yes" only for a physical office in the country of incorporation.
    office: officeMode === "incorporation" ? "Yes" : officeMode ? "No" : "",
    officeMode,
    officeCountries: officeMode === "other" ? expand(pickers, "offices-countries") : [],
    employees: s(values, "employees"),
    euAgent: euAgentApplicable(values) ? s(values, "agent") || null : null,
  };

  // CB07A: the contact is collected once, on the authority step.
  const contact = (base.context as { contact: Record<string, unknown> }).contact;
  contact.name = s(values, "contact-name");
  contact.email = s(values, "contact-email");
  contact.capacity = s(values, "representative-role");
  contact.firm = s(values, "representative-firm") || null;
  contact.authority = who === "self" ? b(values, "representative-authority") : s(values, "le-authority-status") === "accepted";
  contact.privacyAcknowledged = b(values, "consent");
  contact.phone = null;
  (base.context as Record<string, unknown>).existingBanking = currentBanking(values);

  // Representative authority is verified server-side (accepted upload or accepted signature).
  base.representative =
    who === "representative"
      ? {
          route: "corporate",
          entityName: s(values, "company-name"),
          capacity: s(values, "representative-role"),
          firm: s(values, "representative-firm") || null,
          signatoryName: s(values, "le-signatory-name") || null,
        }
      : null;

  // CB00 / CB04: search scope and institution exclusions travel with the typed record (server applies and locks).
  base.searchScope = {
    types: pickers[PB_SCOPE_TYPES_PICKER] ?? [],
    countries: pickers[PB_SCOPE_COUNTRIES_PICKER] ?? [],
  };
  base.exclusions = pickers[PB_EXCLUSIONS_PICKER] ?? [];
  base.quickCheck = {
    runAt: s(values, LE_QC_RUN_AT) || null,
    savedAt: s(values, LE_QC_SAVED_AT) || null,
    monthly: selectedAccounts(values).map((account) => ({
      account,
      incoming: s(values, leQcKey("in", account)) || null,
      outgoing: s(values, leQcKey("out", account)) || null,
      currency: "EUR",
    })),
  };

  const accounts = selectedAccounts(values);
  const currencies = selectedCurrencies(values);
  const reportCurrency = currencies[0] ?? "";

  const accountCaps = LE_ACCOUNTS.filter((a) => accounts.includes(a.id)).map((a) =>
    req(`bank.capability.${a.id}`, a.id, "essential")
  );
  const purposeCaps = purposeQuestionApplies(values)
    ? cbPurposes(values).flatMap((p) => {
        const def = LE_PURPOSES.find((x) => x.id === p.id);
        if (!def?.matchLabel || !b(values, lePurposeKey(p.id))) return [];
        const id = C.capability("bank", def.matchLabel as string);
        return id ? [req(`bank.capability.${id}`, id, "preferred")] : [];
      })
    : [];
  const serviceCaps = LE_SERVICES.filter((svc) => b(values, leSvcKey(svc.id))).flatMap((svc) => {
    const id = C.capability("bank", svc.matchLabel);
    return id ? [req(`bank.capability.${id}`, id, priorityOf(values[leSvcLevelKey(svc.id)]))] : [];
  });

  const currencyReqs = currencies.map((code) => req(`bank.currency.${code}`, code, priorityOf(values[leCurrLevelKey(code)])));

  const rails = LE_RAILS.filter((r) => b(values, leRailKey(r.id)) && currencies.includes(r.currency)).map((r) => ({
    id: r.id,
    currency: r.currency,
    label: r.fullLabel,
    priority: priorityOf(values[leCurrLevelKey(r.currency)]),
    appliesToAccounts: accounts,
  }));

  const schedules = Object.fromEntries(
    accounts.map((account) => [
      account,
      {
        incoming: schedule(values, pickers, "in", account, currencies),
        outgoing: schedule(values, pickers, "out", account, currencies),
      },
    ])
  );

  const monthly = accounts.flatMap((account) =>
    currencies.map((code) => ({
      account,
      currency: code,
      incoming: {
        state: flowState(values, "in", account, code) || null,
        countBand: s(values, leCountKey("in", account, code)),
        amountBand: s(values, leAmountKey("in", account, code)),
      },
      outgoing: {
        state: flowState(values, "out", account, code) || null,
        countBand: s(values, leCountKey("out", account, code)),
        amountBand: s(values, leAmountKey("out", account, code)),
      },
    }))
  );

  const activeIn = accounts.filter((a) => directionActive(values, "in", a, currencies));
  const activeOut = accounts.filter((a) => directionActive(values, "out", a, currencies));
  const inTotals = directionTotals(values, "in", activeIn, reportCurrency);
  const outTotals = directionTotals(values, "out", activeOut, reportCurrency);
  const union = (dir: LeDirection, list: string[]) =>
    [
      ...new Set(
        list.flatMap((a) =>
          currencies.flatMap((code) =>
            flowActive(values, dir, a, code) && !b(values, leCountriesUnknownKey(dir, a, code))
              ? expand(pickers, leCountriesId(dir, a, code))
              : []
          )
        )
      ),
    ].sort();

  const requested = accounts.length > 1 ? "both" : accounts[0] === "client_funds" ? "clientFunds" : accounts.length ? "operating" : "";

  const facilities = Object.fromEntries(
    LE_UNDERLYING_FACILITIES.map((f) => {
      const active = facilityActive(values, f.key);
      return [
        f.id,
        {
          requested: active,
          level: active ? priorityOf(values[`${f.key}-level`]) : null,
          notes: active ? s(values, `${f.key}-notes`) || null : null,
          // Concerns the applicant's underlying clients, not a dedicated IBAN for the applicant company.
          scope: "underlying_clients",
        },
      ];
    })
  );

  const clientFundsActive = accounts.includes("client_funds");

  (base.requirements as Record<string, unknown>).bank = {
    leVersion: "le-bank-2026-11",
    capabilities: [...accountCaps, ...purposeCaps, ...serviceCaps],
    accounts: {
      requested,
      operating: accounts.includes("operating"),
      clientFunds: clientFundsActive,
    },
    otherCapability:
      purposeQuestionApplies(values) && b(values, lePurposeKey("facility")) ? s(values, "le-facility-text") : "",
    purposes: purposeQuestionApplies(values) ? cbPurposes(values).filter((p) => b(values, lePurposeKey(p.id))).map((p) => p.id) : [],
    currencies: currencyReqs,
    multicurrency: {
      requested: multicurrencyRequested(values),
      balances: multicurrencyRequested(values) ? currencies : [],
      level: currencies.some((c) => values[leCurrLevelKey(c)] === "required") ? "essential" : "preferred",
    },
    otherCurrencies: otherCurrencies(values),
    paymentMethods: rails,
    reportCurrency,
    monthly,
    schedules,
    clientFunds: clientFundsActive
      ? {
          ...schedules.client_funds,
          // A structure preference is distinct from any claim of regulatory safeguarding.
          structurePreferences: LE_CF_STRUCTURES.filter((st) => b(values, leCfStructureKey(st.id))).map((st) => st.id),
        }
      : null,
    underlyingClients: facilities,
    incoming: {
      countries: union("in", activeIn),
      count: activeIn.length ? inTotals.count : 0,
      amount: activeIn.length ? inTotals.amount : 0,
    },
    outgoing: {
      countries: union("out", activeOut),
      count: activeOut.length ? outTotals.count : 0,
      amount: activeOut.length ? outTotals.amount : 0,
    },
    maxTransfer: null,
    balance: null,
    // CB07: one remote-onboarding choice. Must-have requires a confirmed remote route; preferred only ranks.
    remoteOnboarding: s(values, LE_REMOTE_KEY) || null,
  };
}

/** CB07.1: map the single remote preference onto the provider-capability overlap the engine already evaluates. */
export function onboardingFromRemotePreference(values: QuestionnaireValues): {
  methods: string[];
  preference: "must" | "preferred" | "none";
} {
  const pref = s(values, LE_REMOTE_KEY);
  if (pref === "must") return { methods: [...LE_REMOTE_METHODS], preference: "must" };
  return { methods: ["No preference"], preference: pref === "preferred" ? "preferred" : "none" };
}
