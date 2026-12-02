/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { buildTypedData } from "@/lib/questionnaire/buildTypedData";
import { getQuestionnaireFlow, isLegalEntityBankFlow } from "@/lib/questionnaire/flows";
import {
  LE_BANK_STEPS,
  activityConfirmed,
  clientFundsEligible,
  flowState,
  isSelfAuthorisedCapacity,
  licenceImmediate,
  purposeQuestionApplies,
  selectedAccounts,
  selectedCurrencies,
  underlyingClientFacilitiesApply,
  whoIsApplying,
} from "@/lib/questionnaire/legal-entity-bank-config";
import { onboardingFromRemotePreference } from "@/lib/questionnaire/legal-entity-bank-typed";
import { validateLegalEntityBankAll, validateLegalEntityBankFields } from "@/lib/questionnaire/validate-legal-entity-bank";
import { applyExclusionLock, exclusionEntriesFromTyped, lockExclusions, providerExcluded } from "@/lib/services/exclusions";
import { runCorporateQuickCheck, buildCorporateQuickCheckValues } from "@/lib/quick-check/legal-entity-bank";
import {
  analysePages,
  extractSentences,
  isPrivateAddress,
  legalFormFromName,
} from "@/lib/integrations/website-review";
import {
  corporateAuthorityEmail,
  corporateAuthorityWording,
  decideAuthorityRequest,
} from "@/lib/authority/wording";
import { criteria, evaluateMatches, fixtureProfile, legacyIndustryLabel } from "@/lib/matching";
import { applyBankProviderDeclarations } from "@/lib/matching/le-bank-coverage";
import { fieldsFromTypedData } from "@/lib/documents/docx-profile";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

const FOREX = "Forex brokerage and CFD dealing";
const FINTECH = "Financial services and fintech";
const CONSULTING = "Consulting and professional services";

function base(): QuestionnaireValues {
  return {
    applicant: "company",
    "account-type": "bank",
    consent: true,
    "entity-type": "Private limited company",
    "company-name": "Acme Trading Ltd",
    incorporation: "Cyprus",
    registration: "HE123456",
    "le-incorporation-date": "2015-03-01",
    "website-status": "available",
    website: "https://acme.example.com",
    industry: CONSULTING,
    "le-industries": [CONSULTING],
    activity: "We provide management consulting services to mid-sized European companies.",
    "le-activity-confirmed": true,
    "le-activity-confirmed-url": "https://acme.example.com",
    licence: "No",
    offices: "incorporation",
    employees: "1–5",
    "le-purpose:operations": true,
    "le-curr:EUR": true,
    "le-curr-level:EUR": "required",
    "le-in-count:operating:EUR": "1-10",
    "le-in-amount:operating:EUR": "0-50k",
    "le-in-purpose:operating:EUR:customer_receipts": true,
    "le-out-count:operating:EUR": "1-10",
    "le-out-amount:operating:EUR": "0-50k",
    "le-out-purpose:operating:EUR:suppliers": true,
    "le-qc-in:operating": "0-50k",
    "le-qc-out:operating": "0-50k",
    corporate: "No",
    "le-bo-count": "1",
    "le-bo-name:0": "Maria Georgiou",
    "le-bo-dob:0": "1980-05-12",
    "le-bo-hold:0": "Directly",
    "le-bo-pct:0": "100",
    "le-bo-res:0": "Cyprus",
    group: "No",
    "contact-name": "Jane Doe",
    "contact-email": "jane@example.com",
    "representative-role": "Director / officer",
    "representative-authority": true,
    "le-remote": "preferred",
  };
}

function pickers(): CountryPickers {
  return {
    "le-in-countries:operating:EUR": ["Germany"],
    "le-out-countries:operating:EUR": ["France"],
    "le-bo-nat:0": ["Cyprus"],
  };
}

const provider = { id: "p1", code: "P1", name: "Provider 1", country: "Cyprus", approved: true, agreement: true, active: true, introEligible: true };

/** The fixture provider only accepts some industries; accept all so these tests isolate the account predicates. */
function acceptAllIndustries(profile: Record<string, any>): Record<string, any> {
  const all = Object.fromEntries((criteria as { industries: string[] }).industries.map((_, i) => [i, "yes"]));
  return {
    ...profile,
    offers: profile.offers.map((o: Record<string, any>) => (o.family === "bank" ? { ...o, data: { ...o.data, industries: all } } : o)),
  };
}
function withBankOffer(profile: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const offers = (profile.offers as Array<Record<string, any>>).map((o) =>
    o.family === "bank" ? { ...o, data: { ...o.data, ...patch } } : o
  );
  return { ...profile, offers };
}

function fields(step: number, v: QuestionnaireValues, p: CountryPickers = pickers()) {
  return validateLegalEntityBankFields(step, v, p)?.fields ?? {};
}

describe("CB00 · Quick Check and flow", () => {
  it("runs route selector -> Quick Check -> authority -> Entity details -> ... -> review", () => {
    expect(getQuestionnaireFlow(base())).toEqual([0, 1, 26, 27, 28, 2, 3, 39, 4, 5, 40]);
    expect(isLegalEntityBankFlow(base())).toBe(true);
    expect(LE_BANK_STEPS[0]).toBe(26);
  });

  it("accepts a complete Quick Check and asks website first", () => {
    expect(fields(26, base())).toEqual({});
    const noStatus = { ...base(), "website-status": "" };
    expect(fields(26, noStatus)["website-status"]).toBeTruthy();
  });

  it("requires a manual incorporation date (registry unavailable) and at least one industry", () => {
    expect(fields(26, { ...base(), "le-incorporation-date": "" })["le-incorporation-date"]).toBeTruthy();
    expect(fields(26, { ...base(), "le-incorporation-date": "2999-01-01" })["le-incorporation-date"]).toBeTruthy();
    const noIndustry = { ...base(), industry: "", "le-industries": [] };
    expect(fields(26, noIndustry)["le-industries"]).toBeTruthy();
  });

  it("supports multiple industries and keeps licensing immediate if any selected industry is regulated", () => {
    const v = { ...base(), industry: CONSULTING, "le-industries": [CONSULTING, FOREX] };
    expect(licenceImmediate(v)).toBe(true);
    expect(licenceImmediate(base())).toBe(false);
  });

  it("offers client funds only for the six qualifying industries and omits purposes there", () => {
    expect(clientFundsEligible(base())).toBe(false);
    expect(purposeQuestionApplies(base())).toBe(true);
    const v = { ...base(), "le-industries": [CONSULTING, FINTECH], "le-acct:client_funds": true };
    expect(clientFundsEligible(v)).toBe(true);
    expect(purposeQuestionApplies(v)).toBe(false);
    expect(selectedAccounts(v)).toEqual(["operating", "client_funds"]);
    // Removing the last eligible industry deactivates the client-funds request.
    expect(selectedAccounts({ ...v, "le-industries": [CONSULTING] })).toEqual(["operating"]);
  });

  it("requires an explicit account choice for a qualifying industry, and a purpose otherwise", () => {
    const fintech = { ...base(), "le-industries": [FINTECH], industry: FINTECH, "le-purpose:operations": false };
    delete (fintech as Record<string, unknown>)["le-acct:client_funds"];
    expect(fields(26, fintech)["le-account-choice"]).toBeTruthy();
    expect(fields(26, { ...fintech, "le-account-choice": "operating" })["le-account-choice"]).toBeUndefined();
    expect(fields(26, { ...base(), "le-purpose:operations": false })["le-purposes"]).toBeTruthy();
  });

  it("holding companies are asked about subsidiaries; entries can come from a website or be manual", () => {
    const holding = { ...base(), "le-industries": ["Holding and investment companies"], industry: "Holding and investment companies", "le-purpose:operations": true };
    expect(fields(26, holding)["le-has-subs"]).toBeTruthy();
    const withSubs = {
      ...holding,
      "le-has-subs": "Yes",
      "le-sub-count": "2",
      "le-sub-mode:0": "website",
      "le-sub-website:0": "https://sub-one.example.com",
      "le-sub-name:0": "Sub One Ltd",
      "le-sub-country:0": "Malta",
      "le-sub-activity:0": "Operates an online marketplace for used cars.",
      "le-sub-confirmed:0": true,
      "le-sub-mode:1": "manual",
      "le-sub-name:1": "Sub Two Ltd",
      "le-sub-country:1": "Greece",
      "le-sub-activity:1": "Provides logistics services across Greece.",
    };
    expect(fields(26, withSubs)).toEqual({});
    expect(fields(26, { ...withSubs, "le-sub-confirmed:0": false })["le-sub-confirmed:0"]).toBeTruthy();
    const typed = buildTypedData(withSubs, pickers()) as Record<string, any>;
    expect(typed.applicant.subsidiaries).toHaveLength(2);
    expect(typed.applicant.subsidiaries[0].source).toBe("website");
    expect(typed.applicant.subsidiaries[1].website).toBeNull();
  });

  it("asks for per-account EUR-equivalent monthly values and keeps unknown separate from zero", () => {
    const v = { ...base(), "le-qc-in:operating": "" };
    expect(fields(26, v)["le-qc-in:operating"]).toBeTruthy();
    expect(fields(26, { ...base(), "le-qc-in:operating": "unknown" })["le-qc-in:operating"]).toBeUndefined();
    expect(fields(26, { ...base(), "le-qc-in:operating": "none" })["le-qc-in:operating"]).toBeUndefined();
  });

  it("builds the corporate Quick Check from the same predicates and never returns identity", () => {
    const values = buildCorporateQuickCheckValues({ entityType: "Private limited company", jurisdiction: "Cyprus", industries: [FINTECH], currencies: ["EUR", "CHF"], accounts: ["operating", "client_funds"] });
    expect(selectedAccounts(values)).toEqual(["operating", "client_funds"]);
    expect(selectedCurrencies(values)).toEqual(["EUR", "CHF"]);
    const providers = ["A", "B", "C", "D"].map((n) => ({ id: n, code: n, legalName: `Bank ${n}`, country: "Cyprus", approved: true, agreementSigned: true, active: true }));
    const out = runCorporateQuickCheck({ industries: [CONSULTING], currencies: ["EUR"], accounts: ["operating"], jurisdiction: "Cyprus", entityType: "Private limited company" }, providers);
    expect(JSON.stringify(out)).not.toContain("Bank A");
    expect(Object.keys(out)).toEqual(expect.arrayContaining(["noOptions", "byInstitutionType", "locations"]));
  });
});

describe("CB00 · website review (no paid vendor)", () => {
  it("blocks private and loopback addresses", () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.9", "169.254.169.254", "100.64.0.1", "::1", "fc00::1", "fe80::1"]) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
    expect(isPrivateAddress("93.184.216.34")).toBe(false);
  });

  it("builds a factual summary without padding and never invents missing facts", () => {
    const html =
      "<html><head><meta name='description' content='Acme Trading supplies industrial pumps to utilities across Europe and the Middle East.'></head><body>" +
      "<p>We sell pumps and spare parts to municipal water companies and charge a recurring maintenance subscription.</p>" +
      "<p>Accept all cookies.</p><footer>© 2024 Acme Trading Ltd. All rights reserved. Registered in Cyprus. Company number: HE123456</footer></body></html>";
    const a = analysePages([{ url: "https://acme.example.com", html }]);
    expect(a.sentenceCount).toBe(2);
    expect(a.summary).not.toMatch(/cookie/i);
    expect(a.suggestions.legalName).toBe("Acme Trading Ltd");
    expect(a.suggestions.legalForm).toBe("Private limited company");
    expect(a.suggestions.registrationNumber).toBe("HE123456");
    expect(a.sources.every((s) => s.source.startsWith("https://"))).toBe(true);
    const empty = analysePages([{ url: "https://x.example.com", html: "<html><body><p>Welcome</p></body></html>" }]);
    expect(empty.sentenceCount).toBe(0);
    expect(empty.summary).toBe("");
    expect(extractSentences("<p>Short.</p>")).toEqual([]);
    expect(legalFormFromName("Foo LLP")).toBe("Limited liability partnership (LLP)");
  });
});

describe("CB01 · entity details", () => {
  it("lets a trust proceed without a registration number and requires governing law", () => {
    const trust = { ...base(), "entity-type": "Trust", "registration-notissued": true, registration: "", "trust-governing-law": "Jersey" };
    expect(fields(28, trust)).toEqual({});
    expect(fields(28, { ...trust, "trust-governing-law": "" })["trust-governing-law"]).toBeTruthy();
  });

  it("requires a structure explanation for Other rather than assuming no shareholders", () => {
    const other = { ...base(), "entity-type": "Other", "entity-type-other": "Waqf" };
    expect(fields(28, other)["entity-type-clarification"]).toBeTruthy();
    expect(fields(28, { ...other, "entity-type-clarification": "Charitable endowment managed by appointed administrators." })).toEqual({});
  });
});

describe("CB02 · website summary and description", () => {
  it("requires confirmation for an available website and invalidates it when the URL changes", () => {
    expect(activityConfirmed(base())).toBe(true);
    const changed = { ...base(), website: "https://other.example.com" };
    expect(activityConfirmed(changed)).toBe(false);
    expect(fields(2, changed)["le-activity-confirmed"]).toBeTruthy();
    expect(fields(2, { ...base(), "le-activity-confirmed": false })["le-activity-confirmed"]).toBeTruthy();
  });

  it("accepts a manual meaningful description when the website is unavailable and rejects filler", () => {
    const v = { ...base(), "website-status": "not_applicable", website: "", "website-reason": "The entity does not trade online", "le-activity-confirmed": false };
    expect(fields(2, v)).toEqual({});
    expect(fields(2, { ...v, activity: "xxxxxxxxxxxxxxxxxxxx" }).activity).toBeTruthy();
  });

  it("keeps licensing clarification for unresolved licences and never treats a typed licence as verified", () => {
    const v = { ...base(), industry: FOREX, "le-industries": [FOREX], "licence-status": "Application in progress" };
    expect(fields(2, v)["licence-clarification"]).toBeTruthy();
    expect(fields(2, v)["licence-name"]).toBeUndefined();
    const typed = buildTypedData(
      { ...base(), industry: FOREX, "le-industries": [FOREX], "licence-name": "CIF", "licence-reference": "123/10", "licence-authority": "CySEC", "licence-jurisdiction": "Cyprus" },
      pickers()
    ) as Record<string, any>;
    expect(typed.business.permissions[0].verified).toBe(false);
  });
});

describe("CB03 · currencies and monthly activity", () => {
  const fintech = (): QuestionnaireValues => ({
    ...base(),
    industry: FINTECH,
    "le-industries": [FINTECH],
    "le-purpose:operations": false,
    "le-account-choice": "operating_client_funds",
    "le-acct:client_funds": true,
    "le-in-state:client_funds:EUR": "expected",
    "le-in-count:client_funds:EUR": "11-50",
    "le-in-amount:client_funds:EUR": "50k-200k",
    "le-in-client-desc:client_funds:EUR": "Client trading deposits from retail clients",
    "le-out-state:client_funds:EUR": "none",
  });
  const fp = (): CountryPickers => ({ ...pickers(), "le-in-countries:client_funds:EUR": ["Italy"] });

  it("saves EUR + CHF + Multicurrency and reviews actual codes only", () => {
    const v = { ...base(), "le-curr-other": ["CHF"], "le-curr-level:CHF": "preferred", "le-curr-multi": true,
      "le-in-state:operating:CHF": "none", "le-out-state:operating:CHF": "unknown" };
    expect(selectedCurrencies(v)).toEqual(["EUR", "CHF"]);
    expect(fields(3, v)).toEqual({});
    const typed = buildTypedData(v, pickers()) as Record<string, any>;
    expect(typed.requirements.bank.multicurrency).toMatchObject({ requested: true, balances: ["EUR", "CHF"] });
    expect(typed.requirements.bank.currencies.map((c: { value: string }) => c.value)).toEqual(["EUR", "CHF"]);
    expect(fields(3, { ...base(), "le-curr-multi": true })["le-currencies"]).toBeTruthy();
  });

  it("requires state, bands, countries and purposes per account / currency / direction", () => {
    const f = fields(3, { ...base(), "le-in-count:operating:EUR": "", "le-in-amount:operating:EUR": "" });
    expect(f["le-in-state:operating:EUR"]).toBeTruthy();
    const noCountries = fields(3, base(), {});
    expect(noCountries["le-in-countries:operating:EUR"]).toBeTruthy();
    expect(noCountries["le-out-countries:operating:EUR"]).toBeTruthy();
    expect(flowState({ ...base(), "le-in-count:operating:EUR": "unknown", "le-in-amount:operating:EUR": "unknown" }, "in", "operating", "EUR")).toBe("unknown");
    expect(flowState({ ...base(), "le-in-count:operating:EUR": "none", "le-in-amount:operating:EUR": "none" }, "in", "operating", "EUR")).toBe("none");
  });

  it("keeps incoming and outgoing countries/counterparties separate per account", () => {
    const v = { ...fintech(), "le-in-cp:operating:EUR": "ACME Customers GmbH", "le-out-cp:operating:EUR": "Supplier SA" };
    expect(fields(3, v, fp())).toEqual({});
    const typed = buildTypedData(v, fp()) as Record<string, any>;
    const op = typed.requirements.bank.schedules.operating;
    expect(op.incoming.byCurrency[0]).toMatchObject({ countries: ["Germany"], counterparties: "ACME Customers GmbH" });
    expect(op.outgoing.byCurrency[0]).toMatchObject({ countries: ["France"], counterparties: "Supplier SA" });
    expect(typed.requirements.bank.schedules.client_funds.incoming.byCurrency[0].clientMoneyDescription).toContain("Client trading deposits");
  });

  it("requires a meaningful client-money description and never copies operating purposes into client funds", () => {
    const v = { ...fintech(), "le-in-client-desc:client_funds:EUR": "" };
    expect(fields(3, v, fp())["le-in-client-desc:client_funds:EUR"]).toBeTruthy();
    const typed = buildTypedData(fintech(), fp()) as Record<string, any>;
    expect(typed.requirements.bank.schedules.client_funds.incoming.byCurrency[0].purposes).toEqual([]);
  });

  it("deselecting client funds removes only that account's schedules", () => {
    const off = { ...fintech(), "le-acct:client_funds": false, "le-account-choice": "operating" };
    expect(selectedAccounts(off)).toEqual(["operating"]);
    expect(fields(3, off, fp())).toEqual({});
    const typed = buildTypedData(off, fp()) as Record<string, any>;
    expect(typed.requirements.bank.schedules.client_funds).toBeUndefined();
    expect(typed.requirements.bank.schedules.operating).toBeDefined();
    expect(typed.requirements.bank.clientFunds).toBeNull();
  });

  it("underlying-client virtual IBAN and BaaS are independent, forex/gambling only, Yes/No then level", () => {
    const forex = { ...fintech(), industry: FOREX, "le-industries": [FOREX] };
    expect(underlyingClientFacilitiesApply(forex)).toBe(true);
    expect(underlyingClientFacilitiesApply(fintech())).toBe(false);
    expect(fields(3, forex, fp())["le-viban"]).toBeTruthy();
    const answered = { ...forex, "le-viban": "Yes", "le-baas": "No" };
    expect(fields(3, answered, fp())["le-viban-level"]).toBeTruthy();
    const full = { ...answered, "le-viban-level": "required", "le-viban-notes": "Needs 5,000 sub-accounts" };
    expect(fields(3, full, fp())).toEqual({});
    const typed = buildTypedData(full, fp()) as Record<string, any>;
    expect(typed.requirements.bank.underlyingClients.viban).toMatchObject({ requested: true, level: "essential", scope: "underlying_clients" });
    expect(typed.requirements.bank.underlyingClients.baas.requested).toBe(false);
    // Hidden and deactivated when the qualifying branch no longer applies.
    const gone = buildTypedData({ ...full, industry: CONSULTING, "le-industries": [CONSULTING], "le-purpose:operations": true }, fp()) as Record<string, any>;
    expect(gone.requirements.bank.underlyingClients.viban.requested).toBe(false);
  });
});

describe("CB04 · current banking and exclusions", () => {
  it("is skippable and blank means Not provided", () => {
    expect(fields(39, base())).toEqual({});
    const typed = buildTypedData(base(), pickers()) as Record<string, any>;
    expect(typed.context.existingBanking).toMatchObject({ state: "not_provided", relationships: [] });
  });

  it("collects optional rows (name + optional country) and flags a country without a name", () => {
    const v = { ...base(), "le-bank-count": "2", "le-bank-name:0": "Bank of Cyprus", "le-bank-country:0": "Cyprus", "le-bank-country:1": "Malta" };
    expect(fields(39, v)["le-bank-name:1"]).toBeTruthy();
    const ok = { ...v, "le-bank-count": "1" };
    expect(fields(39, ok)).toEqual({});
    const typed = buildTypedData(ok, pickers()) as Record<string, any>;
    expect(typed.context.existingBanking.relationships).toEqual([{ name: "Bank of Cyprus", country: "Cyprus" }]);
  });

  it("exclusions accept a name or website without a reason, are not auto-copied from current banks, and lock", () => {
    const p = { ...pickers(), "pb-exclusions": ["Example Bank", "https://other-bank.example"] };
    const v = { ...base(), "le-bank-count": "1", "le-bank-name:0": "Current Bank" };
    const typed = buildTypedData(v, p) as Record<string, any>;
    expect(typed.exclusions).toEqual(["Example Bank", "https://other-bank.example"]);
    expect(typed.exclusions).not.toContain("Current Bank");
    const locked = lockExclusions(typed);
    const edited = applyExclusionLock(locked, { ...typed, exclusions: ["Probe Bank"] });
    expect(exclusionEntriesFromTyped(edited)).toEqual(["Example Bank", "https://other-bank.example"]);
    expect(providerExcluded(["Example Bank"], { legalName: "Example Bank Ltd", code: "EXB" })).toBe(true);
  });
});

describe("CB05 · company owners, listed PLCs and partners", () => {
  it("requires full name, past birth date, nationality, residence, % and Directly/Indirectly", () => {
    const f = fields(4, { ...base(), "le-bo-name:0": "", "le-bo-dob:0": "2999-01-01", "le-bo-hold:0": "" });
    expect(f["le-bo-name:0"]).toBeTruthy();
    expect(f["le-bo-dob:0"]).toBeTruthy();
    expect(f["le-bo-hold:0"]).toBeTruthy();
    expect(fields(4, base())).toEqual({});
    const indirect = { ...base(), "le-bo-hold:0": "Indirectly", "le-bo-via:0": "Holdco Ltd (nominee)" };
    expect(fields(4, indirect)).toEqual({});
    const typed = buildTypedData(indirect, pickers()) as Record<string, any>;
    expect(typed.applicant.persons[0].intermediary).toBe("Holdco Ltd (nominee)");
    const direct = buildTypedData({ ...base(), "le-bo-via:0": "leftover" }, pickers()) as Record<string, any>;
    expect(direct.applicant.persons[0].intermediary).toBeNull();
  });

  it("listed PLC Yes hides UBO fields and does not validate hidden percentages; No restores the branch", () => {
    const plc = { ...base(), "entity-type": "Public limited company", "plc-listed": "Yes", "plc-exchange": "Cyprus Stock Exchange", "plc-ticker": "ACME", "le-bo-pct:0": "10" };
    expect(fields(4, plc)).toEqual({});
    expect(fields(4, { ...plc, "plc-ticker": "" })["plc-ticker"]).toBeTruthy();
    const typed = buildTypedData(plc, pickers()) as Record<string, any>;
    expect(typed.applicant.persons).toEqual([]);
    expect(typed.applicant.ownership.listing).toMatchObject({ exchange: "Cyprus Stock Exchange", ticker: "ACME" });
    expect(typed.applicant.uboPersonalAccount.requested).toBe(false);
    const no = { ...plc, "plc-listed": "No" };
    expect(fields(4, no)["le-bo-coverage"]).toBeTruthy();
  });

  it("offers control where percentages are unsuitable (never forces invented percentages)", () => {
    const control = { ...base(), "le-owner-control": true, "le-bo-pct:0": "", "le-bo-hold:0": "", "le-bo-basis:0": "Appointed managing director with sole signing authority" };
    expect(fields(4, control)).toEqual({});
    expect(fields(4, { ...control, "le-bo-basis:0": "" })["le-bo-basis:0"]).toBeTruthy();
    const typed = buildTypedData(control, pickers()) as Record<string, any>;
    expect(typed.applicant.persons[0].sharePercentage).toBeNull();
    expect(typed.applicant.persons[0].decisionMakingBasis).toContain("Appointed");
  });

  it("partnership and LLP collect the same owner information with the percentage route", () => {
    for (const label of ["Partnership", "Limited liability partnership (LLP)"]) {
      const v: QuestionnaireValues = {
        ...base(),
        "entity-type": label,
        "le-partner-route": "percentage",
        "le-partner-count": "1",
        "le-partner-name:0": "Nikos Ioannou",
        "le-partner-dob:0": "1975-03-03",
        "le-partner-hold:0": "Directly",
        "le-partner-pct:0": "100",
        "le-partner-res:0": "Greece",
      };
      expect(fields(4, v, { "le-partner-nat:0": ["Greece"] })).toEqual({});
      expect(fields(4, { ...v, "le-partner-name:0": "" }, { "le-partner-nat:0": ["Greece"] })["le-partner-name:0"]).toBeTruthy();
    }
  });
});

describe("CB06 · foundation, association, trust and group", () => {
  it("foundation and association use their own roles and no percentages", () => {
    const foundation: QuestionnaireValues = {
      ...base(),
      "entity-type": "Foundation",
      "le-role-count": "1",
      "le-role-role:0": "Protector / guardian",
      "le-role-name:0": "Eleni Pavlou",
      "le-role-dob:0": "1970-11-20",
      "le-role-res:0": "Cyprus",
      "nonshare-structure": "A council of three members governs the foundation.",
    };
    expect(fields(4, foundation, { "le-role-nat:0": ["Cyprus"] })).toEqual({});
    expect(fields(4, { ...foundation, "le-role-role:0": "Senior management" }, { "le-role-nat:0": ["Cyprus"] })["le-role-role:0"]).toBeTruthy();
    const association = { ...foundation, "entity-type": "Association", "le-role-role:0": "Governing committee / board" };
    expect(fields(4, association, { "le-role-nat:0": ["Cyprus"] })).toEqual({});
  });

  it("a corporate trustee can be entered and looked through to its individuals", () => {
    const trust: QuestionnaireValues = {
      ...base(),
      "entity-type": "Trust",
      "le-trust-count": "4",
      "le-trust-role:0": "Settlor",
      "le-trust-name:0": "Peter Smith",
      "le-trust-dob:0": "1960-01-02",
      "le-trust-res:0": "Jersey",
      "le-trust-role:1": "Trustee",
      "le-trust-holder:1": "entity",
      "le-trust-ename:1": "Island Trustees Ltd",
      "le-trust-ejur:1": "Jersey",
      "le-trust-role:2": "Beneficiary class",
      "le-trust-desc:2": "Children and grandchildren of the settlor",
      "le-trust-role:3": "Other control",
      "le-trust-name:3": "x",
      "le-trust-protector": "No",
    };
    // Unresolved entity: needs look-through or explanation.
    trust["le-trust-role:3"] = "Other control";
    trust["le-trust-desc:3"] = "Letter of wishes holder";
    const p = { "le-trust-nat:0": ["Jersey"] };
    expect(fields(4, trust, p)["le-trust-desc:1"]).toBeTruthy();
    const resolved: QuestionnaireValues = {
      ...trust,
      "le-trust-count": "5",
      "le-trust-role:4": "Trustee",
      "le-trust-name:4": "Anna Jones",
      "le-trust-dob:4": "1975-09-30",
      "le-trust-res:4": "Jersey",
      "le-trust-link:4": "2",
    };
    expect(fields(4, resolved, { ...p, "le-trust-nat:4": ["Jersey"] })).toEqual({});
    const typed = buildTypedData(resolved, { ...p, "le-trust-nat:4": ["Jersey"] }) as Record<string, any>;
    const holder = typed.applicant.ownership.entityHolders[0];
    expect(holder).toMatchObject({ jurisdiction: "Jersey", isUltimateNaturalPerson: false });
    expect(holder.underlyingPersonIds).toEqual(["trust-4"]);
    // Explicit protector absence and "Yes" without a Protector row.
    expect(fields(4, { ...resolved, "le-trust-protector": "Yes" }, { ...p, "le-trust-nat:4": ["Jersey"] })["le-trust-protector"]).toBeTruthy();
  });

  it("inactive group, shareholder and protector fields do not block progression or enter the record", () => {
    const v = { ...base(), group: "No", "group-name": "Old", "group-same-institution": "Yes", corporate: "No", "le-corp-count": "2" };
    expect(fields(4, v)).toEqual({});
    const typed = buildTypedData(v, pickers()) as Record<string, any>;
    expect(typed.applicant.group).toMatchObject({ member: false, name: "", sameInstitution: "" });
    expect(typed.applicant.shareholders).toEqual([]);
    const yes = buildTypedData({ ...base(), group: "Yes", "group-name": "Acme Group", "group-same-institution": "Yes", "group-same-institution-level": "required" }, pickers()) as Record<string, any>;
    expect(yes.applicant.group).toMatchObject({ name: "Acme Group", sameInstitution: "Yes", sameInstitutionLevel: "required" });
  });
});

describe("CB07A · main contact and corporate authority", () => {
  it("an officer authorised to act confirms capacity and proceeds", () => {
    expect(whoIsApplying(base())).toBe("self");
    expect(fields(27, base())).toEqual({});
    expect(fields(27, { ...base(), "representative-authority": false })["representative-authority"]).toBeTruthy();
    expect(isSelfAuthorisedCapacity("Trustee")).toBe(true);
    expect(isSelfAuthorisedCapacity("Employee")).toBe(false);
  });

  it("another representative needs accepted authority; accepted authority unlocks the same assessment", () => {
    const rep = { ...base(), "representative-role": "Employee", "representative-authority": false };
    expect(whoIsApplying(rep)).toBe("representative");
    expect(fields(27, rep)["le-authority"]).toBeTruthy();
    expect(fields(27, { ...rep, "le-authority-status": "pending" })["le-authority"]).toBeTruthy();
    expect(fields(27, { ...rep, "le-authority-status": "accepted" })).toEqual({});
    const typed = buildTypedData({ ...rep, "le-authority-status": "pending" }, pickers()) as Record<string, any>;
    expect(typed.representative).toMatchObject({ route: "corporate" });
    expect(typed.context.contact.authority).toBe(false);
  });

  it("external roles need a firm; the contact and applicant are collected once", () => {
    const rep = { ...base(), "representative-role": "External lawyer", "le-authority-status": "accepted" };
    expect(fields(27, rep)["representative-firm"]).toBeTruthy();
    expect(fields(27, { ...base(), "contact-name": "", "contact-email": "bad" })["contact-email"]).toBeTruthy();
  });

  it("uses the agreed email and authorisation wording", () => {
    const mail = corporateAuthorityEmail({
      signatoryName: "Sam Director",
      representativeName: "Jane Doe",
      capacity: "External lawyer",
      applicantName: "Acme Trading Ltd",
      link: "https://x/y",
    });
    expect(mail.subject).toBe("Authorisation request for Acme Trading Ltd");
    expect(mail.text).toBe(
      "Hello Sam Director, Jane Doe, acting as External lawyer, has asked to complete a Business Bank Account assessment for Acme Trading Ltd through SOPHIMA AI. Please review and sign the limited authorisation using this secure link: https://x/y. If you did not expect this request, you can ignore it or contact SOPHIMA."
    );
    const form = corporateAuthorityWording({ applicantName: "Acme Trading Ltd", identifier: "HE123456", jurisdiction: "Cyprus", representativeName: "Jane Doe", capacity: "External lawyer", reference: "AB12CD34" });
    expect(form).toContain("On behalf of Acme Trading Ltd, registration/reference HE123456 in Cyprus, I authorise Jane Doe, acting as External lawyer");
    expect(form).toContain("It does not authorise opening or operating accounts, transferring funds or accepting a provider's financial terms.");
    expect(corporateAuthorityWording({ applicantName: "Smith Family Trust", identifier: "T-1", jurisdiction: "Jersey", representativeName: "Jane", capacity: "Trustee", reference: "R", structure: "trust" })).toContain("On behalf of the trustees of Smith Family Trust");
  });

  it("an accepted uploaded authority never triggers a signature request; pending is not duplicated; resend is supported", () => {
    const accepted = { status: "accepted", method: "upload", clientEmail: "a@x.com", route: "corporate" };
    expect(decideAuthorityRequest(accepted, { route: "corporate", clientEmail: "signatory@x.com", method: "link" })).toBe("duplicate");
    const pending = { status: "pending", method: "link", clientEmail: "s@x.com", route: "corporate" };
    expect(decideAuthorityRequest(pending, { route: "corporate", clientEmail: "s@x.com", method: "link" })).toBe("duplicate");
    expect(decideAuthorityRequest(pending, { route: "corporate", clientEmail: "s@x.com", method: "link", resend: true })).toBe("resend");
    expect(decideAuthorityRequest({ ...pending, status: "declined" }, { route: "corporate", clientEmail: "s@x.com", method: "link" })).toBe("create");
    expect(decideAuthorityRequest({ ...pending, status: "expired" }, { route: "corporate", clientEmail: "s@x.com", method: "link", resend: true })).toBe("resend");
    expect(decideAuthorityRequest(null, { route: "corporate", clientEmail: "s@x.com", method: "link" })).toBe("create");
  });
});

describe("CB07 · onboarding, review and saving inputs", () => {
  it("requires exactly one remote preference; detailed method checkboxes are gone", () => {
    expect(fields(5, { ...base(), "le-remote": "" })["le-remote"]).toBeTruthy();
    for (const v of ["must", "preferred", "none"]) expect(fields(5, { ...base(), "le-remote": v })).toEqual({});
    expect(onboardingFromRemotePreference({ "le-remote": "must" }).methods).toHaveLength(3);
    expect(onboardingFromRemotePreference({ "le-remote": "preferred" }).methods).toEqual(["No preference"]);
  });

  it("remote preferred retains an in-person provider; remote must-have rejects in-person-only onboarding", () => {
    const inPerson = withBankOffer(fixtureProfile(provider), { onboardingMethods: ["In-person onboarding"] });
    const remoteOk = withBankOffer(fixtureProfile(provider), { onboardingMethods: ["Remote — online identity verification"] });
    const run = (pref: string, profile: Record<string, unknown>) => {
      const typed = buildTypedData({ ...base(), "le-remote": pref }, pickers()) as Record<string, unknown>;
      return evaluateMatches(typed, [provider], { p1: profile }).matches[0].status;
    };
    expect(run("preferred", inPerson)).not.toBe("unsupported");
    expect(run("must", inPerson)).toBe("unsupported");
    expect(run("must", remoteOk)).not.toBe("unsupported");
  });

  it("review carries only active answers (typed record has no inactive account, facility or listing data)", () => {
    const typed = buildTypedData(base(), pickers()) as Record<string, any>;
    expect(typed.requirements.bank.accounts.clientFunds).toBe(false);
    expect(typed.requirements.bank.clientFunds).toBeNull();
    expect(typed.applicant.ownership.listing).toBeNull();
    expect(typed.requirements.bank.remoteOnboarding).toBe("preferred");
    expect(typed.requirements.onboardingMethods ?? typed.requirements.bank.onboardingMethods).toEqual(["No preference"]);
  });

  it("validates every journey step in order", () => {
    expect(validateLegalEntityBankAll(base(), pickers())).toBeNull();
    const broken = validateLegalEntityBankAll({ ...base(), "company-name": "" }, pickers());
    expect(broken?.step).toBe(26);
  });
});

describe("CB08 · explicit provider declarations", () => {
  const snapshot = (bank: Record<string, unknown>) => ({ route: "bank", requirements: { bank: { leVersion: "le-bank-2026-11", ...bank } } });
  const eligible: { status: string; essential: boolean; conditional: boolean; evaluations: never[]; missing?: string[] } = { status: "eligible", essential: true, conditional: false, evaluations: [] };
  const viban = (level: "essential" | "preferred") =>
    snapshot({ underlyingClients: { viban: { requested: true, level }, baas: { requested: false, level: null } }, multicurrency: { requested: false } });
  const offer = (data: Record<string, unknown>) => ({ offers: [{ family: "bank", data }] });

  it("typed data feeds the matcher: Must-have virtual IBAN is essential, Good to have is preferred", () => {
    const forex = (level: string) =>
      buildTypedData(
        { ...base(), industry: FOREX, "le-industries": [FOREX], "le-purpose:operations": false, "le-acct:client_funds": true,
          "le-account-choice": "operating_client_funds", "le-viban": "Yes", "le-viban-level": level, "le-baas": "Yes", "le-baas-level": "preferred" },
        pickers()
      ) as Record<string, any>;
    expect(forex("required").requirements.bank.underlyingClients.viban.level).toBe("essential");
    expect(forex("preferred").requirements.bank.underlyingClients.viban.level).toBe("preferred");
    expect(forex("required").requirements.bank.underlyingClients.baas.level).toBe("preferred");
  });

  it("an undeclared Must-have needs clarification and is not a full match; a declared 'no' excludes", () => {
    const undeclared = applyBankProviderDeclarations(eligible, viban("essential"), offer({}));
    expect(undeclared.status).toBe("conditional");
    expect(undeclared.missing?.[0]).toMatch(/virtual IBANs/);
    const no = applyBankProviderDeclarations(eligible, viban("essential"), offer({ underlyingClients: { viban: false } }));
    expect(no.status).toBe("unsupported");
    const yes = applyBankProviderDeclarations(eligible, viban("essential"), offer({ underlyingClients: { viban: true } }));
    expect(yes.status).toBe("eligible");
  });

  it("BaaS and virtual IBANs are matched independently", () => {
    const snap = snapshot({ underlyingClients: { viban: { requested: true, level: "essential" }, baas: { requested: true, level: "essential" } } });
    const onlyViban = applyBankProviderDeclarations(eligible, snap, offer({ underlyingClients: { viban: true, baas: false } }));
    expect(onlyViban.status).toBe("unsupported");
    expect(applyBankProviderDeclarations(eligible, snap, offer({ underlyingClients: { viban: true, baas: true } })).status).toBe("eligible");
  });

  it("Good to have never changes eligibility", () => {
    for (const data of [{}, { underlyingClients: { viban: false } }, { underlyingClients: { viban: true } }]) {
      expect(applyBankProviderDeclarations(eligible, viban("preferred"), offer(data)).status).toBe("eligible");
    }
  });

  it("a dedicated company IBAN or several payment currencies is not a Multicurrency declaration", () => {
    const multi = snapshot({ underlyingClients: {}, multicurrency: { requested: true, level: "essential" } });
    expect(applyBankProviderDeclarations(eligible, multi, offer({ ibanOffered: "Yes", currencies: ["EUR", "GBP", "USD"] })).status).toBe("conditional");
    expect(applyBankProviderDeclarations(eligible, multi, offer({ multicurrency: true })).status).toBe("eligible");
    expect(applyBankProviderDeclarations(eligible, multi, offer({ multicurrency: false })).status).toBe("unsupported");
  });

  it("matches every declared industry against its provider rule; the worst applicable rule decides", () => {
    const list = (criteria as { industries: string[] }).industries;
    const accepts = (names: string[]) =>
      withBankOffer(fixtureProfile(provider), { industries: Object.fromEntries(list.map((l, i) => [i, names.includes(l) ? "yes" : "no"])) });
    const profile = accepts(["Consulting & professional services"]);
    const run = (industries: string[]) =>
      evaluateMatches(
        buildTypedData({ ...base(), industry: industries[0], "le-industries": industries }, pickers()) as Record<string, unknown>,
        [provider],
        { p1: profile }
      ).matches[0];
    expect(run([CONSULTING]).status).not.toBe("unsupported");
    expect(run([CONSULTING, FOREX]).status).toBe("unsupported");
    expect(run([FOREX, CONSULTING]).status).toBe("unsupported");
    // Legacy engine labels resolve from G08 labels (and unmapped industries stay unconfirmed, not accepted).
    expect(legacyIndustryLabel(FOREX)).toBe("Forex brokerage & CFD dealing");
    expect(legacyIndustryLabel("Money transfer and remittance")).toBe("Money transfer and remittance");
  });

  it("only the corporate bank route is affected", () => {
    const other = { route: "private", requirements: {} };
    expect(applyBankProviderDeclarations(eligible, other, undefined)).toBe(eligible);
  });

  it("operating-only support for a both-accounts request stays Partial coverage (not a full match)", () => {
    const fintech = {
      ...base(),
      industry: FINTECH,
      "le-industries": [FINTECH],
      "le-purpose:operations": false,
      "le-acct:client_funds": true,
      "le-in-state:client_funds:EUR": "none",
      "le-out-state:client_funds:EUR": "none",
    };
    const typed = buildTypedData(fintech, pickers()) as Record<string, unknown>;
    const row = evaluateMatches(typed, [provider], { p1: acceptAllIndustries(fixtureProfile(provider)) }).matches[0];
    expect(row.coverageStatus).toBe("Partial coverage");
  });
});

describe("CB08 / G05 · Admin DOCX profile", () => {
  it("exports the complete active corporate profile and omits inactive branches", () => {
    const labels = (v: QuestionnaireValues, p: CountryPickers = pickers()) =>
      fieldsFromTypedData(buildTypedData(v, p) as Record<string, unknown>).map((f) => f.label);
    const active = labels(base());
    expect(active).toEqual(expect.arrayContaining(["Natural person bo-0", "Main contact", "Currencies", "Accounts requested", "operating — EUR incoming"]));
    expect(active).not.toContain("Listing");
    expect(active.some((l) => l.startsWith("Subsidiary"))).toBe(false);
    const plc = labels({ ...base(), "entity-type": "Public limited company", "plc-listed": "Yes", "plc-exchange": "CSE", "plc-ticker": "ACME" });
    expect(plc).toContain("Listing");
    expect(plc.some((l) => l.startsWith("Natural person"))).toBe(false);
  });
});
