import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { priceBasket, type AllowanceState } from "@/lib/commercial/introduction-fees";
import {
  corporateAuthorityEmail,
  corporateAuthorityWording,
  serviceFromWordingVersion,
  serviceLabel,
  CORRESPONDENT_AUTHORITY_WORDING_VERSION,
} from "@/lib/authority/wording";
import { buildTypedData } from "@/lib/questionnaire/buildTypedData";
import {
  CO_ACCOUNT_SCOPES,
  CO_CONTACT_KEYS as K,
  CO_FLOW,
  CO_INSTITUTION_CATEGORIES,
  CO_QC_KEYS,
  CO_REGION_OPTIONS,
  CO_SERVICES,
  CO_TOOLS,
  CO_RETIRED_SERVICES,
  activeStructures,
  activeTools,
  amountBandLabel,
  clientFundsActive,
  coAuthorityMatches,
  coCurrKey,
  coCurrLevelKey,
  coSelectedCurrencies,
  coSvcKey,
  coStructKey,
  coToolKey,
  flowCountriesKey,
  flowKey,
  flowState,
  providerAcceptsInstitutionType,
  regionOverlaps,
  selectedRegionIds,
  setAccountScope,
  suggestInstitutionCategory,
  directAccessState,
  type CoUbo,
} from "@/lib/questionnaire/correspondent-config";
import { getQuestionnaireFlow, resolveDictionaryRoute } from "@/lib/questionnaire/flows";
import { correspondentSummary } from "@/lib/questionnaire/correspondent-summary";
import { highRiskUnderlying, underlyingIndustryIds, bandToNumbers } from "@/lib/questionnaire/correspondent-typed";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";
import {
  activeCorrespondentBranch,
  validateCorrespondentAll,
  validateCorrespondentFields,
} from "@/lib/questionnaire/validate-correspondent";
import { correspondentProfileFields, isCorrespondentTyped } from "@/lib/documents/correspondent-profile";
import { buildCorrespondentQuickCheckValues, runCorrespondentQuickCheck } from "@/lib/quick-check/correspondent";
import {
  applicantCorrespondentFromTyped,
  bandVsLimit,
  groupResults,
  matchCorrespondentOffering,
  matchToolsOffering,
  type ApplicantCorrespondent,
  type CorrespondentOffering,
  type ToolsOffering,
} from "@/lib/matching/correspondent-coverage";
import { evaluateMatches, fixtureProfile } from "@/lib/matching";
import { decideNewProviderAlert } from "@/lib/services/provider-alerts";
import { assertCorrespondentServerRules, CorrespondentRuleError } from "@/lib/services/correspondent-rules";
import { CORPORATE_ROUTES, requiresManualResultsRelease } from "@/lib/services/manual-review";
import { applyExclusionLock, exclusionEntriesFromTyped, lockExclusions, providerExcluded } from "@/lib/services/exclusions";
import { PB_EXCLUSIONS_PICKER } from "@/lib/questionnaire/pb-helpers";

const code = (rel: string) =>
  readFileSync(path.join(__dirname, rel), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const json = (v: unknown) => JSON.stringify(v);

/* ─── fixtures ──────────────────────────────────────────────────────────── */

function base(): { values: QuestionnaireValues; pickers: CountryPickers } {
  const values: QuestionnaireValues = {
    applicant: "institution",
    consent: true,
    // Quick Check / details
    "fi-website": "https://example-bank.test",
    "co-institution-category": "bank",
    "company-name": "Example Bank Ltd",
    incorporation: "Cyprus",
    registration: "HE123456",
    "fi-status": "Licensed / authorised",
    "co-account-scope": "operating",
    "co-client-funds": false,
    "co-client:businesses": true,
    "co-regions": ["eu", "uk"],
    "co-curr:EUR": true,
    "co-curr-level:EUR": "required",
    // contact
    "contact-name": "Ada Director",
    "contact-email": "ada@example-bank.test",
    "representative-role": "Director",
    "representative-authority": true,
    "co-privacy-ack": true,
    // profile
    "fi-regulatory": "Central Bank of Cyprus",
    "fi-reference": "LIC-001",
    // clients
    "fi-client-profile": "Payment companies serving European merchants",
    "fi-downstream": "No",
    "co-operator": "only_us",
    // services & flows
    "co-tools-need": "No",
    // compliance
    "fi-mlro": "Internal",
    "co-mlro-in-incorp": true,
    "co-mlro-in-incorp-for": "Cyprus",
    "fi-aml": "Yes",
    "fi-audit": "No",
    // existing
    "fi-reason": "Additional euro payment connectivity for our clients",
    // ownership
    "co-ownership-model": "shares",
    corporate: "No",
    group: "No",
    "co-ubos": json([
      {
        id: "u1",
        fullName: "Maria Ioannou",
        dob: "1980-04-02",
        ownership: "80",
        mode: "Directly",
        nationalities: ["Cyprus"],
        residence: "Cyprus",
        sameAsNationality: true,
      },
    ]),
  };
  // Good to have schedule: EUR operating, no activity incoming, unknown outgoing.
  values[flowKey("operating", "EUR", "in", "state")] = "none";
  values[flowKey("operating", "EUR", "out", "state")] = "unknown";
  return { values, pickers: {} };
}

function expectOk(values: QuestionnaireValues, pickers: CountryPickers, step: number) {
  expect(validateCorrespondentFields(step, values, pickers)).toBeNull();
}

describe("fixture", () => {
  it("is valid on every page", () => {
    const { values, pickers } = base();
    expect(validateCorrespondentAll(values, pickers)).toBeNull();
  });
});

/* ─── CR00 ──────────────────────────────────────────────────────────────── */

describe("CR00 Website first Quick Check", () => {
  it("needs a website or the manual-details choice; a failed lookup leaves manual controls usable", () => {
    const { values, pickers } = base();
    values["fi-website"] = "";
    expect(validateCorrespondentFields(70, values, pickers)?.fields["fi-website"]).toMatch(/manual details/);
    values[CO_QC_KEYS.manual] = true;
    values[CO_QC_KEYS.lookupStatus] = "failed";
    expectOk(values, pickers, 70);
  });

  it("scope has exactly two choices with the approved labels", () => {
    expect(CO_ACCOUNT_SCOPES.map((s) => s.label)).toEqual([
      "Operating account — own funds",
      "Operating account — own funds + dedicated client-funds account",
    ]);
    const { values, pickers } = base();
    delete values["co-account-scope"];
    delete values["co-client-funds"];
    expect(validateCorrespondentFields(70, values, pickers)?.fields["co-account-scope"]).toBeTruthy();
  });

  it("a pending licence is accepted at Quick Check but is not an active licence", () => {
    const { values, pickers } = base();
    values["fi-status"] = "Pending authorisation";
    expectOk(values, pickers, 70);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { statusActive: boolean; status: string } } };
    expect(typed.requirements.correspondent.status).toBe("Pending authorisation");
    expect(typed.requirements.correspondent.statusActive).toBe(false);
  });

  it("authorisation jurisdiction: same as incorporation by default; a different one needs a searchable country", () => {
    const { values, pickers } = base();
    values[CO_QC_KEYS.authSame] = false;
    expect(validateCorrespondentFields(70, values, pickers)?.fields[CO_QC_KEYS.authCountry]).toBeTruthy();
    values[CO_QC_KEYS.authCountry] = "Switzerland";
    expectOk(values, pickers, 70);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { authorisationJurisdiction: string } } };
    expect(typed.requirements.correspondent.authorisationJurisdiction).toBe("Switzerland");
  });

  it("the same Quick Check answers feed both modes and carry into the full typed record", () => {
    const answers = {
      category: "emi",
      jurisdiction: "Lithuania",
      status: "Licensed / authorised",
      accountScope: "operating_client_funds",
      clientTypes: ["businesses"],
      regions: ["eu"],
      currencies: ["EUR", "CHF"],
      multicurrency: true,
    };
    const { values, pickers } = buildCorrespondentQuickCheckValues(answers);
    expect(clientFundsActive(values)).toBe(true);
    expect(coSelectedCurrencies(values, pickers)).toEqual(["EUR", "CHF"]);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: Record<string, unknown> } };
    expect(typed.requirements.correspondent.institutionTypeId).toBe("emi");
    expect(typed.requirements.correspondent.clientFundsAccount).toBe(true);
  });

  it("returns only anonymous aggregates and suppresses small groups", () => {
    const providers = ["BankOne", "BankTwo", "BankThree", "PayCo", "MoneyCo"].map((n, i) => ({
      id: `p${i}`,
      code: `C${i}`,
      legalName: `${n} ${i < 3 ? "Bank" : "Payments"} Ltd`,
      country: i < 4 ? "Cyprus" : "Malta",
      approved: true,
      agreementSigned: true,
      active: true,
    }));
    const agg = runCorrespondentQuickCheck(
      { category: "bank", jurisdiction: "Cyprus", status: "Licensed / authorised", accountScope: "operating", clientTypes: ["businesses"], regions: ["eu"], currencies: ["EUR"] },
      providers
    );
    const serialised = JSON.stringify(agg);
    for (const p of providers) {
      expect(serialised).not.toContain(p.legalName);
      expect(serialised).not.toContain(p.code);
    }
    for (const n of Object.values(agg.byInstitutionType)) expect(n === "suppressed" || n >= 3).toBe(true);
    const route = code("../src/app/api/public/quick-check/route.ts");
    expect(route).toContain("runCorrespondentQuickCheck");
    expect(route).toContain('"correspondent"');
  });

  it("a narrow scope with no providers reports no options", () => {
    const agg = runCorrespondentQuickCheck(
      { category: "bank", jurisdiction: "Cyprus", status: "Licensed / authorised", accountScope: "operating", clientTypes: ["businesses"], regions: ["eu"], currencies: ["EUR"], scopeCountries: ["Atlantis"] },
      []
    );
    expect(agg.noOptions).toBe(true);
  });

  it("source: Review website, Continue with manual details, Save Quick Check, 30-day refresh, Select all / Done / Widen / Stop", () => {
    const qc = code("../src/components/questionnaire/correspondent/CorrespondentQuickCheck.tsx");
    for (const s of ["Review website", "Continue with manual details", "Save Quick Check", "Select all", "Done", "Widen search", "Stop", "RENEWAL_DAYS"]) {
      expect(qc).toContain(s);
    }
    expect(code("../src/lib/questionnaire/correspondent-config.ts")).toContain(
      "These are preliminary results. The full assessment may show fewer options, including none."
    );
  });

  it("suggests an institution category from website text only as a suggestion", () => {
    expect(suggestInstitutionCategory("An electronic money institution regulated in Lithuania")).toBe("emi");
    expect(suggestInstitutionCategory("A private bank for families")).toBe("private_bank");
    expect(suggestInstitutionCategory("We sell shoes")).toBe("");
  });
});

/* ─── CR00A ─────────────────────────────────────────────────────────────── */

describe("CR00A Main contact and authority", () => {
  it("flow: Quick Check (70) then contact (71) then Institution details (72); page 5 is retired", () => {
    const flow = getQuestionnaireFlow({ applicant: "institution" });
    expect(flow).toEqual([0, 1, 70, 71, 72, 30, 31, 32, 33, 39, 4, 40]);
    expect(flow).toEqual([...CO_FLOW]);
    expect(flow).not.toContain(5);
    expect(resolveDictionaryRoute({ applicant: "institution" })).toBe("institution");
  });

  it("a director continues on the declaration and Privacy Notice acknowledgement", () => {
    const { values, pickers } = base();
    expectOk(values, pickers, 71);
    values["representative-authority"] = false;
    expect(validateCorrespondentFields(71, values, pickers)?.fields[K.declaration]).toBeTruthy();
  });

  it("an employee needs signatory details and accepted authority", () => {
    const { values, pickers } = base();
    values["representative-role"] = "Employee";
    const r = validateCorrespondentFields(71, values, pickers)!;
    expect(r.fields[K.signatoryName]).toBeTruthy();
    expect(r.fields[K.signatoryEmail]).toBeTruthy();
    expect(r.fields["co-authority"]).toBeTruthy();
    values[K.signatoryName] = "Dina Director";
    values[K.signatoryEmail] = "dina@example-bank.test";
    for (const status of ["pending", "declined", "expired", "stale"]) {
      values[K.authorityStatus] = status;
      expect(validateCorrespondentFields(71, values, pickers)?.fields["co-authority"]).toBeTruthy();
    }
    values[K.authorityStatus] = "accepted";
    expectOk(values, pickers, 71);
  });

  it("the Privacy Notice acknowledgement is required once", () => {
    const { values, pickers } = base();
    values["co-privacy-ack"] = false;
    expect(validateCorrespondentFields(71, values, pickers)?.fields[K.privacyAck]).toBeTruthy();
  });

  it("uses the specified email subject/body and form wording", () => {
    expect(serviceFromWordingVersion(CORRESPONDENT_AUTHORITY_WORDING_VERSION)).toBe("correspondent");
    expect(serviceLabel("correspondent")).toBe("Correspondent / Payment Account");
    const mail = corporateAuthorityEmail({
      service: "correspondent",
      signatoryName: "Dina",
      representativeName: "Ada",
      capacity: "Employee",
      applicantName: "Example Bank Ltd",
      link: "https://x/y",
    });
    expect(mail.subject).toBe("Authorisation request for Example Bank Ltd");
    expect(mail.text).toBe(
      "Hello Dina, Ada, acting as Employee, has asked to complete a Correspondent / Payment Account assessment for Example Bank Ltd through SOPHIMA AI. Please review and sign the limited authorisation using this secure link: https://x/y. If you did not expect this request, you can ignore it or contact SOPHIMA."
    );
    const form = corporateAuthorityWording({
      service: "correspondent",
      applicantName: "Example Bank Ltd",
      identifier: "HE123456",
      jurisdiction: "Cyprus",
      representativeName: "Ada",
      capacity: "Employee",
      reference: "ABC12345",
    });
    expect(form).toBe(
      "On behalf of Example Bank Ltd, registration/reference HE123456 in Cyprus, I authorise Ada, acting as Employee, to provide relevant information to SOPHIMA LTD through SOPHIMA AI, communicate about assessment ABC12345 and request selected Correspondent / Payment Account and related operational tools introductions on the applicant's behalf, where requested. This authorisation covers this assessment and its related introductions only. It does not authorise opening or operating accounts, transferring funds, or accepting a provider's financial terms."
    );
  });

  it("accepted authority is bound to applicant, representative, capacity and signatory", () => {
    const { values } = base();
    values["representative-role"] = "Employee";
    values[K.signatoryName] = "Dina Director";
    values[K.signatoryEmail] = "dina@example-bank.test";
    const view = {
      status: "accepted",
      method: "link",
      service: "correspondent",
      subjectName: "Example Bank Ltd",
      subjectIdentifier: "HE123456",
      subjectJurisdiction: "Cyprus",
      representativeName: "Ada Director",
      authorityCapacity: "Employee",
      signatoryName: "Dina Director",
      signatoryEmail: "dina@example-bank.test",
    };
    expect(coAuthorityMatches(view, values)).toBe(true);
    // An accepted uploaded power of attorney opens the same assessment (no signatory binding, no second request).
    expect(coAuthorityMatches({ ...view, method: "upload", signatoryName: "x", signatoryEmail: "x" }, values)).toBe(true);
    // Material change returns to authority.
    expect(coAuthorityMatches(view, { ...values, "company-name": "Other Bank Ltd" })).toBe(false);
    expect(coAuthorityMatches(view, { ...values, [K.name]: "Someone Else" })).toBe(false);
    expect(coAuthorityMatches(view, { ...values, "representative-role": "Director" })).toBe(false);
    expect(coAuthorityMatches(view, { ...values, [K.signatoryEmail]: "other@x.test" })).toBe(false);
    expect(coAuthorityMatches({ ...view, service: "merchant" }, values)).toBe(false);
  });

  it("server gate covers the correspondent pages and the full questionnaire only", () => {
    const src = code("../src/lib/services/authority.ts");
    expect(src).toContain("assertCorrespondentAuthority");
    expect(src).toContain("correspondentAuthorityMatches");
    expect(src).toContain("CO_FULL_QUESTIONNAIRE_PAGES");
    const route = code("../src/app/api/applications/[id]/authority/route.ts");
    expect(route).toContain('"correspondent"');
  });
});

/* ─── CR01 ──────────────────────────────────────────────────────────────── */

describe("CR01 Institution category and regulatory profile", () => {
  it("offers the approved categories in order, with no duplicate CIF category", () => {
    expect(CO_INSTITUTION_CATEGORIES.map((c) => c.label)).toEqual([
      "Bank",
      "Private bank",
      "Payment institution",
      "Electronic money institution",
      "Money services business (MSB)",
      "Crypto-asset service provider (CASP)",
      "Virtual asset service provider (VASP)",
      "Investment firm / forex broker",
      "Investment Fund / Private Debt Fund",
    ]);
    expect(CO_INSTITUTION_CATEGORIES.some((c) => /cif|cyprus/i.test(c.id + c.label))).toBe(false);
  });

  it("a required dropdown with no default", () => {
    const { values, pickers } = base();
    values["co-institution-category"] = "";
    expect(validateCorrespondentFields(72, values, pickers)?.fields["co-institution-category"]).toBeTruthy();
    const steps = code("../src/components/questionnaire/correspondent/CorrespondentSteps.tsx");
    expect(steps).toContain("CO_INSTITUTION_CATEGORIES.map");
    expect(steps).not.toContain("service-card-grid");
  });

  it("Bank advances without crypto/MSB answers; a Canadian MSB activates its branch only with Canada", () => {
    const { values, pickers } = base();
    expectOk(values, pickers, 30);
    values["co-institution-category"] = "msb";
    expect(activeCorrespondentBranch(values).isMsbCanada).toBe(false);
    expectOk(values, pickers, 30);
    values.incorporation = "Canada";
    expect(activeCorrespondentBranch(values).isMsbCanada).toBe(true);
    const r = validateCorrespondentFields(30, values, pickers)!;
    expect(Object.keys(r.fields).sort()).toEqual(["msb-boc", "msb-director", "msb-office"]);
    values["msb-office"] = "No";
    values["msb-director"] = "No";
    values["msb-boc"] = "Not applied";
    expectOk(values, pickers, 30);
  });

  it("CASP and VASP activate crypto fields; MiCA only for stated EU crypto activity", () => {
    for (const category of ["casp", "vasp"]) {
      const { values, pickers } = base();
      values["co-institution-category"] = category;
      const r = validateCorrespondentFields(30, values, pickers)!;
      expect(r.fields["casp-services"]).toBeTruthy();
      expect(r.fields["casp-eu"]).toBeTruthy();
      expect(r.fields["casp-mica"]).toBeUndefined();
      values["co-casp-svc:exchange"] = true;
      values["casp-assets"] = "BTC and ETH on their native networks";
      values["casp-eu"] = "Yes";
      expect(validateCorrespondentFields(30, values, pickers)?.fields["casp-mica"]).toBeTruthy();
      values["casp-mica"] = "Application pending";
      values["casp-wallets"] = "No";
      values["casp-travel"] = "Implemented";
      values["casp-chain"] = "Implemented";
      expectOk(values, pickers, 30);
      values["casp-eu"] = "No";
      expect(activeCorrespondentBranch(values).micaApplies).toBe(false);
    }
  });

  it("changing the category removes inactive branch requirements from validation, typed data and summary", () => {
    const { values, pickers } = base();
    values["co-institution-category"] = "casp";
    values["casp-assets"] = "BTC";
    values["co-casp-svc:exchange"] = true;
    values["casp-eu"] = "Yes";
    values["casp-mica"] = "Application pending";
    values["co-institution-category"] = "bank"; // back to bank: stale branch values remain inactive history
    expectOk(values, pickers, 30);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { casp: unknown; msbCanada: unknown } } };
    expect(typed.requirements.correspondent.casp).toBeNull();
    expect(typed.requirements.correspondent.msbCanada).toBeNull();
    const profile = correspondentSummary(values, pickers).find((s) => s.step === 30)!;
    expect(profile.rows.some((r) => /MiCA|Crypto/.test(r.label))).toBe(false);
  });

  it("a pending status is never treated as an active licence; reference is optional while pending", () => {
    const { values, pickers } = base();
    values["fi-status"] = "Pending authorisation";
    values["fi-reference"] = "";
    expectOk(values, pickers, 30);
    values["fi-status"] = "Licensed / authorised";
    expect(validateCorrespondentFields(30, values, pickers)?.fields["fi-reference"]).toBeTruthy();
  });

  it("broader provider categories match only through an explicit mapping", () => {
    expect(providerAcceptsInstitutionType(["Crypto-asset service provider (CASP)"], "vasp")).toBe(true);
    expect(providerAcceptsInstitutionType(["Commercial bank"], "private_bank")).toBe(false);
    expect(providerAcceptsInstitutionType(["Commercial & private bank"], "private_bank")).toBe(true);
    expect(providerAcceptsInstitutionType(["Investment firm"], "investment_fund")).toBe(false);
    expect(providerAcceptsInstitutionType(undefined, "bank")).toBeUndefined();
  });
});

/* ─── CR02 ──────────────────────────────────────────────────────────────── */

describe("CR02 Underlying clients and regional coverage", () => {
  it("regions are required, searchable, have stable ids and never overlap", () => {
    expect(CO_REGION_OPTIONS.map((r) => r.label)).toEqual([
      "European Union (EU)",
      "Europe outside the EU and UK",
      "United Kingdom",
      "Middle East and North Africa (MENA)",
      "Sub-Saharan Africa",
      "Asia-Pacific",
      "North America",
      "Latin America and Caribbean (LATAM)",
    ]);
    expect(regionOverlaps()).toEqual([]);
    const { values, pickers } = base();
    values["co-regions"] = [];
    expect(validateCorrespondentFields(31, values, pickers)?.fields["co-regions"]).toBeTruthy();
    expect(selectedRegionIds({ "co-region:European Union": true })).toEqual(["eu"]);
  });

  it("the removed specific-countries field no longer blocks progress and is not exported", () => {
    const { values, pickers } = base();
    expect(pickers["fi-underlying-countries"]).toBeUndefined();
    expectOk(values, pickers, 31);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { underlyingCountries: string[]; broadRegions: string[] } } };
    expect(typed.requirements.correspondent.underlyingCountries).toEqual([]);
    expect(typed.requirements.correspondent.broadRegions).toEqual(["eu", "uk"]);
    const src = code("../src/components/questionnaire/correspondent/CorrespondentSteps.tsx");
    expect(src).not.toContain("Specific underlying client countries");
    expect(src).not.toContain("Broad regions");
  });

  it("nested processing and direct client access are separate; hidden explanations are inactive", () => {
    const { values, pickers } = base();
    values["fi-downstream"] = "Yes";
    expect(validateCorrespondentFields(31, values, pickers)?.fields["fi-downstream-text"]).toBeTruthy();
    values["fi-downstream"] = "No";
    values["fi-downstream-text"] = "stale";
    expectOk(values, pickers, 31);
    values["co-operator"] = "clients_direct";
    expect(validateCorrespondentFields(31, values, pickers)?.fields["co-operator-text"]).toBeTruthy();
    values["co-operator-text"] = "Clients instruct the provider through our portal under our controls";
    expectOk(values, pickers, 31);
    values["co-operator"] = "only_us";
    values["co-operator-text"] = "";
    expectOk(values, pickers, 31);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: Record<string, unknown> } };
    expect(typed.requirements.correspondent.nestedProcessingDetails).toBeNull();
    expect(typed.requirements.correspondent.directClientAccess).toBe("No");
    // API connectivity or virtual IBANs never establish direct access
    values[coSvcKey("api_connectivity")] = true;
    expect(directAccessState(values)).toBe("no");
  });

  it("unresolved access needs clarification but does not block progress; legacy answers still resolve", () => {
    const { values, pickers } = base();
    values["co-operator"] = "undetermined";
    expectOk(values, pickers, 31);
    expect(directAccessState({ "fi-access": "Yes" })).toBe("yes");
  });

  it("translates material underlying industries into shared ids with targeted clarification where ambiguous", () => {
    const { values } = base();
    values["fi-client-profile"] = "Forex brokers and online casino operators";
    expect(underlyingIndustryIds(values).inferred.sort()).toEqual(["forex_cfd", "gambling_betting"]);
    expect(highRiskUnderlying(values).sort()).toEqual(["forex_cfd", "gambling_betting"]);
    values["fi-client-profile"] = "Various clients across Europe";
    expect(underlyingIndustryIds(values).ambiguous).toBe(true);
    values["co-underlying-industries"] = ["Real estate"];
    expect(underlyingIndustryIds(values).ids).toEqual(["real_estate"]);
  });
});

/* ─── CR03 ──────────────────────────────────────────────────────────────── */

describe("CR03 Client account structures and additional services", () => {
  it("operating only hides structures and client schedules; client funds reveals them; removing it preserves operating", () => {
    const { values, pickers } = base();
    values[coStructKey("virtual_ibans")] = true;
    expect(activeStructures(values)).toEqual([]);
    setAccountScope((k, v) => (values[k] = v), "operating_client_funds");
    expect(activeStructures(values)).toEqual(["virtual_ibans"]);
    expect(validateCorrespondentFields(32, values, pickers)?.fields[flowKey("client", "EUR", "in", "state")]).toBeTruthy();
    values[flowKey("client", "EUR", "in", "state")] = "none";
    values[flowKey("client", "EUR", "out", "state")] = "none";
    expectOk(values, pickers, 32);
    setAccountScope((k, v) => (values[k] = v), "operating");
    expect(activeStructures(values)).toEqual([]);
    expect(values[flowKey("operating", "EUR", "in", "state")]).toBe("none");
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { clientFundsSchedules: unknown[]; accountStructures: string[]; operationalSchedules: unknown[] } } };
    expect(typed.requirements.correspondent.clientFundsSchedules).toEqual([]);
    expect(typed.requirements.correspondent.accountStructures).toEqual([]);
    expect(typed.requirements.correspondent.operationalSchedules).toHaveLength(1);
  });

  it("Payment clearing and settlement is removed from the route and cannot remain an active requirement", () => {
    expect((CO_SERVICES as ReadonlyArray<{ id: string }>).some((s) => s.id === "payment_clearing_settlement")).toBe(false);
    expect(CO_RETIRED_SERVICES).toContain("payment_clearing_settlement");
    const { values, pickers } = base();
    values["co-svc:payment_clearing_settlement"] = true;
    expectOk(values, pickers, 32);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { capabilities: Array<{ value: string }> } } };
    expect(typed.requirements.correspondent.capabilities.map((c) => c.value)).not.toContain("payment_clearing_settlement");
  });

  it("uses concise labels; BaaS caveat and card-issuing note are gone", () => {
    const labels = CO_SERVICES.map((s) => s.label);
    expect(labels).toContain("Card issuing for your clients");
    expect(labels).toContain("Fixed-term deposits (own funds)");
    const src = code("../src/lib/questionnaire/correspondent-config.ts");
    expect(src).not.toContain("BaaS is not synonymous");
    expect(src).not.toContain("not merchant acquiring");
    expect(CO_SERVICES[CO_SERVICES.length - 1].id).toBe("other");
  });

  it("safeguarding needs an explicit client-funds confirmation (never silently ticked)", () => {
    const { values, pickers } = base();
    values[coSvcKey("client_funds_safeguarding")] = true;
    expect(validateCorrespondentFields(32, values, pickers)?.fields["co-account-scope"]).toMatch(/Safeguarding/);
    const ui = code("../src/components/questionnaire/correspondent/ServicesFlowsStep.tsx");
    expect(ui).toContain("setAskSafeguard(true)");
    expect(ui).toContain("Yes, add the client-funds account");
    setAccountScope((k, v) => (values[k] = v), "operating_client_funds");
    values[flowKey("client", "EUR", "in", "state")] = "none";
    values[flowKey("client", "EUR", "out", "state")] = "none";
    expectOk(values, pickers, 32);
  });

  it("Forex / Gambling underlying clients keep their conditions and an optional requirements note", () => {
    const { values } = base();
    values["fi-client-profile"] = "Forex brokers";
    const ui = code("../src/components/questionnaire/correspondent/ServicesFlowsStep.tsx");
    expect(ui).toContain("co-highrisk-notes");
    expect(ui).toContain("EU / non-EU licence conditions");
    setAccountScope((k, v) => (values[k] = v), "operating_client_funds");
    values[coStructKey("virtual_ibans")] = true;
    values["co-highrisk-notes"] = "Need EU-licensed brokers only";
    const { pickers } = base();
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { highRiskUnderlying: string[]; highRiskNotes: string } } };
    expect(typed.requirements.correspondent.highRiskUnderlying).toEqual(["forex_cfd"]);
    expect(typed.requirements.correspondent.highRiskNotes).toBe("Need EU-licensed brokers only");
  });
});

/* ─── CR04 ──────────────────────────────────────────────────────────────── */

describe("CR04 Currencies, payment rails and monthly schedules", () => {
  it("CHF through Other gets its own schedule; Multicurrency adds no duplicate schedule", () => {
    const { values } = base();
    const pickers: CountryPickers = { "co-curr-other": ["CHF"] };
    values["co-curr-level:CHF"] = "preferred";
    values["co-curr-multi"] = true;
    values["co-curr-multi-level"] = "preferred";
    expect(coSelectedCurrencies(values, pickers)).toEqual(["EUR", "CHF"]);
    const r = validateCorrespondentFields(32, values, pickers)!;
    expect(r.fields[flowKey("operating", "CHF", "in", "state")]).toBeTruthy();
    expect(Object.keys(r.fields).some((k) => k.includes("MULTI"))).toBe(false);
    values[flowKey("operating", "CHF", "in", "state")] = "none";
    values[flowKey("operating", "CHF", "out", "state")] = "unknown";
    expectOk(values, pickers, 32);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { operationalSchedules: Array<{ currency: string }> } } };
    expect(typed.requirements.correspondent.operationalSchedules.map((s) => s.currency)).toEqual(["EUR", "CHF"]);
  });

  it("Multicurrency also needs the actual currencies; invented ISO codes are rejected", () => {
    const { values } = base();
    values["co-curr-multi"] = true;
    values["co-curr-multi-level"] = "required";
    expect(validateCorrespondentFields(32, values, {})?.fields["co-currencies"]).toMatch(/Multicurrency/);
    const bad: CountryPickers = { "co-curr-other": ["ZZZ"] };
    values["co-curr-level:ZZZ"] = "required";
    expect(validateCorrespondentFields(32, values, bad)?.fields["co-currencies"]).toMatch(/ZZZ/);
  });

  it("a displayed Good to have saves, passes Continue and agrees with the saved value", () => {
    const { values, pickers } = base();
    values["co-curr-level:EUR"] = "preferred";
    expectOk(values, pickers, 32);
    delete values["co-curr-level:EUR"]; // unanswered is NOT shown as Good to have by the toggle
    expect(validateCorrespondentFields(32, values, pickers)?.fields[coCurrLevelKey("EUR")]).toBeTruthy();
    const shared = code("../src/components/questionnaire/correspondent/shared.tsx");
    expect(shared).toContain('checked={value === "preferred"}');
    expect(shared).not.toContain('value !== "required"');
    const typed = buildTypedData({ ...values, "co-curr-level:EUR": "preferred" }, pickers) as {
      requirements: { correspondent: { currencies: Array<{ level: string }> } };
    };
    expect(typed.requirements.correspondent.currencies[0].level).toBe("preferred");
  });

  it("rails inherit their currency priority and apply to every selected account type", () => {
    const { values, pickers } = base();
    values["co-rail:eur_sepa"] = true;
    setAccountScope((k, v) => (values[k] = v), "operating_client_funds");
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { rails: Array<{ level: string; accounts: string[] }> } } };
    expect(typed.requirements.correspondent.rails[0].level).toBe("essential");
    expect(typed.requirements.correspondent.rails[0].accounts).toEqual(["operating", "client_funds"]);
    // a rail for an unselected currency is inactive
    values["co-rail:gbp_fps"] = true;
    const again = buildTypedData(values, pickers) as { requirements: { correspondent: { rails: unknown[] } } };
    expect(again.requirements.correspondent.rails).toHaveLength(1);
  });

  it("'Whose money will be held...' is removed from form, validation and summary", () => {
    const { values, pickers } = base();
    values["fi-fund-model"] = "";
    expectOk(values, pickers, 32);
    expect(code("../src/components/questionnaire/correspondent/ServicesFlowsStep.tsx")).not.toContain("Whose money");
    expect(JSON.stringify(correspondentSummary(values, pickers))).not.toContain("Whose money");
  });

  it("uses the specified monthly bands and currency-aware labels", () => {
    expect(amountBandLabel("Up to 50,000", "EUR")).toBe("Up to €50,000");
    expect(amountBandLabel("Over 1 million", "GBP")).toBe("Over £1,000,000");
    expect(bandToNumbers("amount", "Over 200,000 to 500,000")).toEqual({ min: 200000, max: 500000 });
    expect(bandToNumbers("count", "Over 100")).toEqual({ min: 101, max: null });
    expect(bandToNumbers("count", "1 to 10")).toEqual({ min: 1, max: 10 });
    const ui = code("../src/components/questionnaire/correspondent/shared.tsx");
    expect(ui).toContain("CO_COUNT_RANGES");
    expect(ui).toContain("Expected activity");
  });

  it("Unknown, No activity and Expected activity stay distinct; expected needs bands, countries and a purpose", () => {
    const { values } = base();
    const pickers: CountryPickers = {};
    values[flowKey("operating", "EUR", "in", "state")] = "expected";
    const r = validateCorrespondentFields(32, values, pickers)!;
    expect(Object.keys(r.fields)).toEqual(
      expect.arrayContaining([
        flowKey("operating", "EUR", "in", "amount"),
        flowKey("operating", "EUR", "in", "count"),
        flowCountriesKey("operating", "EUR", "in"),
        flowKey("operating", "EUR", "in", "purpose"),
      ])
    );
    values[flowKey("operating", "EUR", "in", "amount")] = "Over 50,000 to 200,000";
    values[flowKey("operating", "EUR", "in", "count")] = "11–50";
    values[flowKey("operating", "EUR", "in", "purpose")] = "Client collections from EU merchants";
    pickers[flowCountriesKey("operating", "EUR", "in")] = ["Germany"];
    expectOk(values, pickers, 32);
    expect(flowState(values, "operating", "EUR", "in")).toBe("expected");
    expect(flowState(values, "operating", "EUR", "out")).toBe("unknown");
    const typed = buildTypedData(values, pickers) as {
      requirements: { correspondent: { operationalSchedules: Array<{ incoming: Record<string, unknown>; outgoing: Record<string, unknown> }> } };
    };
    const sch = typed.requirements.correspondent.operationalSchedules[0];
    expect(sch.incoming).toMatchObject({ state: "expected", amountMin: 50000, amountMax: 200000, countMin: 11, countMax: 50, countries: ["Germany"] });
    expect(sch.outgoing).toMatchObject({ state: "unknown", amountMin: null });
  });

  it("inactive client-funds data cannot affect validation or matching", () => {
    const { values, pickers } = base();
    values[flowKey("client", "EUR", "in", "state")] = "expected"; // inactive: client funds off
    expectOk(values, pickers, 32);
  });
});

/* ─── CR05 ──────────────────────────────────────────────────────────────── */

describe("CR05 MLRO country shortcut", () => {
  it("the shortcut is explicit, works for both arrangements and uses the incorporation country", () => {
    for (const arrangement of ["Internal", "External"]) {
      const { values, pickers } = base();
      values["fi-mlro"] = arrangement;
      values.incorporation = "Canada";
      values["co-mlro-in-incorp-for"] = "Canada";
      expectOk(values, pickers, 33);
      const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { mlroCountry: string; mlroCountryFromIncorporation: boolean } } };
      expect(typed.requirements.correspondent.mlroCountry).toBe("Canada");
      expect(typed.requirements.correspondent.mlroCountryFromIncorporation).toBe(true);
    }
  });

  it("is never assumed; unchecking opens the selector; an incorporation change requires reconfirmation", () => {
    const { values, pickers } = base();
    values["co-mlro-in-incorp"] = false;
    values["co-mlro-in-incorp-for"] = "";
    expect(validateCorrespondentFields(33, values, pickers)?.fields["fi-mlro-country"]).toBeTruthy();
    values["fi-mlro-country"] = "Greece";
    expectOk(values, pickers, 33);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { mlroCountry: string } } };
    expect(typed.requirements.correspondent.mlroCountry).toBe("Greece");
    values["co-mlro-in-incorp"] = true;
    values["co-mlro-in-incorp-for"] = "Cyprus";
    values.incorporation = "Malta";
    expect(validateCorrespondentFields(33, values, pickers)?.fields["co-mlro-in-incorp"]).toMatch(/changed/);
    // the retained other-country answer is only an editable draft value, never the active location
    expect(values["fi-mlro-country"]).toBe("Greece");
    const ui = code("../src/components/questionnaire/correspondent/CorrespondentSteps.tsx");
    expect(ui).toContain("MLRO is based in");
  });

  it("independent review keeps the recent-year selection only for Yes; DDQ questions are gone", () => {
    const { values, pickers } = base();
    values["fi-audit"] = "Yes";
    expect(validateCorrespondentFields(33, values, pickers)?.fields["fi-audit-year"]).toBeTruthy();
    values["fi-audit-year"] = "2025";
    expectOk(values, pickers, 33);
    values["fi-audit"] = "No";
    expectOk(values, pickers, 33);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { auditYear: string | null; ddq: unknown } } };
    expect(typed.requirements.correspondent.auditYear).toBeNull();
    expect(typed.requirements.correspondent.ddq).toBeNull();
    expect(code("../src/components/questionnaire/correspondent/CorrespondentSteps.tsx")).not.toMatch(/DDQ|Wolfsberg|due diligence questionnaire/i);
  });

  it("existing relationships: provider details optional and repeatable, reason required", () => {
    const { values, pickers } = base();
    values["co-existing-providers"] = json([{ id: "a", name: "", country: "Germany", status: "" }]);
    expectOk(values, pickers, 39);
    values["fi-reason"] = "";
    expect(validateCorrespondentFields(39, values, pickers)?.fields["fi-reason"]).toBeTruthy();
  });
});

/* ─── CR06 ──────────────────────────────────────────────────────────────── */

describe("CR06 Named beneficial owners and ownership model", () => {
  const owner = (over: Partial<CoUbo> = {}): CoUbo => ({
    id: "u1",
    fullName: "Maria Ioannou",
    dob: "1980-04-02",
    ownership: "80",
    mode: "Directly",
    nationalities: ["Cyprus"],
    residence: "Cyprus",
    sameAsNationality: true,
    ...over,
  });

  it("a direct owner needs no intermediary; Indirectly reveals the optional field", () => {
    const { values, pickers } = base();
    values["co-ubos"] = json([owner()]);
    expectOk(values, pickers, 4);
    values["co-ubos"] = json([owner({ mode: "Indirectly", intermediary: "" })]);
    expectOk(values, pickers, 4);
    const ui = code("../src/components/questionnaire/correspondent/OwnershipStep.tsx");
    expect(ui).toContain('ubo.mode === "Indirectly"');
    expect(ui).toContain("Directly");
    expect(ui).not.toMatch(/nominee\?/i);
  });

  it("requires name, a valid past date of birth, mode, nationalities and residence", () => {
    const { values, pickers } = base();
    values["co-ubos"] = json([owner({ fullName: "", dob: "2999-01-01", mode: "", nationalities: [], residence: "" })]);
    const f = validateCorrespondentFields(4, values, pickers)!.fields;
    expect(f["co-ubo-u1-name"]).toBeTruthy();
    expect(f["co-ubo-u1-dob"]).toBeTruthy();
    expect(f["co-ubo-u1-mode"]).toBeTruthy();
    expect(f["co-ubo-u1-nat"]).toBeTruthy();
    expect(f["co-ubo-u1-res"]).toBeTruthy();
    values["co-ubos"] = json([owner({ fullName: "Zoë O'Neil-Smith" })]);
    expectOk(values, pickers, 4);
  });

  it("percentages cannot exceed 100% and coverage below 75% needs a meaningful clarification (no invented owners)", () => {
    const { values, pickers } = base();
    values["co-ubos"] = json([owner({ ownership: "70" }), owner({ id: "u2", fullName: "Nikos Pavlou", ownership: "40" })]);
    expect(validateCorrespondentFields(4, values, pickers)?.fields["co-ubos"]).toMatch(/100%/);
    values["co-ubos"] = json([owner({ ownership: "50" })]);
    expect(validateCorrespondentFields(4, values, pickers)?.fields["ownership-clarification"]).toBeTruthy();
    values["ownership-clarification"] = "The remaining 50% is held by a widely dispersed investor base without control";
    expectOk(values, pickers, 4);
    values["co-ubos"] = json([]);
    expectOk(values, pickers, 4); // no owners listed but a meaningful clarification given
  });

  it("corporate shareholders Yes needs name, country and %; No leaves no hidden errors or stale summary rows", () => {
    const { values, pickers } = base();
    values.corporate = "Yes";
    expect(validateCorrespondentFields(4, values, pickers)?.fields["co-corporate-shareholders"]).toBeTruthy();
    values["co-corporate-shareholders"] = json([{ id: "c1", name: "", jurisdiction: "", shareholding: "" }]);
    const f = validateCorrespondentFields(4, values, pickers)!.fields;
    expect(f["co-corp-c1-name"]).toBeTruthy();
    expect(f["co-corp-c1-jurisdiction"]).toBeTruthy();
    expect(f["co-corp-c1-pct"]).toBeTruthy();
    values["co-corporate-shareholders"] = json([{ id: "c1", name: "Holdco Ltd", jurisdiction: "Malta", shareholding: "15" }]);
    expectOk(values, pickers, 4);
    // company percentages are not added to natural-person coverage
    expect(validateCorrespondentFields(4, { ...values, "co-ubos": json([owner({ ownership: "60" })]) }, pickers)?.fields["ownership-clarification"]).toBeTruthy();
    values.corporate = "No";
    expectOk(values, pickers, 4);
    const typed = buildTypedData(values, pickers) as { applicant: { shareholders: unknown[] } };
    expect(typed.applicant.shareholders).toEqual([]);
    expect(JSON.stringify(correspondentSummary(values, pickers))).not.toContain("Holdco");
  });

  it("names and dates of birth appear in the editable summary, the typed record and the Admin profile", () => {
    const { values, pickers } = base();
    const text = JSON.stringify(correspondentSummary(values, pickers));
    expect(text).toContain("Maria Ioannou");
    expect(text).toContain("1980-04-02");
    const typed = buildTypedData(values, pickers) as Record<string, unknown> & {
      screeningSubjects: Array<{ name: string; roles: string[] }>;
    };
    expect(typed.screeningSubjects.some((s) => s.name === "Maria Ioannou" && s.roles.includes("beneficial_owner"))).toBe(true);
    expect(isCorrespondentTyped(typed)).toBe(true);
    const fields = correspondentProfileFields(typed);
    expect(fields.some((f) => f.value.includes("Maria Ioannou") && f.value.includes("1980-04-02"))).toBe(true);
    expect(fields.some((f) => /risk score/i.test(f.label + f.value))).toBe(false);
  });

  it("listed PLC uses listing identity; partnership/LLP and non-share forms use their own branches", () => {
    const { values, pickers } = base();
    values["co-ownership-model"] = "listed";
    const r = validateCorrespondentFields(4, values, pickers)!.fields;
    expect(r["co-listing-exchange"]).toBeTruthy();
    expect(r["co-listing-ticker"]).toBeTruthy();
    expect(r["ownership-clarification"]).toBeUndefined();
    values["co-listing-exchange"] = "LSE";
    values["co-listing-ticker"] = "EXPL";
    expectOk(values, pickers, 4);
    values["co-ownership-model"] = "non_share";
    values["co-ubos"] = json([owner({ role: "", ownership: "" })]);
    expect(validateCorrespondentFields(4, values, pickers)?.fields["co-ubo-u1-role"]).toBeTruthy();
    values["co-ubos"] = json([owner({ role: "Council member / trustee", ownership: "", mode: "" })]);
    expectOk(values, pickers, 4);
    const typed = buildTypedData(values, pickers) as { applicant: { persons: Array<{ ownershipPct: number | null; role: string }> } };
    expect(typed.applicant.persons[0].ownershipPct).toBeNull();
    expect(typed.applicant.persons[0].role).toBe("Council member / trustee");
  });

  it("group No deactivates group details and preferences", () => {
    const { values, pickers } = base();
    values.group = "Yes";
    values["group-name"] = "Example Group";
    values["group-same-institution"] = "Must-have";
    values["group-ubo-personal"] = "Good to have";
    let typed = buildTypedData(values, pickers) as { applicant: { group: Record<string, unknown> } };
    expect(typed.applicant.group.sameInstitution).toBe("essential");
    expect(typed.applicant.group.uboPersonalAccountLevel).toBe("preferred");
    values.group = "No";
    typed = buildTypedData(values, pickers) as { applicant: { group: Record<string, unknown> } };
    expect(typed.applicant.group).toMatchObject({ member: false, name: null, sameInstitution: null, uboPersonalAccount: null });
    expect(JSON.stringify(correspondentSummary(values, pickers))).not.toContain("Example Group");
  });
});

/* ─── CR07 ──────────────────────────────────────────────────────────────── */

describe("CR07 Contact summary and exclusions", () => {
  it("has no applicant onboarding step, remote/language/repeat-contact fields or typed onboarding requirement", () => {
    const flow = getQuestionnaireFlow({ applicant: "institution" });
    expect(flow).not.toContain(5);
    const { values, pickers } = base();
    values["onboarding-method"] = "Remote";
    values["relationship-manager-language"] = "Greek";
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: Record<string, unknown> } };
    expect(typed.requirements.correspondent.onboardingMethods).toEqual([]);
    expect(typed.requirements.correspondent.relationshipLanguage).toBeNull();
    expect(JSON.stringify(correspondentSummary(values, pickers))).not.toMatch(/onboarding|language/i);
    const steps = code("../src/components/questionnaire/correspondent/CorrespondentSteps.tsx");
    expect(steps).not.toMatch(/Onboarding preferences|preferred language/i);
  });

  it("eight numbered steps with the specified titles", () => {
    const flow = getQuestionnaireFlow({ applicant: "institution" }).filter((n) => ![0, 1, 70, 71].includes(n));
    expect(flow).toEqual([72, 30, 31, 32, 33, 39, 4, 40]);
    const titles = code("../src/lib/questionnaire/correspondent-config.ts");
    for (const t of ["Institution details", "Institution profile", "Underlying clients", "Services & flows", "Compliance", "Existing relationships", "Ownership & control"]) {
      expect(titles).toContain(t);
    }
  });

  it("review shows only active answers (inactive branches omitted)", () => {
    const { values, pickers } = base();
    const summary = correspondentSummary(values, pickers);
    const flat = JSON.stringify(summary);
    expect(flat).toContain("Main contact and authority");
    expect(flat).toContain("Example Bank Ltd");
    expect(flat).toContain("European Union (EU)");
    expect(flat).not.toContain("Client-funds account flows");
    expect(flat).not.toContain("Operational tools");
    setAccountScope((k, v) => (values[k] = v), "operating_client_funds");
    values[flowKey("client", "EUR", "in", "state")] = "none";
    values[flowKey("client", "EUR", "out", "state")] = "none";
    values["co-tools-need"] = "Yes";
    values[coToolKey("kyb")] = true;
    const next = JSON.stringify(correspondentSummary(values, pickers));
    expect(next).toContain("Client-funds account flows");
    expect(next).toContain("Business verification (KYB)");
  });

  it("exclusions: a website-only entry is accepted, the list is locked server-side at the first Check results", () => {
    const { values, pickers } = base();
    pickers[PB_EXCLUSIONS_PICKER] = ["https://www.some-bank.example/"];
    const typed = buildTypedData(values, pickers) as Record<string, unknown>;
    expect(typed.exclusions).toEqual(["https://www.some-bank.example/"]);
    const locked = lockExclusions(typed);
    const edited = applyExclusionLock(locked, { ...locked, exclusions: [] });
    expect(exclusionEntriesFromTyped(edited)).toEqual(["https://www.some-bank.example/"]);
    expect(providerExcluded(["https://www.some-bank.example/"], { legalName: "Some Bank Ltd", code: "SB1" })).toBe(true);
    const wiz = code("../src/components/QuestionnaireWizard.tsx");
    expect(wiz).toContain("Institutions to exclude (optional)");
    expect(wiz).toContain("Check results");
    expect(wiz).toContain("validateCorrespondentAll");
  });
});

/* ─── CR08 ──────────────────────────────────────────────────────────────── */

describe("CR08 Results comparison, basket and introductions", () => {
  const fresh: AllowanceState = { slots: [], freeNonBankAvailable: true };

  it("fees: any eligible non-bank is free first; non-bank/non-bank/bank = EUR0/EUR50/EUR250; bank-first still costs EUR250", () => {
    expect(priceBasket(["non_bank", "non_bank", "bank"], fresh).lines.map((l) => l.amountMinor)).toEqual([0, 5000, 25000]);
    const bankFirst = priceBasket(["bank", "non_bank", "non_bank"], fresh);
    expect(bankFirst.lines[0].amountMinor).toBe(25000);
    expect(bankFirst.lines[1].amountMinor).toBe(0);
  });

  it("tools are always free and never consume the free non-bank entitlement", () => {
    const p = priceBasket(["tools", "non_bank", "tools"], fresh);
    expect(p.lines.map((l) => l.amountMinor)).toEqual([0, 0, 0]);
    const q = priceBasket(["tools", "non_bank", "non_bank"], fresh);
    expect(q.lines.map((l) => l.amountMinor)).toEqual([0, 0, 5000]);
    expect(priceBasket(["tools"], fresh).freeNonBankRemaining).toBe(true);
  });

  it("two result groups render independently, including a tools-only result", () => {
    const rows = [
      { group: "tools" as const, status: "eligible" },
      { group: "accounts" as const, status: "unsupported" },
    ];
    const g = groupResults(rows);
    expect(g.accounts).toHaveLength(0);
    expect(g.tools).toHaveLength(1);
    expect(g.noAccountProviders).toBe(true);
    expect(g.noToolProviders).toBe(false);
    const ui = code("../src/components/applicant/ResultsFlow.tsx");
    expect(ui).toContain("Correspondent account providers");
    expect(ui).toContain("Operational tools and infrastructure providers");
    expect(ui).toContain("prev.length >= 3 ? prev"); // compare up to three
    expect(code("../src/app/api/applications/[id]/matches/route.ts")).toContain('group: klass === "tools"');
  });
});

/* ─── CR09 ──────────────────────────────────────────────────────────────── */

describe("CR09 Future provider notifications and completion", () => {
  const ok = {
    optedIn: true,
    released: true,
    matchStatus: "eligible",
    excluded: false,
    providerApproved: true,
    inScope: true,
    alreadyNotified: false,
    contactEmail: "ada@example-bank.test",
  };

  it("a newly qualifying provider produces one email; excluded, ineligible, opted-out or unreleased produce none", () => {
    expect(decideNewProviderAlert(ok).notify).toBe(true);
    expect(decideNewProviderAlert({ ...ok, excluded: true }).notify).toBe(false);
    expect(decideNewProviderAlert({ ...ok, matchStatus: "conditional" }).notify).toBe(false); // not on a grade alone
    expect(decideNewProviderAlert({ ...ok, optedIn: false }).notify).toBe(false);
    expect(decideNewProviderAlert({ ...ok, released: false }).notify).toBe(false);
    expect(decideNewProviderAlert({ ...ok, alreadyNotified: true }).notify).toBe(false);
    expect(decideNewProviderAlert({ ...ok, inScope: false }).notify).toBe(false);
  });

  it("the email is deduplicated, links to the assessment results and discloses no institution name", () => {
    const src = code("../src/lib/services/provider-alerts.ts");
    expect(src).toContain("idempotencyKey: newProviderAlertKey");
    expect(src).toContain("/applicant/results?id=");
    expect(src).toContain("Institution names stay confidential");
  });

  it("results show the opt-in with Save preference, restore the actual state and confirm only after the server saves", () => {
    const ui = code("../src/components/questionnaire/correspondent/ResultsNotification.tsx");
    expect(ui).toContain("Email me when new providers match my requirements");
    expect(ui).toContain("Save preference");
    expect(ui).toContain("data.saved !== true");
    expect(ui).toContain("match-preferences?applicationId=");
    expect(ui).toContain("useState(false)"); // unchecked by default
    expect(code("../src/components/applicant/ResultsFlow.tsx")).toContain("ResultsNotification");
  });

  it("typed values: shared ids, regulatory jurisdiction, structured fiat currencies, structures, UBO, MLRO shortcut, exclusions", () => {
    const { values, pickers } = base();
    pickers[PB_EXCLUSIONS_PICKER] = ["Acme Bank"];
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: Record<string, unknown> }; exclusions: string[] };
    const r = typed.requirements.correspondent;
    expect(r.institutionTypeId).toBe("bank");
    expect(r.underlyingRegions).toEqual(["eu", "uk"]);
    expect(r).toHaveProperty("authorisationJurisdiction");
    expect(r).toHaveProperty("multicurrency");
    expect(r).toHaveProperty("mlroCountryFromIncorporation");
    expect(typed.exclusions).toEqual(["Acme Bank"]);
  });
});

/* ─── CR10 ──────────────────────────────────────────────────────────────── */

describe("CR10 Operational tools and infrastructure", () => {
  it("only an explicit Yes reveals the tools; No deactivates the list; no timing/licensing follow-up", () => {
    expect(CO_TOOLS.map((t) => t.label)).toEqual([
      "Core banking or payments software",
      "Customer onboarding and identity verification",
      "Business verification (KYB)",
      "Compliance and monitoring tools",
      "Banking-as-a-Service (BaaS)",
    ]);
    const { values, pickers } = base();
    values[coToolKey("kyb")] = true;
    expect(activeTools(values)).toEqual([]);
    values["co-tools-need"] = "Yes";
    expect(activeTools(values)).toEqual(["kyb"]);
    values[coToolKey("kyb")] = false;
    expect(validateCorrespondentFields(32, values, pickers)?.fields["co-tools"]).toBeTruthy();
    values["co-tools-need"] = "No";
    values[coToolKey("kyb")] = true;
    expectOk(values, pickers, 32);
    const typed = buildTypedData(values, pickers) as { requirements: { correspondent: { tools: { requested: boolean } } } };
    expect(typed.requirements.correspondent.tools.requested).toBe(false);
    expect(code("../src/components/questionnaire/correspondent/ServicesFlowsStep.tsx")).not.toMatch(/timing|licensing stage/i);
  });

  const toolsApplicant = (statusActive: boolean): ApplicantCorrespondent => {
    const { values, pickers } = base();
    values["co-tools-need"] = "Yes";
    values[coToolKey("kyb")] = true;
    values[coToolKey("core_banking")] = true;
    values["fi-status"] = statusActive ? "Licensed / authorised" : "Pending authorisation";
    return applicantCorrespondentFromTyped(buildTypedData(values, pickers) as Record<string, unknown>)!;
  };
  const tool: ToolsOffering = {
    active: true,
    approved: true,
    verifiedPermission: true,
    agreementEffective: true,
    capabilities: ["kyb"],
    locations: [],
    institutionTypes: ["bank"],
    acceptsPendingApplicants: false,
  };

  it("a provider serving only one requested tool is shown with its verified subset", () => {
    const r = matchToolsOffering(toolsApplicant(true), tool);
    expect(r.status).toBe("eligible");
    expect(r.covered).toEqual(["kyb"]);
    expect(r.notCovered).toEqual(["core_banking"]);
  });

  it("pending institutions are accepted only by tools that accept applicants awaiting authorisation", () => {
    expect(matchToolsOffering(toolsApplicant(false), tool).status).toBe("unsupported");
    expect(matchToolsOffering(toolsApplicant(false), { ...tool, acceptsPendingApplicants: true }).status).toBe("eligible");
    expect(matchToolsOffering(toolsApplicant(false), { ...tool, acceptsPendingApplicants: undefined }).status).toBe("conditional");
  });

  it("a failed account requirement does not reject an otherwise appropriate tools offering; no tools requested -> no tool results", () => {
    const a = toolsApplicant(true);
    const accountOffering: CorrespondentOffering = {
      active: true,
      approved: true,
      verifiedPermission: true,
      agreementEffective: true,
      institutionTypes: ["Commercial bank"],
      acceptedStatuses: ["Licensed / authorised"],
      accounts: [],
    };
    expect(matchCorrespondentOffering(a, accountOffering).status).toBe("unsupported");
    expect(matchToolsOffering(a, tool).status).toBe("eligible");
    const none = { ...a, tools: [] };
    expect(matchToolsOffering(none, tool).status).toBe("unsupported");
  });
});

/* ─── CR11 ──────────────────────────────────────────────────────────────── */

describe("CR11 Screening and provider matching", () => {
  const approved: CorrespondentOffering = {
    active: true,
    approved: true,
    verifiedPermission: true,
    agreementEffective: true,
    institutionTypes: ["Commercial bank"],
    acceptedStatuses: ["Licensed / authorised"],
    accounts: ["operating", "client_funds"],
    limitsComplete: true,
    currencies: {
      EUR: {
        accounts: ["operating", "client_funds"],
        rails: {
          eur_sepa: { accounts: ["operating"], incoming: true, outgoing: true },
        },
        monthlyLimits: { operating: { incoming: { amount: 200_000, count: 100 }, outgoing: { amount: 200_000, count: 100 } } },
      },
    },
    underlyingClientTypes: ["businesses"],
    underlyingRegions: { supported: ["eu"], unsupported: ["north_america"], countryLevelRules: false },
    nestedProcessing: "case_by_case",
    directClientAccess: "not_accepted",
    services: { api_connectivity: true },
    structures: { pooledOmnibus: false, virtualIbans: true, safeguarding: false },
  };

  const applicant = (mutate?: (v: QuestionnaireValues, p: CountryPickers) => void): ApplicantCorrespondent => {
    const { values, pickers } = base();
    values["co-regions"] = ["eu"];
    mutate?.(values, pickers);
    return applicantCorrespondentFromTyped(buildTypedData(values, pickers) as Record<string, unknown>)!;
  };

  it("manual corporate review applies to the institution route and no automatic risk score exists", () => {
    expect((CORPORATE_ROUTES as readonly string[]).includes("institution")).toBe(true);
    expect(requiresManualResultsRelease("institution")).toBe(true);
    expect(requiresManualResultsRelease("individual")).toBe(false);
    const { values, pickers } = base();
    const typed = JSON.stringify(buildTypedData(values, pickers));
    expect(typed).not.toMatch(/riskScore|risk_score|autoClear|automaticClearance/i);
  });

  it("every complete submission is re-validated on the server before screening; drafts on any page still save", () => {
    const { values, pickers } = base();
    const good = { wizardDraft: { version: 1, page: 40, values, pickers } };
    expect(() => assertCorrespondentServerRules(good, "confirm")).not.toThrow();
    const bad = { wizardDraft: { version: 1, page: 32, values: { ...values, "co-regions": [] }, pickers } };
    expect(() => assertCorrespondentServerRules(bad, "draft")).not.toThrow();
    expect(() => assertCorrespondentServerRules(bad, "confirm")).toThrow(CorrespondentRuleError);
    expect(() => assertCorrespondentServerRules({ wizardDraft: { values: { applicant: "company" } } }, "confirm")).not.toThrow();
  });

  it("EUR/SEPA supported on only one account fails the second account when the rail is an essential requirement", () => {
    const a = applicant((v, p) => {
      setAccountScope((k, val) => (v[k] = val), "operating_client_funds");
      v["co-rail:eur_sepa"] = true;
      v["co-curr-level:EUR"] = "required";
      v[flowKey("client", "EUR", "in", "state")] = "none";
      v[flowKey("client", "EUR", "out", "state")] = "none";
      void p;
    });
    const r = matchCorrespondentOffering(a, approved);
    expect(r.status).toBe("unsupported");
    expect(r.evaluations.find((e) => e.key === "rail.eur_sepa.client_funds")?.verdict).toBe("no");
    expect(r.evaluations.find((e) => e.key === "rail.eur_sepa.operating")?.verdict).toBe("yes");
    // Good to have: the same gap only ranks
    const soft = applicant((v) => {
      setAccountScope((k, val) => (v[k] = val), "operating_client_funds");
      v["co-rail:eur_sepa"] = true;
      v["co-curr-level:EUR"] = "preferred";
      v[flowKey("client", "EUR", "in", "state")] = "none";
      v[flowKey("client", "EUR", "out", "state")] = "none";
    });
    expect(matchCorrespondentOffering(soft, approved).status).not.toBe("unsupported");
  });

  it("a monthly band crossing a provider cap needs clarification; a band above the cap fails; unknown stays unknown", () => {
    expect(bandVsLimit({ min: 50_000, max: 200_000 }, 200_000)).toBe("yes");
    expect(bandVsLimit({ min: 200_000, max: 500_000 }, 300_000)).toBe("clarify");
    expect(bandVsLimit({ min: 500_000, max: 1_000_000 }, 300_000)).toBe("no");
    expect(bandVsLimit({ min: 1_000_000, max: null }, 5_000_000)).toBe("clarify");
    expect(bandVsLimit({ min: 0, max: 50_000 }, null)).toBe("clarify");
    const crossing = applicant((v, p) => {
      v[flowKey("operating", "EUR", "in", "state")] = "expected";
      v[flowKey("operating", "EUR", "in", "amount")] = "Over 200,000 to 500,000";
      v[flowKey("operating", "EUR", "in", "count")] = "11–50";
      v[flowKey("operating", "EUR", "in", "purpose")] = "Client collections";
      p[flowCountriesKey("operating", "EUR", "in")] = ["Germany"];
    });
    const r = matchCorrespondentOffering(crossing, approved);
    expect(r.status).toBe("conditional");
    expect(r.clarifications.join(" ")).toMatch(/cross/);
    const noActivity = applicant();
    expect(matchCorrespondentOffering(noActivity, approved).evaluations.some((e) => e.key.startsWith("limit."))).toBe(false);
  });

  it("an uncertain single-payment maximum asks for a typical maximum single amount", () => {
    const withSingle: CorrespondentOffering = {
      ...approved,
      currencies: { EUR: { ...approved.currencies!.EUR, maxSingle: 100_000 } },
    };
    const r = matchCorrespondentOffering(applicant(), withSingle);
    expect(r.status).toBe("conditional");
    expect(r.clarifications.join(" ")).toMatch(/typical maximum single/);
  });

  it("a region covering unsupported or unknown countries needs targeted clarification; an unsupported region fails", () => {
    expect(matchCorrespondentOffering(applicant(), approved).evaluations.find((e) => e.key === "underlying.region.eu")?.verdict).toBe("yes");
    const countryLevel = { ...approved, underlyingRegions: { supported: ["eu"], countryLevelRules: true } };
    expect(matchCorrespondentOffering(applicant(), countryLevel).evaluations.find((e) => e.key === "underlying.region.eu")?.verdict).toBe("clarify");
    const na = applicant((v) => {
      v["co-regions"] = ["north_america"];
    });
    expect(matchCorrespondentOffering(na, approved).status).toBe("unsupported");
    const unknown = applicant((v) => {
      v["co-regions"] = ["mena"];
    });
    expect(matchCorrespondentOffering(unknown, approved).status).toBe("conditional");
  });

  it("a prohibited downstream activity excludes; nested processing and direct access are independent and separate from API / virtual IBAN", () => {
    const prohibited = { ...approved, prohibitedUnderlyingIndustries: ["gambling_betting"] };
    const gambling = applicant((v) => {
      v["fi-client-profile"] = "Online casino operators";
    });
    expect(matchCorrespondentOffering(gambling, prohibited).status).toBe("unsupported");
    const nested = applicant((v) => {
      v["fi-downstream"] = "Yes";
      v["fi-downstream-text"] = "Payment institutions in Malta and their merchants";
    });
    expect(matchCorrespondentOffering(nested, approved).evaluations.find((e) => e.key === "nested")?.verdict).toBe("clarify");
    const direct = applicant((v) => {
      v["co-operator"] = "clients_direct";
      v["co-operator-text"] = "Clients instruct through our portal";
    });
    expect(matchCorrespondentOffering(direct, approved).evaluations.find((e) => e.key === "access")?.verdict).toBe("no");
    const apiOnly = applicant((v) => {
      v[coSvcKey("api_connectivity")] = true;
    });
    expect(matchCorrespondentOffering(apiOnly, approved).evaluations.some((e) => e.key === "access")).toBe(false);
    const undetermined = applicant((v) => {
      v["co-operator"] = "undetermined";
    });
    expect(matchCorrespondentOffering(undetermined, approved).evaluations.find((e) => e.key === "access")?.verdict).toBe("clarify");
  });

  it("virtual IBANs, pooled omnibus and safeguarding are independent; a pooled account does not establish virtual allocation", () => {
    const a = applicant((v) => {
      setAccountScope((k, val) => (v[k] = val), "operating_client_funds");
      v[coStructKey("pooled_omnibus")] = true;
      v[coStructKey("virtual_ibans")] = true;
      v[coSvcKey("client_funds_safeguarding")] = true;
      v[flowKey("client", "EUR", "in", "state")] = "none";
      v[flowKey("client", "EUR", "out", "state")] = "none";
    });
    const r = matchCorrespondentOffering(a, approved);
    expect(r.evaluations.find((e) => e.key === "structure.pooled_omnibus")?.verdict).toBe("no");
    expect(r.evaluations.find((e) => e.key === "structure.virtual_ibans")?.verdict).toBe("yes");
    expect(r.evaluations.find((e) => e.key === "safeguarding")?.verdict).toBe("no");
    expect(r.evaluations.find((e) => e.key === "service.client_funds_safeguarding")).toBeUndefined();
  });

  it("non-EU Forex does not inherit EU eligibility; virtual IBANs/BaaS match industry, licence scope and product", () => {
    const policy: CorrespondentOffering = {
      ...approved,
      highRiskPolicy: { forex_cfd: { acceptsViban: true, acceptsBaas: false, licenceScope: "eu" } },
    };
    const forexEu = applicant((v) => {
      v["fi-client-profile"] = "Forex brokers";
      setAccountScope((k, val) => (v[k] = val), "operating_client_funds");
      v[coStructKey("virtual_ibans")] = true;
      v[flowKey("client", "EUR", "in", "state")] = "none";
      v[flowKey("client", "EUR", "out", "state")] = "none";
    });
    const euResult = matchCorrespondentOffering(forexEu, policy);
    expect(euResult.evaluations.find((e) => e.key === "highrisk.forex_cfd.acceptsViban.licence")?.verdict).toBe("yes");
    const forexNonEu = applicant((v) => {
      v["fi-client-profile"] = "Forex brokers";
      v.incorporation = "Canada";
      v["co-mlro-in-incorp-for"] = "Canada";
      setAccountScope((k, val) => (v[k] = val), "operating_client_funds");
      v[coStructKey("virtual_ibans")] = true;
      v[flowKey("client", "EUR", "in", "state")] = "none";
      v[flowKey("client", "EUR", "out", "state")] = "none";
    });
    expect(matchCorrespondentOffering(forexNonEu, policy).evaluations.find((e) => e.key === "highrisk.forex_cfd.acceptsViban.licence")?.verdict).toBe("no");
    const baas = applicant((v) => {
      v["fi-client-profile"] = "Forex brokers";
      v[coSvcKey("baas")] = true;
    });
    expect(matchCorrespondentOffering(baas, policy).evaluations.find((e) => e.key === "highrisk.forex_cfd.acceptsBaas")?.verdict).toBe("no");
  });

  it("a pending licence is never an active licence; unconfirmed provider facts need clarification, not a pass", () => {
    const pending = applicant((v) => {
      v["fi-status"] = "Pending authorisation";
    });
    expect(matchCorrespondentOffering(pending, approved).status).toBe("unsupported");
    expect(matchCorrespondentOffering(pending, { ...approved, acceptedStatuses: ["Licensed / authorised", "Pending authorisation"] }).evaluations.find((e) => e.key === "institution.status")?.verdict).toBe("yes");
    expect(matchCorrespondentOffering(applicant(), { ...approved, acceptedStatuses: undefined }).status).toBe("conditional");
  });

  it("only an active approved offering with verified permission and an effective agreement is matched", () => {
    for (const k of ["active", "approved", "verifiedPermission", "agreementEffective"] as const) {
      expect(matchCorrespondentOffering(applicant(), { ...approved, [k]: false }).status).toBe("unsupported");
    }
  });

  it("the engine uses a published correspondentOffering and leaves legacy results untouched otherwise", () => {
    const { values, pickers } = base();
    const typed = buildTypedData(values, pickers) as Record<string, unknown>;
    const provider = { id: "p1", code: "P1", name: "Alpha Bank", country: "Cyprus", approved: true, agreement: true, active: true, introEligible: true };
    const profile = fixtureProfile(provider);
    const without = evaluateMatches(typed, [provider], { p1: profile });
    expect(without.matches).toHaveLength(1);
    const withOffering = evaluateMatches(typed, [provider], { p1: { ...profile, correspondentOffering: { ...approved, accounts: [] } } });
    expect(withOffering.matches[0].status).toBe("unsupported");
    // the full eligible list is retained (more than three results are never capped)
    const many = Array.from({ length: 5 }, (_, i) => ({ ...provider, id: `p${i}`, code: `P${i}` }));
    const profiles = Object.fromEntries(many.map((p) => [p.id, fixtureProfile(p)]));
    expect(evaluateMatches(typed, many, profiles).matches).toHaveLength(5);
  });

  it("Admin DOCX profile carries the complete active correspondent profile", () => {
    const { values, pickers } = base();
    values["co-tools-need"] = "Yes";
    values[coToolKey("kyb")] = true;
    values[coCurrKey("GBP")] = true;
    values["co-curr-level:GBP"] = "preferred";
    values[flowKey("operating", "GBP", "in", "state")] = "none";
    values[flowKey("operating", "GBP", "out", "state")] = "none";
    const typed = buildTypedData(values, pickers) as Record<string, unknown>;
    const labels = correspondentProfileFields(typed).map((f) => f.label);
    for (const l of ["Institution category", "Regulatory status (stated, not verified)", "Underlying client regions", "Operational tools and infrastructure", "Operating account GBP"]) {
      expect(labels).toContain(l);
    }
    expect(code("../src/lib/documents/docx-profile.ts")).toContain("correspondentProfileFields");
  });
});
