import { criteria } from "@/lib/matching";
import { APPLICANT_ONBOARDING_METHODS, onboardingStorageKey } from "@/lib/onboarding-methods";
import type { CountryPickers, QuestionnaireValues } from "./types";
import { apiRouteFromValues, isLegalEntityBankFlow, isPersonalFlow } from "./flows";
import { applyFinancing, financingReviewParties } from "./financing-typed";
import { applyMerchant, merchantReviewParties } from "./merchant-typed";
import { applyCorrespondent, correspondentReviewParties } from "./correspondent-typed";
import { applyCrypto, cryptoReviewParties } from "./crypto-typed";
import {
  PB_BASELINE_ACCOUNT,
  PB_CRYPTO_REASONS,
  PB_FX_REASONS,
  PB_INCOMING_PURPOSES,
  PB_OUTGOING_PURPOSES,
  PB_PAYMENT_ROUTES,
  PB_SERVICES,
  PB_WEALTH_SOURCES,
  currLevelKey,
  cxReasonKey,
  fxReasonKey,
  inAmountKey,
  inCountKey,
  inPurposeKey,
  inStateKey,
  outAmountKey,
  outCountKey,
  outPurposeKey,
  outStateKey,
  railKey,
  svcKey,
  svcLevelKey,
  wealthKey,
} from "./private-banking-config";
import {
  PB_EXCLUSIONS_PICKER,
  PB_SCOPE_COUNTRIES_PICKER,
  PB_SCOPE_TYPES_PICKER,
  parseFxRows,
  pbFxApplies,
  pbIsMulticurrency,
  pbSelectedCurrencies,
} from "./pb-helpers";
import { applyLegalEntityBank, onboardingFromRemotePreference } from "./legal-entity-bank-typed";

const C = criteria as {
  version: string;
  expandCountries: (list: string[]) => string[];
  currencyCodes: (chosen: string[], other?: string) => string[];
  capability: (family: string, label: string) => string | null;
  source: (label: string) => string;
  EU: string[];
};

function v(values: QuestionnaireValues, id: string): string {
  const raw = values[id];
  if (raw === undefined || raw === null) return "";
  if (typeof raw === "boolean") return raw ? "Yes" : "";
  if (Array.isArray(raw)) return raw.join(", ");
  return String(raw).trim();
}

function n(values: QuestionnaireValues, id: string): number | null {
  const s = v(values, id);
  if (!s) return null;
  const num = Number(s);
  return Number.isFinite(num) ? num : null;
}

function chosen(values: QuestionnaireValues, prefix: string): string[] {
  return Object.entries(values)
    .filter(([key, val]) => key.startsWith(prefix) && val === true)
    .map(([key]) => key);
}

function expandPicker(p: CountryPickers, id: string): string[] {
  return C.expandCountries(p[id] ?? []);
}

function req(key: string, value: unknown, level: "essential" | "preferred" = "essential") {
  return { value, level, key };
}

function cap(family: string, labels: string[]) {
  const ids = [
    ...new Set(
      labels.flatMap((s) => {
        const id = C.capability(family, s);
        if (id === "online_pos") return ["online", "pos"];
        // SEPA and SEPA Instant are distinct rails (T12 / M06); never expand a combined label.
        return id ? [id] : [];
      })
    ),
  ];
  return ids.map((x) => req(`${family}.capability.${x}`, x));
}

function curr(scope: string, codes: string[], other?: string) {
  return C.currencyCodes(codes, other).map((x) => req(`${scope}.currency.${x}`, x));
}

export function buildTypedData(values: QuestionnaireValues, pickers: CountryPickers) {
  const route = apiRouteFromValues(values);
  const personal = isPersonalFlow(values);
  const kinds = personal ? "individual" : route === "institution" ? "financial_institution" : "entity";

  const base: Record<string, unknown> = {
    schemaVersion: C.version,
    route,
    applicant: {
      kind: kinds,
      name: personal
        ? [v(values, "pb-name"), v(values, "pb-surname")].filter(Boolean).join(" ")
        : v(values, "company-name"),
      jurisdiction: personal ? v(values, "pb-residence") : v(values, "incorporation"),
      registration: personal || bool(values, "registration-notissued") ? null : v(values, "registration"),
      entityType: personal
        ? null
        : route === "institution"
          ? "Private limited company (Ltd / LLC or equivalent)"
          : v(values, "entity-type"),
      personal: personal
        ? {
            name: v(values, "pb-name"),
            surname: v(values, "pb-surname"),
            dateOfBirth: v(values, "pb-dob") || null,
            email: v(values, "pb-email") || null,
            nationalities: expandPicker(pickers, "pb-nationality"),
            residence: v(values, "pb-residence"),
            taxResidence: expandPicker(pickers, "pb-tax"),
          }
        : null,
      persons: [],
      shareholders: [],
      group: personal
        ? null
        : {
            member: v(values, "group") === "Yes",
            name: v(values, "group-name"),
            sameInstitution: v(values, "group-same-institution"),
          },
    },
    business: personal
      ? null
      : {
          industry: route === "institution" ? null : v(values, "industry"),
          otherIndustry: v(values, "industry-other"),
          activity: route === "institution" ? v(values, "fi-activities") : v(values, "activity"),
          website: route === "institution" ? v(values, "fi-website") : v(values, "website"),
          permissionRequired: v(values, "licence") === "Yes" || v(values, "licence") === "yes",
          permissions: [],
          office: v(values, "offices"),
          employees: v(values, "employees"),
          euAgent: v(values, "agent") || null,
        },
    requirements: {},
    counterparties: [],
    context: {
      contact: personal
        ? {
            // PB02: the main contact is the person completing the assessment (self or representative).
            name: v(values, "pb-contact-name") || [v(values, "pb-name"), v(values, "pb-surname")].filter(Boolean).join(" "),
            email: v(values, "pb-contact-email") || v(values, "pb-email"),
            capacity:
              v(values, "pb-who") === "representative"
                ? v(values, "pb-rep-capacity") === "Other"
                  ? v(values, "pb-rep-capacity-other")
                  : v(values, "pb-rep-capacity")
                : "self",
            authority: v(values, "pb-who") === "representative" ? v(values, "pb-authority-status") === "accepted" : null,
          }
        : {
            name: v(values, "contact-name"),
            email: v(values, "contact-email"),
            capacity: v(values, "representative-role"),
            authority: bool(values, "representative-authority"),
          },
      legalChecks: "not_connected",
      fieldValues: values,
      countryPickers: pickers,
    },
  };

  // LE bank journey (LE01–LE23) builds its own typed bank block via applyLegalEntityBank().
  const leBank = isLegalEntityBankFlow(values);

  if (["bank", "both"].includes(route) && !leBank) {
    const purposeLabels = chosen(values, "purpose:").length
      ? chosen(values, "purpose:")
      : Object.entries(values)
          .filter(([k, val]) => val === true && k.startsWith("step:3::"))
          .map(([k]) => k);
    const labels: string[] = [];
    if (bool(values, "facility")) labels.push("Access a specific banking facility");
    (base.requirements as Record<string, unknown>).bank = {
      capabilities: cap("bank", labels.length ? labels : purposeLabels),
      otherCapability: v(values, "purpose-other-text") || v(values, "facilities-other"),
      currencies: curr("bank", checkboxList(values, "bank-currency"), v(values, "bank-other-text")),
      reportCurrency: v(values, "report-currency"),
      incoming: {
        countries: expandPicker(pickers, "bank-incoming-countries"),
        count: n(values, "bank-in-count"),
        amount: n(values, "bank-in-value"),
      },
      outgoing: {
        countries: expandPicker(pickers, "bank-outgoing-countries"),
        count: n(values, "bank-out-count"),
        amount: n(values, "bank-out-value"),
      },
      maxTransfer: n(values, "bank-max-transfer"),
      balance: n(values, "bank-min-balance"),
    };
  }

  if (["merchant", "both"].includes(route)) {
    // Doc 03 (MC01-MC13): active answers only; see merchant-typed.ts.
    applyMerchant(base, values, pickers, { cap, curr, req });
  }

  if (route === "individual") {
    const baselineId = C.capability("private", PB_BASELINE_ACCOUNT.matchLabel);
    const baselineCap = baselineId
      ? [req(`private.capability.${baselineId}`, baselineId, "essential")]
      : [];

    const extraCapabilities = PB_SERVICES
      .filter((s) => bool(values, svcKey(s.id)))
      .flatMap((s) => {
        const capId = C.capability("private", s.matchLabel);
        if (!capId) return [];
        const level = v(values, svcLevelKey(s.id)) === "required" ? "essential" : "preferred";
        return [req(`private.capability.${capId}`, capId, level as "essential" | "preferred")];
      });

    // PB04 / G01: actual ISO currencies only. Multicurrency is a holding arrangement, never a currency code.
    const currencySelection = pbSelectedCurrencies(values, pickers);
    const multicurrency = pbIsMulticurrency(values);
    const currencyReqs = currencySelection.map((code) =>
      req(
        `private.currency.${code}`,
        code,
        v(values, currLevelKey(code)) === "required" ? "essential" : "preferred"
      )
    );
    const rails = PB_PAYMENT_ROUTES.filter(
      (r) => bool(values, railKey(r.id)) && currencySelection.includes(r.currency)
    ).map((r) => ({
      id: r.id,
      currency: r.currency,
      label: r.label,
      priority: v(values, currLevelKey(r.currency)) === "required" ? "essential" : "preferred",
    }));

    const langRaw = v(values, "pb-language");
    const lang =
      langRaw === "Other" ? v(values, "pb-language-other") : langRaw === "No preference" ? "" : langRaw;

    // PB05: per-currency, per-direction activity. Unknown and zero stay distinct states.
    const monthlyByCurrency = currencySelection.map((code) => {
      const dirOf = (dir: "in" | "out") => {
        const state = v(values, dir === "in" ? inStateKey(code) : outStateKey(code)) || "unknown";
        if (state !== "expected") return { state, countBand: null, amountBand: null };
        return {
          state,
          countBand: v(values, dir === "in" ? inCountKey(code) : outCountKey(code)) || null,
          amountBand: v(values, dir === "in" ? inAmountKey(code) : outAmountKey(code)) || null,
        };
      };
      return { currency: code, incoming: dirOf("in"), outgoing: dirOf("out") };
    });
    const incomingActive = monthlyByCurrency.some((m) => m.incoming.state === "expected");
    const outgoingActive = monthlyByCurrency.some((m) => m.outgoing.state === "expected");
    const allStates = monthlyByCurrency.flatMap((m) => [m.incoming.state, m.outgoing.state]);
    const regular = incomingActive || outgoingActive ? "Yes" : allStates.length && allStates.every((s) => s === "none") ? "No" : "Not yet known";

    const fundMethod = v(values, "pb-fund-method");
    const fundOwn = fundMethod === "bank_transfer" ? v(values, "pb-own-funds") : "";
    const fxApplies = pbFxApplies(values, pickers);
    const fxAnswer = fxApplies ? v(values, "pb-fx") : "";
    const fxRows =
      fxAnswer === "Yes"
        ? parseFxRows(values).filter(
            (r) => currencySelection.includes(r.source) && currencySelection.includes(r.target)
          )
        : [];
    const cxAnswer = v(values, "pb-cx");

    (base.requirements as Record<string, unknown>).private = {
      capabilities: [...baselineCap, ...extraCapabilities],
      accountImplicit: true,
      otherCapability: v(values, "pb-needs-text"),
      additionalNotes: v(values, "pb-needs-extra"),
      currencies: currencyReqs,
      multicurrency: multicurrency ? { requested: true, balances: currencySelection } : { requested: false, balances: [] },
      paymentMethods: rails,
      // PB04: Approximate liquid assets removed. Provider liquid minimums become clarification cases (PB09).
      assets: null,
      placement: n(values, "pb-transfer"),
      placementCurrency: "EUR",
      reportCurrency: "EUR",
      placementBand: v(values, "pb-placement-band") || null,
      investment: n(values, "pb-investment"),
      investmentCurrency: "EUR",
      language: lang
        ? req("private.language", lang, v(values, "pb-language-level") === "required" ? "essential" : "preferred")
        : null,
      wealthSources: PB_WEALTH_SOURCES.filter((s) => bool(values, wealthKey(s.id))).map((s) => C.source(s.label)),
      // Proposed source-of-funds removed (PB04); keep empty so matching treats as unknown/conditional.
      fundSources: [],
      fundingMethod: fundMethod || null,
      ownFunds: fundOwn,
      cryptoFunding:
        fundMethod === "crypto_wallet"
          ? {
              origin: v(values, "pb-crypto-origin"),
              platform: v(values, "pb-crypto-origin") === "exchange" ? v(values, "pb-crypto-platform") : null,
              conversion: v(values, "pb-crypto-conversion"),
              fiatCurrency: v(values, "pb-crypto-conversion") === "fiat" ? v(values, "pb-crypto-fiat-currency") : null,
              conversionProvider:
                v(values, "pb-crypto-conversion") === "fiat" ? v(values, "pb-crypto-conversion-provider") || null : null,
              asset: v(values, "pb-crypto-conversion") === "direct" ? v(values, "pb-crypto-asset") : null,
              network: v(values, "pb-crypto-conversion") === "direct" ? v(values, "pb-crypto-network") : null,
            }
          : null,
      fundOrigin: expandPicker(pickers, "pb-origin-country"),
      incoming: incomingActive ? expandPicker(pickers, "pb-incoming") : [],
      outgoing: outgoingActive ? expandPicker(pickers, "pb-outgoing") : [],
      regularTransfers: regular,
      incomingInactive: incomingActive ? false : allStates.length ? true : null,
      outgoingInactive: outgoingActive ? false : allStates.length ? true : null,
      incomingPurposes: incomingActive
        ? PB_INCOMING_PURPOSES.filter((p) => bool(values, inPurposeKey(p.id))).map((p) => p.id)
        : [],
      incomingPurposeOther: incomingActive ? v(values, "pb-in-purpose-other") : "",
      outgoingPurposes: outgoingActive
        ? PB_OUTGOING_PURPOSES.filter((p) => bool(values, outPurposeKey(p.id))).map((p) => p.id)
        : [],
      outgoingPurposeOther: outgoingActive ? v(values, "pb-out-purpose-other") : "",
      monthlyByCurrency,
      fx: {
        applies: fxApplies,
        answer: fxAnswer || null,
        pairs: fxRows.map((r) => ({
          source: r.source,
          target: r.target,
          monthlyVolume: Number(r.volume),
          countBand: r.count,
        })),
        reasons:
          fxAnswer === "Yes" ? PB_FX_REASONS.filter((r) => bool(values, fxReasonKey(r.id))).map((r) => r.id) : [],
        reasonOther: fxAnswer === "Yes" ? v(values, "pb-fx-reason-other") : "",
        notes: fxAnswer === "Yes" ? v(values, "pb-fx-notes") : "",
      },
      cryptoOut:
        cxAnswer === "Yes"
          ? {
              answer: "Yes",
              fiatCurrency: v(values, "pb-cx-fiat"),
              asset: v(values, "pb-cx-asset"),
              network: v(values, "pb-cx-network") || null,
              destination: v(values, "pb-cx-destination"),
              platform: v(values, "pb-cx-destination") === "exchange" ? v(values, "pb-cx-platform") : null,
              monthlyFiatAmount: n(values, "pb-cx-amount"),
              countBand: v(values, "pb-cx-count"),
              reasons: PB_CRYPTO_REASONS.filter((r) => bool(values, cxReasonKey(r.id))).map((r) => r.id),
              reasonOther: v(values, "pb-cx-reason-other"),
              ownWalletConfirmed: bool(values, "pb-cx-own-wallet"),
            }
          : { answer: cxAnswer || null },
      occupation: v(values, "pb-occupation"),
      background: v(values, "pb-career"),
      backgroundExtra: v(values, "pb-background-extra"),
      linkedIn: v(values, "pb-linkedin"),
      existingRelationships: pickers["pb-current-banks"] ?? [],
      thirdPartyFunding:
        fundOwn === "No"
          ? {
              name: v(values, "pb-third-party-name") || null,
              relationship: v(values, "pb-third-party-relationship"),
              relationshipOther: v(values, "pb-third-party-relationship-other"),
              reason: v(values, "pb-third-party-reason"),
            }
          : null,
    };

    // PB01 / PB07: search scope and institution exclusions travel with the typed record (server applies them).
    base.searchScope = {
      types: pickers[PB_SCOPE_TYPES_PICKER] ?? [],
      countries: pickers[PB_SCOPE_COUNTRIES_PICKER] ?? [],
    };
    base.exclusions = pickers[PB_EXCLUSIONS_PICKER] ?? [];
    base.quickCheck = {
      placementBand: v(values, "pb-placement-band") || null,
      runAt: v(values, "pb-qc-run-at") || null,
      savedAt: v(values, "pb-qc-saved-at") || null,
    };
    base.representative =
      v(values, "pb-who") === "representative"
        ? {
            clientName: v(values, "pb-client-name"),
            clientEmail: v(values, "pb-client-email"),
            capacity:
              v(values, "pb-rep-capacity") === "Other" ? v(values, "pb-rep-capacity-other") : v(values, "pb-rep-capacity"),
            firm: v(values, "pb-rep-firm") || null,
          }
        : null;
  }

  if (route === "financing") {
    // Doc 05 (FN00-FN18): active answers only; see financing-typed.ts.
    applyFinancing(base, values, pickers, { cap, req });
  }

  if (route === "institution") {
    // CR00-CR11: active correspondent answers only (see correspondent-typed.ts).
    applyCorrespondent(base, values, pickers);
  }

  if (route === "crypto") {
    // Doc 06 (CW01-CW11): active answers only; see crypto-typed.ts.
    applyCrypto(base, values, pickers, { cap, req });
  }

  if (leBank) applyLegalEntityBank(base, values, pickers);

  const applicant = base.applicant as { name: string; jurisdiction: string };
  base.screeningSubjects = [
    {
      id: "applicant",
      kind: personal ? "individual" : "entity",
      name: applicant.name,
      roles: ["applicant"],
      country: applicant.jurisdiction,
    },
  ];

  if (["merchant", "both"].includes(route)) {
    // MC09.6 / MC11.7: related parties prepared for manual SOPHIMA review (no automated screening).
    (base.screeningSubjects as Array<Record<string, unknown>>).push(...merchantReviewParties(values, pickers));
    // MC07: applicant onboarding preferences are gone. Merchant onboarding is fixed: remote, in English.
    const merchantReq = (base.requirements as Record<string, Record<string, unknown>>).merchant;
    merchantReq.onboardingMethods = ["Remote — online identity verification"];
    merchantReq.relationshipLanguage = "English";
    merchantReq.relationshipLanguageLevel = "essential";
  } else if (route === "financing") {
    // FN13: onboarding methods are not collected for Financing; language is preserved by applyFinancing.
    (base.screeningSubjects as Array<Record<string, unknown>>).push(...financingReviewParties(values, pickers));
  } else if (route === "crypto") {
    // CW08: owners, control parties, entity holders and disclosed counterparties are prepared for manual SOPHIMA
    // review (no automated screening). Onboarding methods are not collected for this route.
    (base.screeningSubjects as Array<Record<string, unknown>>).push(...cryptoReviewParties(values, pickers));
  } else if (route === "institution") {
    // CR00A / CR07: owners and control parties are prepared for manual SOPHIMA review (no automated screening);
    // the applicant onboarding preferences step is removed, so nothing is attached from it.
    (base.screeningSubjects as Array<Record<string, unknown>>).push(...correspondentReviewParties(values, pickers));
  } else {
    attachOnboardingPreferences(base, values);
  }

  return base;
}

function readOnboardingMethods(values: QuestionnaireValues): string[] {
  if (values["onboarding-no-preference"] === true) return ["No preference"];
  return APPLICANT_ONBOARDING_METHODS.filter(
    (m) => m !== "No preference" && values[onboardingStorageKey(m)] === true
  );
}

function attachOnboardingPreferences(base: Record<string, unknown>, values: QuestionnaireValues) {
  // CB07: the business-bank route has one remote-onboarding choice instead of detailed method checkboxes.
  const leRemote = isLegalEntityBankFlow(values) ? onboardingFromRemotePreference(values) : null;
  const methods = leRemote ? leRemote.methods : readOnboardingMethods(values);
  const rawLanguage = v(values, "relationship-manager-language");
  const language = rawLanguage === "No preference" ? "" : rawLanguage;
  const languageLevel = v(values, "relationship-manager-language-level") || "preferred";
  const block = {
    onboardingMethods: methods,
    ...(leRemote ? { remoteOnboardingPreference: leRemote.preference } : {}),
    relationshipLanguage: language || null,
    relationshipLanguageLevel: language ? languageLevel : null,
  };
  const reqs = base.requirements as Record<string, Record<string, unknown>>;
  for (const key of Object.keys(reqs)) {
    reqs[key] = { ...reqs[key], ...block };
  }
}

function bool(values: QuestionnaireValues, id: string): boolean {
  const raw = values[id];
  return raw === true || raw === "true" || raw === "Yes" || raw === "on";
}

function checkboxList(values: QuestionnaireValues, idPrefix: string): string[] {
  if (Array.isArray(values[idPrefix])) return values[idPrefix] as string[];
  const direct = values[idPrefix];
  if (direct === true) return [idPrefix];
  return Object.entries(values)
    .filter(([k, v]) => v === true && (k === idPrefix || k.startsWith(`${idPrefix}-`) || k.includes(idPrefix)))
    .map(([k]) => k);
}

function parseCardCountries(values: QuestionnaireValues): Array<{ country: string; share: number | null }> {
  const rows: Array<{ country: string; share: number | null }> = [];
  for (let i = 0; i < 8; i += 1) {
    const country = v(values, `merchant-country-${i}`);
    const share = n(values, `merchant-share-${i}`);
    if (country || share !== null) rows.push({ country, share });
  }
  if (rows.length) return rows;
  const legacy = v(values, "merchant-card-countries");
  if (legacy) {
    return legacy.split(/[,;\n]+/).map((c) => ({ country: c.trim(), share: null }));
  }
  return [];
}
