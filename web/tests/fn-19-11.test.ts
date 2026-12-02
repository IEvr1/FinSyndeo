import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { priceBasket, type AllowanceState } from "@/lib/commercial/introduction-fees";
import {
  corporateAuthorityEmail,
  corporateAuthorityWording,
  serviceFromWordingVersion,
  serviceLabel,
  FINANCING_AUTHORITY_WORDING_VERSION,
} from "@/lib/authority/wording";
import { buildTypedData } from "@/lib/questionnaire/buildTypedData";
import { getQuestionnaireFlow } from "@/lib/questionnaire/flows";
import {
  FINANCE_ENTITY_TYPES,
  FINANCE_FLOW_PAGES,
  FINANCE_PURPOSES,
  FINANCE_QC_PURPOSES,
  FINANCE_SCOPE_MESSAGE,
  auditYearKey,
  canonicalFinanceEntityType,
  completedFinancialYears,
  facilityKey,
  financePurposeKey,
  isFinanceEntityTypeAllowed,
  isMeaningfulNarrative,
  refinanceTargetKey,
} from "@/lib/questionnaire/financing-config";
import {
  activeAuditedYears,
  activeFinanceFacilities,
  currencyChoiceError,
  financeAuthorityMatches,
  financeNeedsAuthorityRoute,
  formatThousands,
  isOfficerCapacity,
  normaliseFinanceCapacity,
  resolveFinanceCurrency,
  unformatAmount,
} from "@/lib/questionnaire/financing-helpers";
import {
  validateFinancingAll,
  validateFinancingBanking,
  validateFinancingBusinessStep,
  validateFinancingContact,
  validateFinancingEntityStep,
  validateFinancingFields,
  validateFinancingLanguage,
  validateFinancingNeed,
  validateFinancingOwnership,
  validateFinancingProject,
  validateFinancingQuickCheck,
  validateFinancingSecurity,
} from "@/lib/questionnaire/validate-financing";
import { stepTitleForRoute } from "@/lib/questionnaire/step-meta";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";
import { financingProfileFields } from "@/lib/documents/financing-profile";
import { fieldsFromTypedData } from "@/lib/documents/docx-profile";
import { buildFinancingQuickCheckTypedData, runFinancingQuickCheck } from "@/lib/quick-check/financing";
import { evaluateAuditedYears } from "@/lib/matching/contract/financing";
import {
  applicantFinancingFromTyped,
  matchAllFinancingOfferings,
  matchFinancingOffering,
  type ApplicantFinancing,
  type FinancingOffering,
  type FinancingProduct,
} from "@/lib/matching/financing-offering";
import { FinancingRuleError, assertFinancingServerRules, financingMaterialChanged } from "@/lib/services/financing-rules";
import { applyExclusionLock, lockExclusions } from "@/lib/services/exclusions";
import { applicantReviewMessage } from "@/lib/services/manual-review";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

const COMPANY = FINANCE_ENTITY_TYPES[0];
const PARTNERSHIP = FINANCE_ENTITY_TYPES[1];
const LLP = FINANCE_ENTITY_TYPES[2];

function persons(rows: Array<Record<string, unknown>>): string {
  return JSON.stringify(rows);
}

const PERSON = {
  id: "p1",
  fullName: "Nikos Georgiou",
  dob: "1980-05-05",
  ownership: "100",
  holding: "Directly",
  nationalities: ["Cyprus"],
  residence: "Cyprus",
};

function base(overrides: QuestionnaireValues = {}): QuestionnaireValues {
  return {
    applicant: "company",
    "account-type": "financing",
    consent: true,
    "company-name": "Aegean Marine Ltd",
    "entity-type": COMPANY,
    incorporation: "Cyprus",
    "incorporation-date": "2015-04-01",
    registration: "HE123456",
    "contact-name": "Anna Papas",
    "contact-email": "anna@example.com",
    "representative-role": "Director",
    "representative-authority": true,
    "finance-privacy-ack": true,
    "website-status": "not_applicable",
    activity: "We charter dry bulk vessels to commodity traders under annual freight contracts.",
    offices: "incorporation_country",
    employees: "12",
    "finance-purpose": "working_capital",
    "finance-amount": "250000",
    "finance-currency": "EUR",
    "finance-use": "Fund supplier payments while customer invoices are outstanding",
    "finance-timeline": "within_1_3_months",
    "finance-term": "3",
    "finance-stage": "Early stage",
    "finance-revenue-status": "Generating revenue",
    "finance-report-currency": "EUR",
    "finance-audited": "No",
    "finance-existing": "No",
    "finance-security": "No",
    group: "No",
    corporate: "No",
    "finance-persons": persons([PERSON]),
    ...overrides,
  };
}

const PICKERS: CountryPickers = { "finance-industries": ["shipping_logistics"] };

function ok(r: { fields: Record<string, string> } | null) {
  expect(r).toBeNull();
}
function bad(r: { fields: Record<string, string> } | null, key: string) {
  expect(r?.fields[key]).toBeTruthy();
}

/* ─── flow / meta ──────────────────────────────────────────────────────── */

describe("Financing journey", () => {
  it("opens with Quick Check, contact and authority, then entity details and the questionnaire", () => {
    expect(getQuestionnaireFlow(base())).toEqual([0, 1, 64, 65, 66, 2, 12, 13, 14, 39, 4, 5, 40]);
    expect(FINANCE_FLOW_PAGES[0]).toBe(64);
    expect(stepTitleForRoute(64, false, "company", "financing")).toBe("Quick Check");
    expect(stepTitleForRoute(65, false, "company", "financing")).toBe("Contact and authority");
    expect(stepTitleForRoute(14, false, "company", "financing")).toBe("Financing and security");
    expect(stepTitleForRoute(13, false, "company", "financing")).toBe("Business and project");
    expect(stepTitleForRoute(5, false, "company", "financing")).toBe("Relationship language");
  });

  it("a complete valid case passes every active page", () => {
    expect(validateFinancingAll(base(), PICKERS)).toBeNull();
  });
});

/* ─── FN00 ─────────────────────────────────────────────────────────────── */

describe("FN00 Quick Check", () => {
  it("omits Other from Quick Check purposes but keeps it in the full assessment", () => {
    expect((FINANCE_QC_PURPOSES as ReadonlyArray<{ key: string }>).some((p) => p.key === "other")).toBe(false);
    expect(FINANCE_PURPOSES.some((p) => p.key === "other")).toBe(true);
    bad(validateFinancingQuickCheck(base({ "finance-purpose": "other" }), PICKERS), "finance-purpose");
  });

  it("accepts website-less manual entry and the same keys the full questionnaire reads", () => {
    ok(validateFinancingQuickCheck(base({ "website-status": "not_applicable" }), PICKERS));
    // Multiple industries carry over unchanged.
    const multi: CountryPickers = { "finance-industries": ["shipping_logistics", "energy_utilities"] };
    ok(validateFinancingQuickCheck(base(), multi));
    const typed = buildTypedData(base(), multi) as { business: { industries: string[] }; requirements: { finance: Record<string, unknown> } };
    expect(typed.business.industries).toEqual(["shipping_logistics", "energy_utilities"]);
    expect(typed.requirements.finance.purpose).toBe("working_capital");
    expect(typed.requirements.finance.amount).toBe(250000);
    expect(typed.requirements.finance.financingCurrency).toBe("EUR");
  });

  it("Project finance offers several preliminary structures; the full form must still choose one", () => {
    const qc = base({ "finance-purpose": "project_finance" });
    bad(validateFinancingQuickCheck(qc, PICKERS), "finance-qc-structures");
    const withStructs: CountryPickers = { ...PICKERS, "finance-qc-structures": ["Debt financing", "Debt and equity financing"] };
    ok(validateFinancingQuickCheck(qc, withStructs));
    // No silent first choice: the full form needs an explicit primary structure or Open to discussion.
    const full = base({ "finance-purpose": "project_finance", "finance-stage": "Planning", "finance-project-country": "Greece" });
    bad(validateFinancingProject(full), "finance-structure");
    ok(validateFinancingProject({ ...full, "finance-structure": "Open to discussion" }));
    const typed = buildTypedData({ ...full, "finance-structure": "Debt and equity financing" }, withStructs) as {
      requirements: { finance: { structure: string; structurePreliminary: string[] } };
    };
    expect(typed.requirements.finance.structure).toBe("Debt and equity financing");
    expect(typed.requirements.finance.structurePreliminary).toEqual(["Debt financing", "Debt and equity financing"]);
  });

  it("manual and AI-guided Quick Check share one answer schema; results are anonymous aggregates", () => {
    const src = read("src/components/questionnaire/financing/FinancingQuickCheck.tsx");
    expect(src).toContain("Review website");
    expect(src).toContain("Continue without a website");
    expect(src).toContain("Save Quick Check");
    expect(src).toContain("Select all");
    expect(src).toContain("Done");
    expect(src).toContain("Widen search");
    expect(src).toContain("FINANCE_QC_NOTICE");
    const config = read("src/lib/questionnaire/financing-config.ts");
    expect(config).toContain("These are preliminary results. The full assessment may show fewer options, including none.");
    const agg = runFinancingQuickCheck({ jurisdiction: "Cyprus", entityType: COMPANY, purpose: "working_capital", amount: 1000, currency: "EUR" }, []);
    expect(agg.noOptions).toBe(true);
    expect(JSON.stringify(agg)).not.toMatch(/providerId|legalName/);
    const typed = buildFinancingQuickCheckTypedData({ purpose: "maritime_vessel_finance", amount: 5, currency: "EUR" });
    expect(JSON.stringify(typed)).toContain("Quick Check");
  });

  it("refreshes after 30 days", () => {
    expect(read("src/lib/questionnaire/financing-config.ts")).toContain("FINANCE_QC_REFRESH_DAYS = 30");
    expect(read("src/components/questionnaire/financing/FinancingQuickCheck.tsx")).toContain("refreshDate");
  });
});

/* ─── FN00A ────────────────────────────────────────────────────────────── */

describe("FN00A contact and authority", () => {
  it("an authorised director continues on the declaration plus the Privacy Notice", () => {
    ok(validateFinancingContact(base()));
    bad(validateFinancingContact(base({ "representative-authority": false })), "representative-authority");
    bad(validateFinancingContact(base({ "finance-privacy-ack": false })), "finance-privacy-ack");
  });

  it("an authorised partner/member follows the entity-appropriate check", () => {
    const p = base({ "entity-type": PARTNERSHIP, "representative-role": "Partner / member" });
    expect(isOfficerCapacity(p)).toBe(true);
    ok(validateFinancingContact(p));
    // A director of a partnership/LLP is not the appropriate officer; accepted authority is needed.
    const wrong = base({ "entity-type": LLP, "representative-role": "Director" });
    expect(isOfficerCapacity(wrong)).toBe(false);
    expect(financeNeedsAuthorityRoute(wrong)).toBe(true);
    // A partner/member is not an officer of a private limited company.
    expect(isOfficerCapacity(base({ "representative-role": "Partner / member" }))).toBe(false);
  });

  it("an employee needs accepted authority and the signatory; accepted survives Back and reload", () => {
    const e = base({ "representative-role": "Employee", "representative-authority": false });
    const r = validateFinancingContact(e);
    bad(r, "finance-signatory-name");
    bad(r, "finance-authority");
    const accepted = {
      ...e,
      "finance-signatory-name": "Maria Director",
      "finance-signatory-email": "maria@example.com",
      "finance-authority-status": "accepted",
    };
    ok(validateFinancingContact(accepted));
    // Back and reload keep the same value because it is read from the server and stored with the draft.
    expect(validateFinancingContact({ ...accepted })).toBeNull();
    // An expired or pending request never unlocks.
    for (const s of ["expired", "pending", "declined", "stale"]) {
      bad(validateFinancingContact({ ...accepted, "finance-authority-status": s }), "finance-authority");
    }
  });

  it("binds authority to the entity, representative, capacity and signatory", () => {
    const values = base({
      "representative-role": "Employee",
      "finance-signatory-name": "Maria Director",
      "finance-signatory-email": "maria@example.com",
    });
    const view = {
      status: "accepted",
      method: "link",
      service: "financing",
      subjectName: "Aegean Marine Ltd",
      subjectIdentifier: "HE123456",
      subjectJurisdiction: "Cyprus",
      representativeName: "Anna Papas",
      authorityCapacity: "Employee",
      signatoryName: "Maria Director",
      signatoryEmail: "maria@example.com",
    };
    expect(financeAuthorityMatches(view, values)).toBe(true);
    expect(financeAuthorityMatches(view, { ...values, "company-name": "Other Ltd" })).toBe(false);
    expect(financeAuthorityMatches(view, { ...values, "contact-name": "Someone Else" })).toBe(false);
    expect(financeAuthorityMatches(view, { ...values, "representative-role": "External lawyer" })).toBe(false);
    expect(financeAuthorityMatches(view, { ...values, "finance-signatory-email": "other@example.com" })).toBe(false);
    // Another service's authority never covers financing.
    expect(financeAuthorityMatches({ ...view, service: "merchant" }, values)).toBe(false);
    // An accepted upload is not tied to the signatory.
    expect(financeAuthorityMatches({ ...view, method: "upload", signatoryName: "x" }, values)).toBe(true);
  });

  it("uses the specified email and authorisation wording", () => {
    expect(serviceFromWordingVersion(FINANCING_AUTHORITY_WORDING_VERSION)).toBe("financing");
    expect(serviceLabel("financing")).toBe("Financing");
    const mail = corporateAuthorityEmail({
      service: "financing",
      signatoryName: "Maria",
      representativeName: "Anna",
      capacity: "Employee",
      applicantName: "Aegean Marine Ltd",
      link: "https://x.test/authority/abc",
    });
    expect(mail.subject).toBe("Authorisation request for Aegean Marine Ltd");
    expect(mail.text).toBe(
      "Hello Maria, Anna, acting as Employee, has asked to complete a Financing assessment for Aegean Marine Ltd through SOPHIMA AI. Please review and sign the limited authorisation using this secure link: https://x.test/authority/abc. If you did not expect this request, you can ignore it or contact SOPHIMA."
    );
    const wording = corporateAuthorityWording({
      service: "financing",
      applicantName: "Aegean Marine Ltd",
      identifier: "HE123456",
      jurisdiction: "Cyprus",
      representativeName: "Anna",
      capacity: "Employee",
      reference: "ABCD1234",
    });
    expect(wording).toContain("On behalf of Aegean Marine Ltd, registration/reference HE123456 in Cyprus, I authorise Anna, acting as Employee");
    expect(wording).toContain("communicate about Financing assessment ABCD1234 and request selected financing introductions");
    expect(wording).toContain("It does not authorise borrowing, granting security, transferring funds or accepting a provider's terms.");
  });

  it("normalises legacy capacity labels", () => {
    expect(normaliseFinanceCapacity("Partner").capacity).toBe("Partner / member");
    expect(normaliseFinanceCapacity("Chief of everything")).toEqual({ capacity: "Other", other: "Chief of everything" });
  });
});

/* ─── FN01 ─────────────────────────────────────────────────────────────── */

describe("FN01 entity scope", () => {
  it("offers only Private limited company, Partnership and LLP", () => {
    expect([...FINANCE_ENTITY_TYPES]).toEqual([
      "Private limited company (Ltd / LLC or equivalent)",
      "Partnership",
      "Limited liability partnership (LLP)",
    ]);
    for (const t of ["Public limited company (PLC or equivalent)", "Association", "Foundation", "Trust", "Other"]) {
      expect(isFinanceEntityTypeAllowed(t)).toBe(false);
    }
  });

  it("accepts legacy private-company labels through one canonical id", () => {
    for (const t of ["Private limited company", "Ltd", "LLC", "Limited company", "Private limited company (Ltd)"]) {
      expect(canonicalFinanceEntityType(t)).toBe(COMPANY);
    }
    expect(canonicalFinanceEntityType("Limited liability partnership")).toBe(LLP);
    const typed = buildTypedData(base({ "entity-type": "Ltd" }), PICKERS) as { applicant: { entityType: string; legalFormId: string } };
    expect(typed.applicant.entityType).toBe(COMPANY);
    expect(typed.applicant.legalFormId).toBe("private_limited_company");
  });

  it("blocks unsupported types in validation and on the server, including restored drafts", () => {
    bad(validateFinancingEntityStep(base({ "entity-type": "Trust" })), "entity-type");
    expect(validateFinancingEntityStep(base({ "entity-type": "Trust" }))?.fields["entity-type"]).toBe(FINANCE_SCOPE_MESSAGE);
    const draft = (page: number, et: string) => ({
      wizardDraft: { page, values: base({ "entity-type": et }), pickers: PICKERS },
    });
    // The unsupported draft is preserved while it sits on Entity details or earlier...
    expect(() => assertFinancingServerRules(draft(66, "Trust"), "draft")).not.toThrow();
    expect(() => assertFinancingServerRules(draft(64, "Association"), "draft")).not.toThrow();
    // ...but cannot proceed, be restored onto later pages, or be confirmed.
    expect(() => assertFinancingServerRules(draft(2, "Public limited company (PLC or equivalent)"), "draft")).toThrow(FinancingRuleError);
    expect(() => assertFinancingServerRules(draft(40, "Foundation"), "draft")).toThrow(FinancingRuleError);
    expect(() => assertFinancingServerRules(draft(66, "Other"), "confirm")).toThrow(FinancingRuleError);
    // A direct full-record request with a legal form outside scope is refused.
    const record = { context: { fieldValues: base({ "entity-type": "Trust" }), countryPickers: PICKERS } };
    expect(() => assertFinancingServerRules(record, "draft")).toThrow(FinancingRuleError);
    // The three approved types may complete.
    for (const t of [COMPANY, PARTNERSHIP, LLP]) {
      const v = base({
        "entity-type": t,
        "finance-fixed-interests": "Yes",
        "representative-role": t === COMPANY ? "Director" : "Partner / member",
      });
      expect(() => assertFinancingServerRules({ context: { fieldValues: v, countryPickers: PICKERS } }, "confirm")).not.toThrow();
    }
  });

  it("other routes keep their scope and the removed referral questions are absent", () => {
    expect(isFinanceEntityTypeAllowed("Association")).toBe(false);
    // The shared merchant/bank lists are untouched.
    expect(read("src/lib/questionnaire/merchant-config.ts")).toContain("Association");
    const src = read("src/components/questionnaire/financing/FinancingSteps.tsx") + read("src/components/questionnaire/financing/FinancingContactStep.tsx");
    expect(src).not.toMatch(/Change applicant type/);
    expect(src).not.toMatch(/payment agent|corporate services/i);
  });
});

/* ─── FN02 ─────────────────────────────────────────────────────────────── */

describe("FN02 business and licensing", () => {
  it("one letter without a usable website fails; a meaningful description passes", () => {
    bad(validateFinancingBusinessStep(base({ activity: "x" }), PICKERS), "activity");
    bad(validateFinancingBusinessStep(base({ activity: "   " }), PICKERS), "activity");
    bad(validateFinancingBusinessStep(base({ activity: "n/a" }), PICKERS), "activity");
    ok(validateFinancingBusinessStep(base(), PICKERS));
  });

  it("requires a valid URL when the website is available and a re-review when it changes", () => {
    bad(validateFinancingBusinessStep(base({ "website-status": "available", website: "nope" }), PICKERS), "website");
    ok(validateFinancingBusinessStep(base({ "website-status": "available", website: "https://aegean.example.com" }), PICKERS));
    const changed = base({
      "website-status": "available",
      website: "https://new.example.com",
      "finance-activity-confirmed-for": "https://aegean.example.com",
    });
    bad(validateFinancingBusinessStep(changed, PICKERS), "activity");
  });

  it("uses the shared catalogue (multiple industries, no Other) and licensing rules; inactive fields never block", () => {
    bad(validateFinancingBusinessStep(base(), {}), "finance-industries");
    ok(validateFinancingBusinessStep(base({ licence: "Yes", "licence-name": "" }), PICKERS)); // no licence mode for shipping
    // A licence-required activity needs the four facts.
    const fx = validateFinancingBusinessStep(base(), { "finance-industries": ["forex_cfd"] });
    bad(fx, "licence-name");
    bad(fx, "licence-jurisdiction");
    ok(
      validateFinancingBusinessStep(
        base({ "licence-name": "CIF", "licence-number": "123", "licence-authority": "CySEC", "licence-jurisdiction": "Cyprus" }),
        { "finance-industries": ["forex_cfd"] }
      )
    );
    expect(read("src/components/questionnaire/financing/FinancingSteps.tsx")).not.toMatch(/INDUSTRY_OTHER|industry-other/);
  });

  it("no physical offices does not demand an office country", () => {
    ok(validateFinancingBusinessStep(base({ offices: "no_physical_offices" }), PICKERS));
    bad(validateFinancingBusinessStep(base({ offices: "other_countries" }), PICKERS), "operating-countries");
  });

  it("stores the shipping industry separately from the maritime financing request", () => {
    const typed = buildTypedData(base({ "finance-purpose": "working_capital" }), PICKERS) as {
      business: { industries: string[] };
      requirements: { finance: { purpose: string } };
    };
    expect(typed.business.industries).toContain("shipping_logistics");
    expect(typed.requirements.finance.purpose).toBe("working_capital");
    const maritime = buildTypedData(base({ "finance-purpose": "maritime_vessel_finance" }), { "finance-industries": ["agriculture_food"] }) as {
      business: { industries: string[] };
      requirements: { finance: { purpose: string } };
    };
    expect(maritime.business.industries).toEqual(["agriculture_food"]);
    expect(maritime.requirements.finance.purpose).toBe("maritime_vessel_finance");
  });
});

/* ─── FN03 ─────────────────────────────────────────────────────────────── */

describe("FN03 financing purpose", () => {
  it("offers the full choice list with a distinct Maritime / vessel finance and one Project finance", () => {
    expect(FINANCE_PURPOSES.map((p) => p.label)).toEqual([
      "Working capital",
      "Business expansion",
      "Equipment or asset purchase",
      "Property acquisition or development",
      "Project finance",
      "Maritime / vessel finance",
      "Trade or inventory finance",
      "Refinancing",
      "Business acquisition",
      "Other",
    ]);
    expect(FINANCE_PURPOSES.filter((p) => p.label === "Project finance")).toHaveLength(1);
    expect(financePurposeKey("Shipping finance")).toBe("maritime_vessel_finance");
  });

  it("requires one primary purpose; Other needs an explanation and never confirms a match alone", () => {
    bad(validateFinancingNeed(base({ "finance-purpose": "" })), "finance-purpose");
    bad(validateFinancingNeed(base({ "finance-purpose": "other" })), "finance-other-text");
    ok(validateFinancingNeed(base({ "finance-purpose": "other", "finance-other-text": "Bridge financing for a licence renewal fee" })));
    const typed = buildTypedData(
      base({ "finance-purpose": "other", "finance-other-text": "Bridge financing for a licence renewal fee" }),
      PICKERS
    ) as { requirements: { finance: { capabilities: unknown[]; otherCapability: string } } };
    expect(typed.requirements.finance.otherCapability).toContain("Bridge");
    expect(typed.requirements.finance.capabilities).toEqual([]);
  });

  it("a saved maritime request keeps the shared key; a generic/project/equipment provider is not a confirmed maritime solution", () => {
    const typed = buildTypedData(base({ "finance-purpose": "maritime_vessel_finance" }), PICKERS) as {
      requirements: { finance: { purpose: string; purposeLabel: string } };
    };
    expect(typed.requirements.finance.purpose).toBe("maritime_vessel_finance");
    expect(typed.requirements.finance.purposeLabel).toBe("Maritime / vessel finance");
    const applicant = applicantFinancingFromTyped(typed as unknown as Record<string, unknown>);
    const generic = offering("generic", [product({ id: "g", purposes: ["working_capital", "project_finance", "equipment_asset_purchase"] })]);
    const m = matchFinancingOffering(generic, applicant);
    expect(m.status).toBe("unsupported");
    expect(m.maritimeConfirmed).toBe(false);
  });
});

/* ─── FN04 ─────────────────────────────────────────────────────────────── */

describe("FN04 amount, use, timing and repayment", () => {
  it("requires a positive finite amount", () => {
    for (const v of ["", "0", "-5", "abc", "Infinity"]) bad(validateFinancingNeed(base({ "finance-amount": v })), "finance-amount");
    ok(validateFinancingNeed(base({ "finance-amount": "1500000.50" })));
    expect(formatThousands("1234567.5")).toBe("1,234,567.5");
    expect(unformatAmount("1,234,567.50")).toBe("1234567.50");
  });

  it("offers EUR, GBP, USD and Other with an actual structured ISO code", () => {
    expect(resolveFinanceCurrency("EUR", "")).toBe("EUR");
    expect(resolveFinanceCurrency("Other", "chf")).toBe("CHF");
    expect(resolveFinanceCurrency("Other", "ZZZ")).toBe("");
    expect(resolveFinanceCurrency("CHF", "")).toBe("");
    bad(validateFinancingNeed(base({ "finance-currency": "Other" })), "finance-currency");
    bad(validateFinancingNeed(base({ "finance-currency": "Other", "finance-currency-other": "ZZZ" })), "finance-currency");
    ok(validateFinancingNeed(base({ "finance-currency": "Other", "finance-currency-other": "CHF" })));
    expect(currencyChoiceError("Other", "BTC", "x")).toMatch(/not a valid ISO/);
    const typed = buildTypedData(base({ "finance-currency": "Other", "finance-currency-other": "CHF" }), PICKERS) as {
      requirements: { finance: { financingCurrency: string; reportingCurrency: string } };
    };
    // Financing currency is separate from the reporting currency.
    expect(typed.requirements.finance.financingCurrency).toBe("CHF");
    expect(typed.requirements.finance.reportingCurrency).toBe("EUR");
  });

  it("rejects one-letter, whitespace and filler use-of-funds without applying length checks to names", () => {
    for (const v of ["a", "   ", "n/a", "xxxxxxxxxx", "123456789012"]) bad(validateFinancingNeed(base({ "finance-use": v })), "finance-use");
    expect(isMeaningfulNarrative("purchasing a cargo vessel for contracted freight services")).toBe(true);
    ok(validateFinancingEntityStep(base({ "company-name": "Li" }))); // legitimate short name
    expect(read("src/lib/questionnaire/financing-config.ts")).toContain("purchasing a cargo vessel for contracted freight services");
  });

  it("only On a specific date reveals a required date; changing the answer deactivates it", () => {
    bad(validateFinancingNeed(base({ "finance-timeline": "specific_date" })), "finance-date");
    ok(validateFinancingNeed(base({ "finance-timeline": "specific_date", "finance-date": "2027-03-01" })));
    bad(validateFinancingNeed(base({ "finance-timeline": "" })), "finance-timeline");
    const typed = buildTypedData(base({ "finance-timeline": "within_3_6_months", "finance-date": "2027-03-01" }), PICKERS) as {
      requirements: { finance: { requiredDate: string | null } };
    };
    expect(typed.requirements.finance.requiredDate).toBeNull();
  });

  it("repayment term is positive years or an explicit not-yet-sure alternative that never confirms a term", () => {
    bad(validateFinancingNeed(base({ "finance-term": "0" })), "finance-term");
    bad(validateFinancingNeed(base({ "finance-term": "" })), "finance-term");
    ok(validateFinancingNeed(base({ "finance-term": "", "finance-term-unknown": true })));
    const typed = buildTypedData(base({ "finance-term": "7", "finance-term-unknown": true }), PICKERS) as {
      requirements: { finance: { termYears: number | null; termUnknown: boolean } };
    };
    expect(typed.requirements.finance.termYears).toBeNull();
    expect(typed.requirements.finance.termUnknown).toBe(true);
  });
});

/* ─── FN05 ─────────────────────────────────────────────────────────────── */

describe("FN05 project questions follow the financing purpose", () => {
  it("working capital has no vessel or project fields; maritime has relevant investment fields", () => {
    const stale = base({
      "finance-vessel-type": "Bulk carrier",
      "finance-structure": "Debt financing",
      "finance-project-country": "Greece",
    });
    const wc = buildTypedData(stale, PICKERS) as { requirements: { finance: Record<string, unknown> } };
    expect(wc.requirements.finance.vessel).toBeNull();
    expect(wc.requirements.finance.structure).toBeNull();
    expect(wc.requirements.finance.projectLocation).toBeNull();
    expect(wc.requirements.finance.stageLabel).toBe("Business stage");

    const sea = buildTypedData(
      { ...stale, "finance-purpose": "maritime_vessel_finance", "finance-stage": "Ready to proceed", "finance-vessel-activity": "Newbuild" },
      PICKERS
    ) as { requirements: { finance: { vessel: Record<string, string>; projectLocation: string; structure: string | null; stageLabel: string } } };
    expect(sea.requirements.finance.vessel.type).toBe("Bulk carrier");
    expect(sea.requirements.finance.vessel.activity).toBe("Newbuild");
    expect(sea.requirements.finance.projectLocation).toBe("Greece");
    expect(sea.requirements.finance.structure).toBeNull(); // only Project finance has a structure
    expect(sea.requirements.finance.stageLabel).toBe("Vessel purchase or maritime project stage");
  });

  it("switching purpose never leaks stale answers into the other request", () => {
    const asProject = buildTypedData(
      base({ "finance-purpose": "project_finance", "finance-stage": "Planning", "finance-structure": "Convertible loan", "finance-project-country": "Spain" }),
      PICKERS
    ) as { requirements: { finance: { structure: string } } };
    expect(asProject.requirements.finance.structure).toBe("Convertible loan");
    const backToWc = buildTypedData(
      base({ "finance-purpose": "working_capital", "finance-stage": "Early stage", "finance-structure": "Convertible loan", "finance-project-country": "Spain" }),
      PICKERS
    ) as { requirements: { finance: { structure: string | null; projectLocation: string | null } } };
    expect(backToWc.requirements.finance.structure).toBeNull();
    expect(backToWc.requirements.finance.projectLocation).toBeNull();
  });

  it("validates the stage options and location by branch", () => {
    ok(validateFinancingProject(base({ "finance-stage": "Established operations" })));
    bad(validateFinancingProject(base({ "finance-stage": "Operating / completed asset" })), "finance-stage");
    const eq = base({ "finance-purpose": "equipment_asset_purchase", "finance-stage": "Operating / completed asset" });
    bad(validateFinancingProject(eq), "finance-project-country");
    ok(validateFinancingProject({ ...eq, "finance-project-country": "Greece" }));
    bad(validateFinancingProject(base({ "finance-purpose": "maritime_vessel_finance", "finance-stage": "Planning" })), "finance-project-country");
  });
});

/* ─── FN06 ─────────────────────────────────────────────────────────────── */

describe("FN06 financial status", () => {
  it("requires revenue status and reporting currency independently; Needs clarification is gone", () => {
    bad(validateFinancingProject(base({ "finance-revenue-status": "" })), "finance-revenue-status");
    bad(validateFinancingProject(base({ "finance-report-currency": "" })), "finance-report-currency");
    bad(validateFinancingProject(base({ "finance-report-currency": "Needs clarification" })), "finance-report-currency");
    bad(validateFinancingProject(base({ "finance-report-currency": "Other" })), "finance-report-currency");
    ok(validateFinancingProject(base({ "finance-report-currency": "Other", "finance-report-currency-other": "JPY" })));
  });

  it("profit-only needs the year but no dummy turnover; a genuine zero differs from missing", () => {
    const profitOnly = base({ "finance-profit": "-45000" });
    bad(validateFinancingProject(profitOnly), "finance-revenue-year");
    const ref = completedFinancialYears(new Date())[0];
    ok(validateFinancingProject({ ...profitOnly, "finance-revenue-year": String(ref) }));
    const typed = buildTypedData({ ...profitOnly, "finance-revenue-year": String(ref) }, PICKERS) as {
      requirements: { finance: { turnover: unknown; profit: { amount: number; year: number; currency: string } } };
    };
    expect(typed.requirements.finance.turnover).toBeNull();
    expect(typed.requirements.finance.profit).toEqual({ amount: -45000, year: ref, currency: "EUR" });

    const zero = buildTypedData({ ...base({ "finance-revenue": "0" }), "finance-revenue-year": String(ref) }, PICKERS) as {
      requirements: { finance: { turnover: { amount: number } | null } };
    };
    expect(zero.requirements.finance.turnover?.amount).toBe(0);
    ok(validateFinancingProject({ ...base({ "finance-revenue": "0" }), "finance-revenue-year": String(ref) }));
    bad(validateFinancingProject(base({ "finance-revenue": "0" })), "finance-revenue-year");
    bad(validateFinancingProject(base({ "finance-revenue": "-1", "finance-revenue-year": String(ref) })), "finance-revenue");
  });

  it("pre-revenue is shown directly, unknown stays unknown, and a non-primary reporting currency is kept", () => {
    const pre = buildTypedData(base({ "finance-revenue-status": "Pre-revenue / no revenue yet", "finance-revenue": "500000" }), PICKERS) as {
      requirements: { finance: { revenueStatus: string; turnover: unknown; turnoverApplicable: boolean } };
    };
    expect(pre.requirements.finance.revenueStatus).toBe("Pre-revenue / no revenue yet");
    expect(pre.requirements.finance.turnover).toBeNull();
    expect(pre.requirements.finance.turnoverApplicable).toBe(false);
    const ref = completedFinancialYears(new Date())[1];
    const nonPrimary = buildTypedData(
      base({ "finance-report-currency": "Other", "finance-report-currency-other": "CHF", "finance-revenue": "900000", "finance-revenue-year": String(ref) }),
      PICKERS
    ) as { requirements: { finance: { reportingCurrency: string; turnover: { currency: string; year: number } } } };
    expect(nonPrimary.requirements.finance.reportingCurrency).toBe("CHF");
    expect(nonPrimary.requirements.finance.turnover).toMatchObject({ currency: "CHF", year: ref });
  });

  it("explains turnover beside the field and keeps no period start/end inputs", () => {
    const steps = read("src/components/questionnaire/financing/FinancingSteps.tsx");
    expect(steps).toContain("FINANCE_REVENUE_HELPER");
    expect(read("src/lib/questionnaire/financing-config.ts")).toContain("before expenses, not profit");
    expect(steps).not.toMatch(/Period start|Period end|period-start/);
  });
});

/* ─── FN07 ─────────────────────────────────────────────────────────────── */

describe("FN07 audited statements by year", () => {
  it("uses rolling completed years, not a fixed list", () => {
    expect(completedFinancialYears(new Date("2026-10-21"))).toEqual([2025, 2024, 2023, 2022, 2021]);
    expect(completedFinancialYears(new Date("2027-02-01"))).toEqual([2026, 2025, 2024, 2023, 2022]);
    // A financial year that ended in June 2026 is already completed in December 2026.
    expect(completedFinancialYears(new Date("2026-12-01"), 5, 6)).toEqual([2026, 2025, 2024, 2023, 2022]);
    expect(completedFinancialYears(new Date("2026-03-01"), 5, 6)).toEqual([2025, 2024, 2023, 2022, 2021]);
  });

  it("Yes needs at least one selected year (not all five); No and Not yet sure hide years from active outputs", () => {
    bad(validateFinancingProject(base({ "finance-audited": "Yes" })), "finance-audit-years");
    const now = new Date("2026-10-21");
    const one = base({ "finance-audited": "Yes", [auditYearKey(2025)]: true });
    expect(validateFinancingProject(one, now)).toBeNull();
    for (const s of ["No", "Not yet sure"]) {
      const v = base({ "finance-audited": s, [auditYearKey(2025)]: true });
      expect(activeAuditedYears(v, now)).toEqual([]);
      const typed = buildTypedData(v, PICKERS) as { requirements: { finance: { auditedYears: number[]; latestAuditedYear: number | null } } };
      expect(typed.requirements.finance.auditedYears).toEqual([]);
      expect(typed.requirements.finance.latestAuditedYear).toBeNull();
    }
    bad(validateFinancingProject(base({ "finance-audited": "" })), "finance-audited");
  });

  it("derives the latest year only from the explicit set; nonconsecutive years do not prove consecutive history", () => {
    const now = new Date("2026-10-21");
    const v = base({ "finance-audited": "Yes", [auditYearKey(2025)]: true, [auditYearKey(2023)]: true, [auditYearKey(2021)]: true });
    expect(activeAuditedYears(v, now)).toEqual([2025, 2023, 2021]);
    expect(evaluateAuditedYears({ availableYears: [2025, 2023, 2021], requiredConsecutive: 2 })).toBe("Fail");
    expect(evaluateAuditedYears({ availableYears: [2025, 2024, 2023], requiredConsecutive: 3 })).toBe("Pass");
    // Years outside the applicable rolling set never count.
    expect(activeAuditedYears(base({ "finance-audited": "Yes", [auditYearKey(2010)]: true }), now)).toEqual([]);
  });
});

/* ─── FN08 / FN09 ──────────────────────────────────────────────────────── */

describe("FN08 facilities and FN09 security", () => {
  const facility = (i: number, f: Record<string, unknown>): QuestionnaireValues =>
    Object.fromEntries(Object.entries(f).map(([k, v]) => [facilityKey(i, k), v as never]));

  it("No existing financing advances without lender text; Yes requires the facility fields", () => {
    ok(validateFinancingSecurity(base()));
    const yes = base({ "finance-existing": "Yes", "finance-facility-count": "1" });
    bad(validateFinancingSecurity(yes), "finance-facilities");
    const partial = { ...yes, ...facility(0, { lender: "Bank X" }) };
    bad(validateFinancingSecurity(partial), facilityKey(0, "type"));
    bad(validateFinancingSecurity(partial), facilityKey(0, "amount"));
    bad(validateFinancingSecurity(partial), facilityKey(0, "currency"));
    bad(validateFinancingSecurity(partial), facilityKey(0, "maturity"));
  });

  it("multiple facilities keep distinct balances, currencies and maturities; unknown maturity is explicit", () => {
    const v = base({
      "finance-existing": "Yes",
      "finance-facility-count": "2",
      ...facility(0, { lender: "Bank X", type: "Term loan", amount: "100000", currency: "EUR", maturity: "2029-06-30" }),
      ...facility(1, { lender: "Fund Y", type: "Revolver", amount: "0", currency: "Other", "currency-other": "CHF", "maturity-unknown": true }),
    });
    ok(validateFinancingSecurity(v));
    const f = activeFinanceFacilities(v);
    expect(f).toHaveLength(2);
    expect(f[0]).toMatchObject({ amount: 100000, currency: "EUR", maturity: "2029-06-30" });
    expect(f[1]).toMatchObject({ amount: 0, currency: "CHF", maturityUnknown: true, maturity: null });
  });

  it("Yes -> No leaves no stale errors or profile facts; No -> Yes restores them for review", () => {
    const withRows = base({
      "finance-existing": "Yes",
      "finance-facility-count": "1",
      ...facility(0, { lender: "Bank X", type: "Term loan", amount: "100000", currency: "EUR", maturity: "2029-06-30" }),
    });
    expect(activeFinanceFacilities(withRows)).toHaveLength(1);
    const toNo = { ...withRows, "finance-existing": "No" };
    ok(validateFinancingSecurity(toNo));
    expect(activeFinanceFacilities(toNo)).toEqual([]);
    const typed = buildTypedData(toNo, PICKERS) as { requirements: { finance: { facilities: unknown[]; existingFinancing: boolean } } };
    expect(typed.requirements.finance.facilities).toEqual([]);
    expect(typed.requirements.finance.existingFinancing).toBe(false);
    expect(activeFinanceFacilities({ ...toNo, "finance-existing": "Yes" })).toHaveLength(1);
  });

  it("refinancing targets come from declared facilities; refinancing plus No existing financing is reconciled", () => {
    const refi = base({
      "finance-purpose": "refinancing",
      "finance-existing": "Yes",
      "finance-facility-count": "2",
      ...facility(0, { lender: "Bank X", type: "Term loan", amount: "100000", currency: "EUR", maturity: "2029-06-30" }),
      ...facility(1, { lender: "Bank Z", type: "Overdraft", amount: "5000", currency: "EUR", "maturity-unknown": true }),
      [refinanceTargetKey(1)]: true,
      [refinanceTargetKey(5)]: true,
    });
    const typed = buildTypedData(refi, PICKERS) as { requirements: { finance: { refinanceTargets: Array<{ index: number; lender: string }> } } };
    expect(typed.requirements.finance.refinanceTargets).toEqual([{ index: 1, lender: "Bank Z" }]);
    bad(validateFinancingSecurity(base({ "finance-purpose": "refinancing", "finance-existing": "No" })), "finance-existing");
    // Targets only apply to the refinancing purpose.
    const wc = buildTypedData({ ...refi, "finance-purpose": "working_capital" }, PICKERS) as {
      requirements: { finance: { refinanceTargets: unknown[] } };
    };
    expect(wc.requirements.finance.refinanceTargets).toEqual([]);
  });

  it("No security reaches later pages without placeholders; Yes shows the complete branch", () => {
    ok(validateFinancingSecurity(base({ "finance-security": "No", "finance-security-details": "x", "finance-pledged": "" })));
    const typedNo = buildTypedData(base({ "finance-security": "No", "finance-security-details": "Vessel", "finance-pledged": "No" }), PICKERS) as {
      requirements: { finance: { security: unknown; securityAvailable: boolean } };
    };
    expect(typedNo.requirements.finance.security).toBeNull();
    expect(typedNo.requirements.finance.securityAvailable).toBe(false);
    const yes = base({ "finance-security": "Yes" });
    const r = validateFinancingSecurity(yes);
    bad(r, "finance-security-details");
    bad(r, "finance-security-owner");
    bad(r, "finance-pledged");
  });

  it("keeps unknown value distinct from zero, structured valuation currency and the pledge status", () => {
    const yes = base({
      "finance-security": "Yes",
      "finance-security-details": "First mortgage over a warehouse",
      "finance-security-owner": "Aegean Marine Ltd",
      "finance-pledged": "Partly",
    });
    ok(validateFinancingSecurity(yes));
    const unknown = buildTypedData(yes, PICKERS) as { requirements: { finance: { security: { value: number | null; valueUnknown: boolean; pledged: string; verified: boolean } } } };
    expect(unknown.requirements.finance.security.value).toBeNull();
    expect(unknown.requirements.finance.security.valueUnknown).toBe(true);
    expect(unknown.requirements.finance.security.pledged).toBe("Partly");
    expect(unknown.requirements.finance.security.verified).toBe(false);
    bad(validateFinancingSecurity({ ...yes, "finance-security-value": "250000" }), "finance-security-currency");
    const zero = buildTypedData(
      { ...yes, "finance-security-value": "0", "finance-security-currency": "Other", "finance-security-currency-other": "CHF" },
      PICKERS
    ) as { requirements: { finance: { security: { value: number; valuationCurrency: string; valueUnknown: boolean } } } };
    expect(zero.requirements.finance.security).toMatchObject({ value: 0, valuationCurrency: "CHF", valueUnknown: false });
  });
});

/* ─── FN10 ─────────────────────────────────────────────────────────────── */

describe("FN10 current banking", () => {
  it("a blank or skipped page continues; multiple current institutions are saved and not turned into exclusions", () => {
    ok(validateFinancingBanking(base()));
    ok(validateFinancingBanking(base({ "finance-existing-banking": "No" })));
    ok(validateFinancingBanking(base({ "finance-existing-banking": "Previously held now closed" })));
    const banks = JSON.stringify([
      { id: "b1", name: "Bank of Cyprus", country: "Cyprus" },
      { id: "b2", name: "Revolut Business" },
    ]);
    const v = base({ "finance-existing-banking": "Yes", "finance-banks": banks });
    ok(validateFinancingBanking(v));
    const typed = buildTypedData(v, { ...PICKERS, "pb-exclusions": ["Some Lender"] }) as {
      requirements: { finance: { existingBanking: Array<{ name: string; country: string | null }> } };
      exclusions: string[];
    };
    expect(typed.requirements.finance.existingBanking).toEqual([
      { name: "Bank of Cyprus", country: "Cyprus" },
      { name: "Revolut Business", country: null },
    ]);
    expect(typed.exclusions).toEqual(["Some Lender"]);
    const hidden = buildTypedData(base({ "finance-existing-banking": "Prefer not to say", "finance-banks": banks }), PICKERS) as {
      requirements: { finance: { existingBanking: unknown[] } };
    };
    expect(hidden.requirements.finance.existingBanking).toEqual([]);
  });
});

/* ─── FN11 ─────────────────────────────────────────────────────────────── */

describe("FN11 ownership adapted to the entity", () => {
  it("private company needs effective ownership %, Directly/Indirectly, nationalities and residence", () => {
    ok(validateFinancingOwnership(base(), {}));
    const missing = base({ "finance-persons": persons([{ id: "p1", fullName: "A B", dob: "2999-01-01", ownership: "", holding: "", nationalities: [], residence: "" }]) });
    const r = validateFinancingOwnership(missing, {});
    for (const k of ["finance-person-p1-dob", "finance-person-p1-pct", "finance-person-p1-holding", "finance-person-p1-nat", "finance-person-p1-res"]) bad(r, k);
  });

  it("covers 75-100% initial coverage with a clarification path and never above 100%", () => {
    const low = base({ "finance-persons": persons([{ ...PERSON, ownership: "40" }]) });
    bad(validateFinancingOwnership(low, {}), "ownership-clarification");
    ok(validateFinancingOwnership({ ...low, "ownership-clarification": "Remaining 60% is held through a family trust under review" }, {}));
    bad(validateFinancingOwnership(base({ "finance-persons": persons([{ ...PERSON, ownership: "60" }, { ...PERSON, id: "p2", ownership: "60" }]) }), {}), "finance-persons");
  });

  it("a legal-entity shareholder is a separate record and does not double count intermediaries", () => {
    const withEntity = base({
      corporate: "Yes",
      "finance-entity-holders": JSON.stringify([{ id: "h1", legalName: "Holdco Ltd", jurisdiction: "Malta", interest: "60" }]),
      "finance-persons": persons([{ ...PERSON, ownership: "60", holding: "Indirectly", chain: "via Holdco Ltd" }, { ...PERSON, id: "p2", fullName: "Eleni K", ownership: "40" }]),
    });
    ok(validateFinancingOwnership(withEntity, {}));
    const over = base({
      corporate: "Yes",
      "finance-entity-holders": JSON.stringify([{ id: "h1", legalName: "Holdco Ltd", jurisdiction: "Malta", interest: "80" }]),
      "finance-persons": persons([{ ...PERSON, ownership: "80" }]),
    });
    bad(validateFinancingOwnership(over, {}), "finance-persons");
    bad(validateFinancingOwnership(base({ corporate: "Yes" }), {}), "finance-entity-holders");
    const typed = buildTypedData(withEntity, PICKERS) as { applicant: { shareholders: Array<{ legalName: string }>; persons: unknown[] } };
    expect(typed.applicant.shareholders.map((s) => s.legalName)).toEqual(["Holdco Ltd"]);
    expect(typed.applicant.persons).toHaveLength(2);
  });

  it("corporate No deactivates entity rows and obsolete names", () => {
    const stale = base({ corporate: "No", "finance-entity-holders": JSON.stringify([{ id: "h1", legalName: "", jurisdiction: "", interest: "" }]) });
    ok(validateFinancingOwnership(stale, {}));
    const typed = buildTypedData(stale, PICKERS) as { applicant: { shareholders: unknown[] } };
    expect(typed.applicant.shareholders).toEqual([]);
  });

  it("partnership and LLP use partner/member wording; fixed interests Yes/No; no invented percentages", () => {
    for (const t of [PARTNERSHIP, LLP]) {
      bad(validateFinancingOwnership(base({ "entity-type": t }), {}), "finance-fixed-interests");
      ok(validateFinancingOwnership(base({ "entity-type": t, "finance-fixed-interests": "Yes" }), {}));
      const noFixed = base({
        "entity-type": t,
        "finance-fixed-interests": "No",
        "finance-persons": persons([{ ...PERSON, ownership: "", basis: "" }]),
      });
      bad(validateFinancingOwnership(noFixed, {}), "finance-person-p1-basis");
      const withBasis = { ...noFixed, "finance-persons": persons([{ ...PERSON, ownership: "", basis: "Managing partner" }]) };
      ok(validateFinancingOwnership(withBasis, {}));
      const typed = buildTypedData(withBasis, PICKERS) as { applicant: { persons: Array<{ ownershipPct: number | null; basisOfControl: string; roles: string[] }> } };
      expect(typed.applicant.persons[0]).toMatchObject({ ownershipPct: null, basisOfControl: "Managing partner", roles: ["control_person"] });
    }
    const src = read("src/components/questionnaire/financing/FinancingOwnership.tsx");
    expect(src).toContain("Effective partner / member interest (%)");
    expect(src).toContain("Effective beneficial ownership of the applicant (%)");
  });

  it("one person with several nationalities remains one person", () => {
    const v = base({ "finance-persons": persons([{ ...PERSON, nationalities: ["Cyprus", "Greece"] }]) });
    ok(validateFinancingOwnership(v, {}));
    const typed = buildTypedData(v, PICKERS) as { applicant: { persons: Array<{ nationalities: string[] }> } };
    expect(typed.applicant.persons).toHaveLength(1);
    expect(typed.applicant.persons[0].nationalities).toEqual(["Cyprus", "Greece"]);
  });
});

/* ─── FN12 ─────────────────────────────────────────────────────────────── */

describe("FN12 removed cross-service options", () => {
  it("neither preference appears or affects financing, including legacy values", () => {
    const legacy = base({ "group-same-institution": "Yes", "group-ubo-personal": "Yes", group: "Yes" });
    const typed = buildTypedData(legacy, PICKERS) as { applicant: { group: Record<string, unknown> }; requirements: { finance: Record<string, unknown> } };
    expect(typed.applicant.group.sameInstitution).toBeNull();
    const json = JSON.stringify(typed.requirements.finance);
    expect(json).not.toMatch(/uboPersonalAccount|groupCompanyCrossService|sameInstitution/);
    const ui = read("src/components/questionnaire/financing/FinancingOwnership.tsx");
    expect(ui).not.toMatch(/same institution|personal account/i);
  });

  it("Group Yes reveals only an optional name; No proceeds without it", () => {
    ok(validateFinancingOwnership(base({ group: "Yes", "group-name": "" }), {}));
    ok(validateFinancingOwnership(base({ group: "No", "group-name": "Stale Group" }), {}));
    const no = buildTypedData(base({ group: "No", "group-name": "Stale Group" }), PICKERS) as { applicant: { group: { member: boolean; name: string | null } } };
    expect(no.applicant.group).toMatchObject({ member: false, name: null });
    bad(validateFinancingOwnership(base({ group: "" }), {}), "group");
  });

  it("other routes are unchanged (the shared group questions still exist for them)", () => {
    const visibility = read("src/lib/questionnaire/visibility.ts");
    expect(visibility).toContain("isFinancingCrossServiceField");
    expect(read("src/lib/questionnaire/merchant-config.ts")).toBeTruthy();
  });
});

/* ─── FN13 ─────────────────────────────────────────────────────────────── */

describe("FN13 simplified contact", () => {
  it("has no onboarding preference field or matching input; old answers never block", () => {
    const withOld = base({ "onboarding-no-preference": true, "onboarding-method": "In person", "onboarding-remote": true });
    expect(validateFinancingAll(withOld, PICKERS)).toBeNull();
    const typed = buildTypedData(withOld, PICKERS) as { requirements: { finance: { onboardingMethods: string[] } } };
    expect(typed.requirements.finance.onboardingMethods).toEqual([]);
    const src = read("src/components/questionnaire/financing/FinancingSteps.tsx");
    expect(src).not.toMatch(/Onboarding preferences|video|in-person/i);
  });

  it("keeps the optional language list and requires text only for Other", () => {
    ok(validateFinancingLanguage(base()));
    ok(validateFinancingLanguage(base({ "relationship-manager-language": "Greek" })));
    bad(validateFinancingLanguage(base({ "relationship-manager-language": "Other" })), "relationship-manager-language-other");
    const typed = buildTypedData(base({ "relationship-manager-language": "No preference" }), PICKERS) as {
      requirements: { finance: { relationshipLanguage: string | null } };
    };
    expect(typed.requirements.finance.relationshipLanguage).toBeNull();
  });

  it("an authorised partner/member can complete the contact and no phone is mandatory", () => {
    ok(validateFinancingContact(base({ "entity-type": LLP, "representative-role": "Partner / member" })));
    expect(JSON.stringify(validateFinancingContact(base({ "contact-email": "" })))).not.toMatch(/phone/i);
  });
});

/* ─── FN14 ─────────────────────────────────────────────────────────────── */

describe("FN14 compact editable review", () => {
  const summary = read("src/components/questionnaire/financing/FinancingSummary.tsx");

  it("includes every section with an Edit link, entity details and the exclusions control last", () => {
    for (const title of [
      "Contact and authority",
      "Entity details",
      "Business activity",
      "Financing need",
      "Business and project",
      "Financing and security",
      "Current banking",
      "Ownership and group",
      "Relationship language",
    ]) {
      expect(summary).toContain(`title="${title}"`);
    }
    expect(summary).toContain("Edit {title}");
    const wizard = read("src/components/QuestionnaireWizard.tsx");
    expect(wizard).toContain("Institutions to exclude (optional)");
    expect(wizard).toContain("Add any financial institutions you do not want included in your matching results.");
    expect(wizard.indexOf("<FinancingSummary")).toBeLessThan(wizard.indexOf("finance-exclusions"));
  });

  it("shows active facts only and keeps scopes separate", () => {
    expect(summary).toContain("Financing currency");
    expect(summary).toContain("Financial reporting currency");
    expect(summary).toContain("Estimated value (valuation currency)");
    expect(summary).toContain("Available audited financial years");
    expect(summary).not.toMatch(/label="[^"]*(onboarding|same institution|personal account)/i);
    expect(summary).not.toContain("group-same-institution");
    expect(summary).toContain("whiteSpace");
  });

  it("locks exclusions at the first Check results server-side and prevents later edits", () => {
    const first = lockExclusions({ exclusions: ["Lender A"], wizardDraft: { pickers: { "pb-exclusions": ["Lender A"] } } });
    const edited = applyExclusionLock(first, { exclusions: ["Lender B"], wizardDraft: { pickers: { "pb-exclusions": ["Lender B"] }, values: {} } });
    expect(edited.exclusions).toEqual(["Lender A"]);
    expect((edited.wizardDraft as { pickers: Record<string, string[]> }).pickers["pb-exclusions"]).toEqual(["Lender A"]);
    const typed = buildTypedData(base(), { ...PICKERS, "pb-exclusions": ["Lender A", "lender.example.com"] }) as { exclusions: string[] };
    expect(typed.exclusions).toEqual(["Lender A", "lender.example.com"]);
  });
});

/* ─── FN15 ─────────────────────────────────────────────────────────────── */

describe("FN15 validation, saving and testing active facts", () => {
  it("validates active fields and returns the first error to focus", () => {
    const r = validateFinancingFields(12, base({ "finance-amount": "", "finance-use": "a" }), {});
    expect(r?.firstField).toBe("finance-amount");
    expect(r?.message).toMatch(/Please complete 2 required items/);
    const all = validateFinancingAll(base({ "finance-amount": "" }), PICKERS);
    expect(all?.step).toBe(12);
  });

  it("No -> Yes -> No transitions leave no stale errors or matching inputs", () => {
    const fac = { [facilityKey(0, "lender")]: "Bank X" } as QuestionnaireValues;
    let v = base({ "finance-existing": "Yes", "finance-facility-count": "1" });
    bad(validateFinancingSecurity(v), "finance-facilities");
    v = { ...v, ...fac, "finance-existing": "No" };
    expect(validateFinancingSecurity(v)).toBeNull();
    expect(activeFinanceFacilities(v)).toEqual([]);
  });

  it("the page-specific rules also run on the server before a case is confirmed", () => {
    const record = { context: { fieldValues: base({ "finance-amount": "" }), countryPickers: PICKERS } };
    expect(() => assertFinancingServerRules(record, "confirm")).toThrow(FinancingRuleError);
    const good = { context: { fieldValues: base(), countryPickers: PICKERS } };
    expect(() => assertFinancingServerRules(good, "confirm")).not.toThrow();
    // Drafts of other pages are not blocked by unrelated pages' validation.
    const draft = { wizardDraft: { page: 12, values: base({ "finance-amount": "" }), pickers: PICKERS } };
    expect(() => assertFinancingServerRules(draft, "draft")).not.toThrow();
  });

  it("uses the brand accents with no repeated optional markers in the financing components", () => {
    const steps = read("src/components/questionnaire/financing/FinancingSteps.tsx");
    expect(steps).not.toMatch(/className="optional"/);
    expect(read("src/app/globals.css")).toContain("#826a50");
    expect(steps).toContain("spaced-checks");
  });

  it("nothing submits a real financing or introduction during review", () => {
    const summary = read("src/components/questionnaire/financing/FinancingSummary.tsx");
    expect(summary).toContain("reviewing does not submit anything");
  });

  it("builds the DOCX profile from the active typed record only", () => {
    const typed = buildTypedData(
      base({
        "finance-purpose": "maritime_vessel_finance",
        "finance-stage": "Planning",
        "finance-project-country": "Greece",
        "finance-vessel-type": "Bulk carrier",
        "finance-security": "Yes",
        "finance-security-details": "First preferred mortgage on the vessel",
        "finance-security-owner": "Aegean Marine Ltd",
        "finance-security-value": "4000000",
        "finance-security-currency": "USD",
        "finance-pledged": "No",
        "finance-audited": "Yes",
        [auditYearKey(completedFinancialYears(new Date())[0])]: true,
        "finance-existing": "No",
        "finance-facility-count": "1",
        [facilityKey(0, "lender")]: "STALE LENDER",
      }),
      PICKERS
    ) as Record<string, unknown>;
    const fields = financingProfileFields(typed);
    const text = fields.map((f) => `${f.label}: ${f.value}`).join("\n");
    expect(text).toContain("Financing purpose: Maritime / vessel finance");
    expect(text).toContain("Vessel type: Bulk carrier");
    expect(text).toContain("Security estimated value (valuation currency): 4000000 USD");
    expect(text).toContain("Financial reporting currency: EUR");
    expect(text).toContain("Financing amount (requested financing currency): 250000 EUR");
    expect(text).toMatch(/Available audited financial years: 20\d\d/);
    expect(text).not.toContain("STALE LENDER");
    expect(fieldsFromTypedData(typed).some((f) => f.label === "Financing purpose")).toBe(true);
  });
});

/* ─── FN16 ─────────────────────────────────────────────────────────────── */

describe("FN16 results release by assessment revision", () => {
  it("collects relevant parties for manual review without automated screening or new director questions", () => {
    const typed = buildTypedData(
      base({
        corporate: "Yes",
        "finance-entity-holders": JSON.stringify([{ id: "h1", legalName: "Holdco Ltd", jurisdiction: "Malta", interest: "25" }]),
        "finance-persons": persons([{ ...PERSON, ownership: "75" }]),
        "finance-existing": "Yes",
        "finance-facility-count": "1",
        [facilityKey(0, "lender")]: "Bank X",
        [facilityKey(0, "type")]: "Term loan",
        [facilityKey(0, "amount")]: "1000",
        [facilityKey(0, "currency")]: "EUR",
        [facilityKey(0, "maturity-unknown")]: true,
      }),
      PICKERS
    ) as { screeningSubjects: Array<{ roles: string[]; name: string }> };
    const roles = typed.screeningSubjects.flatMap((s) => s.roles);
    expect(roles).toEqual(expect.arrayContaining(["applicant", "beneficial_owner", "entity_shareholder", "existing_lender"]));
    expect(read("src/lib/questionnaire/financing-config.ts")).not.toMatch(/director-name|directors?\s*\(/i);
  });

  it("corporate financing always waits for a human decision (G04 route) with distinct states", () => {
    const review = read("src/lib/services/manual-review.ts");
    expect(review).toMatch(/CORPORATE_ROUTES = \[[^\]]*"financing"/);
    expect(applicantReviewMessage("more_info")).toBe("More information needed");
    expect(applicantReviewMessage("approved_release")).toBe("Results ready");
    expect(applicantReviewMessage("unable_to_proceed")).toMatch(/unable to proceed/i);
    expect(applicantReviewMessage("under_review")).toMatch(/under review/i);
  });

  it("a cleared no-match uses the specified message", () => {
    expect(read("src/components/applicant/ResultsFlow.tsx")).toContain("Currently, we do not have a provider that meets your requirements.");
  });

  it("a material identity, ownership, activity or authority change returns the revision to review", () => {
    const rec = (v: QuestionnaireValues) => ({ wizardDraft: { page: 40, values: v, pickers: PICKERS } });
    const a = rec(base());
    expect(financingMaterialChanged(a, rec(base()))).toBe(false);
    expect(financingMaterialChanged(a, rec(base({ "company-name": "Other Ltd" })))).toBe(true);
    expect(financingMaterialChanged(a, rec(base({ "finance-persons": persons([{ ...PERSON, ownership: "60" }]) })))).toBe(true);
    expect(financingMaterialChanged(a, rec(base({ activity: "A completely different trading business description." })))).toBe(true);
    expect(financingMaterialChanged(a, rec(base({ "representative-role": "Employee" })))).toBe(true);
    // A non-material edit (amount) does not.
    expect(financingMaterialChanged(a, rec(base({ "finance-amount": "300000" })))).toBe(false);
  });
});

/* ─── FN17 ─────────────────────────────────────────────────────────────── */

function product(overrides: Partial<FinancingProduct> = {}): FinancingProduct {
  return {
    id: "p",
    tab: "Business loans",
    approved: true,
    active: true,
    direct: true,
    purposes: ["working_capital"],
    eligibility: { legalForms: [COMPANY, PARTNERSHIP, LLP], incorporationCountries: {} },
    amount: { policy: "range", ranges: [{ currency: "EUR", min: 50_000, max: 5_000_000 }] },
    term: { policy: "range", minYears: 1, maxYears: 10 },
    security: { policy: "none" },
    ...overrides,
  };
}

function offering(id: string, products: FinancingProduct[], extra: Partial<FinancingOffering> = {}): FinancingOffering {
  return {
    id,
    institutionType: "non_bank",
    approved: true,
    active: true,
    deliveringEntityVerified: true,
    agreementCurrent: true,
    products,
    ...extra,
  };
}

function applicant(overrides: Partial<ApplicantFinancing> = {}): ApplicantFinancing {
  return {
    legalForm: COMPANY,
    incorporationCountry: "Cyprus",
    industries: ["shipping_logistics"],
    purpose: "working_capital",
    amount: 250_000,
    financingCurrency: "EUR",
    termYears: 3,
    termUnknown: false,
    needByMonths: 3,
    structure: null,
    stage: null,
    revenueStatus: "Generating revenue",
    reportingCurrency: "EUR",
    turnover: { amount: 2_000_000, currency: "EUR", year: 2025 },
    profit: null,
    auditedAvailability: "No",
    auditedYears: [],
    securityAvailable: false,
    pledged: null,
    existingFinancing: false,
    refinanceTargets: 0,
    ...overrides,
  };
}

describe("FN17 matching to verified lender offerings", () => {
  it("matches a direct, supported product and keeps the complete eligible list above three", () => {
    expect(matchFinancingOffering(offering("o", [product()]), applicant()).status).toBe("eligible");
    const many = Array.from({ length: 5 }, (_, i) => offering(`o${i}`, [product({ id: `p${i}` })]));
    expect(matchAllFinancingOfferings(many, applicant()).eligible).toHaveLength(5);
  });

  it("a provider category, referral or generic note never establishes lending capability; a fund with a direct offer matches", () => {
    expect(matchFinancingOffering(offering("o", [product({ direct: false })]), applicant()).status).toBe("unsupported");
    const fund = offering("fund", [product({ id: "fund-direct", purposes: ["working_capital", "business_expansion"] })], { lenderKind: "private_debt_fund" });
    expect(matchFinancingOffering(fund, applicant()).status).toBe("eligible");
    // Explicit purpose support is required: equipment finance does not cover working capital.
    expect(matchFinancingOffering(offering("o", [product({ purposes: ["equipment_asset_purchase"] })]), applicant()).status).toBe("unsupported");
  });

  it("debt-only versus mixed project structures", () => {
    const project = applicant({ purpose: "project_finance", structure: "Debt and equity financing", stage: "Planning" });
    const debtOnly = offering("d", [product({ purposes: ["project_finance"], project: { structures: ["Debt financing"], stages: [] } })]);
    const mixed = offering("m", [product({ purposes: ["project_finance"], project: { structures: ["Debt and equity financing"], stages: [] } })]);
    expect(matchFinancingOffering(debtOnly, project).status).toBe("unsupported");
    expect(matchFinancingOffering(mixed, project).status).toBe("eligible");
    expect(matchFinancingOffering(debtOnly, { ...project, structure: "Open to discussion" }).status).toBe("eligible");
    expect(matchFinancingOffering(mixed, { ...project, structure: null }).status).toBe("conditional");
  });

  it("an amount range in the wrong currency needs a documented exchange rule", () => {
    const usd = product({ amount: { policy: "range", ranges: [{ currency: "USD", min: 50_000, max: 5_000_000 }] } });
    expect(matchFinancingOffering(offering("o", [usd]), applicant()).status).toBe("conditional");
    const withFx = offering("o", [usd], { fx: { allowComparison: true, ratesToEur: { EUR: 1, USD: 0.9 } } });
    expect(matchFinancingOffering(withFx, applicant()).status).toBe("eligible");
    expect(matchFinancingOffering(withFx, applicant({ amount: 10_000_000 })).status).toBe("unsupported");
    // Case by case / not specified: seek confirmation, never a confirmed fit.
    const cbc = product({ amount: { policy: "case_by_case", ranges: [] } });
    expect(matchFinancingOffering(offering("o", [cbc]), applicant()).status).toBe("conditional");
    expect(matchFinancingOffering(offering("o", [product({ amount: { policy: "not_specified", ranges: [] } })]), applicant()).status).toBe("conditional");
  });

  it("generic lending versus maritime; a supported vessel type with an unresolved mortgage requirement", () => {
    const sea = applicant({ purpose: "maritime_vessel_finance", vessel: { type: "Bulk carrier", activity: "Newbuild" } });
    const generic = offering("g", [product({ purposes: ["working_capital", "project_finance", "equipment_asset_purchase"] })]);
    expect(matchFinancingOffering(generic, sea).status).toBe("unsupported");
    const shipping = offering("s", [
      product({
        id: "ship",
        tab: "Maritime / vessel finance",
        purposes: ["maritime_vessel_finance"],
        maritime: { vesselPurposes: ["Newbuild"], vesselTypes: ["Bulk carrier"], requiredSecurity: ["vessel_mortgage"] },
      }),
    ]);
    const m = matchFinancingOffering(shipping, sea);
    expect(m.status).toBe("conditional");
    expect(m.maritimeConfirmed).toBe(false);
    expect(m.clarifications.join(" ")).toMatch(/vessel mortgage/i);
    // Confirmed once the mortgage is confirmed.
    const confirmed = matchFinancingOffering(shipping, { ...sea, securityTypes: ["vessel_mortgage"] });
    expect(confirmed.status).toBe("eligible");
    expect(confirmed.maritimeConfirmed).toBe(true);
    // An unsupported vessel type fails.
    expect(matchFinancingOffering(shipping, { ...sea, vessel: { type: "Passenger ferry", activity: "Newbuild" } }).status).toBe("unsupported");
  });

  it("terms in an unrelated provider tab are not borrowed; explicit shared policy is", () => {
    const tabA = product({ id: "a", tab: "Business loans", amount: { policy: "range", ranges: [{ currency: "EUR", min: 10_000, max: 1_000_000 }] } });
    const tabB = product({ id: "b", tab: "Equipment finance", purposes: ["equipment_asset_purchase"], amount: { policy: "not_specified", ranges: [] } });
    const eq = applicant({ purpose: "equipment_asset_purchase" });
    // Tab B has no structured amount policy; tab A's range is NOT copied.
    expect(matchFinancingOffering(offering("o", [tabA, tabB]), eq).status).toBe("conditional");
    // Only when both records explicitly assign the policy to both offerings.
    const sharedA = { ...tabA, sharesPolicyWith: ["b"] };
    const sharedB = { ...tabB, sharesPolicyWith: ["a"] };
    expect(matchFinancingOffering(offering("o", [sharedA, sharedB]), eq).status).toBe("eligible");
    // One-sided assignment is not enough.
    expect(matchFinancingOffering(offering("o", [tabA, { ...tabB, sharesPolicyWith: ["a"] }]), eq).status).toBe("conditional");
  });

  it("compares the actual audited years and the required sequence; unknown stays unresolved", () => {
    const needs3 = product({ audited: { requiredConsecutive: 3 } });
    const o = offering("o", [needs3]);
    expect(matchFinancingOffering(o, applicant({ auditedAvailability: "Yes", auditedYears: [2025, 2023, 2021] })).status).toBe("unsupported");
    expect(matchFinancingOffering(o, applicant({ auditedAvailability: "Yes", auditedYears: [2025, 2024, 2023] })).status).toBe("eligible");
    expect(matchFinancingOffering(o, applicant({ auditedAvailability: "Not yet sure" })).status).toBe("conditional");
    expect(matchFinancingOffering(o, applicant({ auditedAvailability: "No" })).status).toBe("unsupported");
  });

  it("revenue status, turnover year/currency and profit-only stay distinct", () => {
    const rev = product({ revenue: { requirement: "generating", minTurnover: { currency: "EUR", amount: 1_000_000 } } });
    const o = offering("o", [rev]);
    expect(matchFinancingOffering(o, applicant()).status).toBe("eligible");
    expect(matchFinancingOffering(o, applicant({ revenueStatus: "Pre-revenue / no revenue yet", turnover: null })).status).toBe("unsupported");
    expect(matchFinancingOffering(o, applicant({ revenueStatus: "Information not yet available", turnover: null })).status).toBe("conditional");
    // A profit-only answer carries no turnover and cannot satisfy a turnover threshold.
    const profitOnly = applicant({ turnover: null, profit: { amount: -1000, currency: "EUR", year: 2025 } });
    expect(matchFinancingOffering(o, profitOnly).status).toBe("conditional");
    // A genuine zero compares numerically; a non-primary reporting currency needs a documented rate.
    expect(matchFinancingOffering(o, applicant({ turnover: { amount: 0, currency: "EUR", year: 2025 } })).status).toBe("unsupported");
    expect(matchFinancingOffering(o, applicant({ turnover: { amount: 3_000_000, currency: "CHF", year: 2025 } })).status).toBe("conditional");
  });

  it("treats Partly / Not sure pledge status as unresolved for an unencumbered-security requirement", () => {
    const sec = product({ security: { policy: "required", unencumberedRequired: true } });
    const o = offering("o", [sec]);
    expect(matchFinancingOffering(o, applicant({ securityAvailable: true, pledged: "No" })).status).toBe("eligible");
    expect(matchFinancingOffering(o, applicant({ securityAvailable: true, pledged: "Partly" })).status).toBe("conditional");
    expect(matchFinancingOffering(o, applicant({ securityAvailable: true, pledged: "Not sure" })).status).toBe("conditional");
    expect(matchFinancingOffering(o, applicant({ securityAvailable: true, pledged: "Yes" })).status).toBe("unsupported");
    // No security is not confirmed acceptance of unsecured financing.
    expect(matchFinancingOffering(offering("o", [product({ security: { policy: "case_by_case" } })]), applicant()).status).toBe("conditional");
    expect(matchFinancingOffering(o, applicant({ securityAvailable: false })).status).toBe("unsupported");
  });

  it("unknown repayment term is never a confirmed compatible term", () => {
    const o = offering("o", [product()]);
    expect(matchFinancingOffering(o, applicant({ termYears: null, termUnknown: true })).status).toBe("conditional");
    expect(matchFinancingOffering(o, applicant({ termYears: 20 })).status).toBe("unsupported");
  });

  it("unusable offerings and 'Other' never produce a confirmed match; essentials come before scoring", () => {
    expect(matchFinancingOffering(offering("o", [product()], { approved: false }), applicant()).status).toBe("unsupported");
    expect(matchFinancingOffering(offering("o", [product()], { agreementCurrent: false }), applicant()).status).toBe("unsupported");
    expect(matchFinancingOffering(offering("o", [product()]), applicant({ purpose: "other" })).status).toBe("conditional");
    const failed = matchFinancingOffering(offering("o", [product({ purposes: ["refinancing"] })]), applicant());
    expect(failed.fit).toBeNull();
  });

  it("maps the typed record onto the applicant input without mixing currencies", () => {
    const ref = completedFinancialYears(new Date())[0];
    const typed = buildTypedData(
      base({
        "finance-currency": "GBP",
        "finance-report-currency": "USD",
        "finance-revenue": "800000",
        "finance-revenue-year": String(ref),
        "finance-audited": "Yes",
        [auditYearKey(ref)]: true,
      }),
      PICKERS
    ) as Record<string, unknown>;
    const a = applicantFinancingFromTyped(typed);
    expect(a.financingCurrency).toBe("GBP");
    expect(a.reportingCurrency).toBe("USD");
    expect(a.turnover).toEqual({ amount: 800000, currency: "USD", year: ref });
    expect(a.auditedYears).toEqual([ref]);
    expect(a.needByMonths).toBe(3);
    expect(a.legalForm).toBe(COMPANY);
  });
});

/* ─── FN18 ─────────────────────────────────────────────────────────────── */

describe("FN18 introductions and fees (shared basket)", () => {
  const fresh: AllowanceState = { slots: [], freeNonBankAvailable: true };
  const total = (items: Array<"bank" | "non_bank">) => priceBasket(items, fresh).totalMinor;

  it("first non-bank free, later non-banks EUR 50, every bank EUR 250; a bank leaves the free entitlement intact", () => {
    expect(total(["non_bank"])).toBe(0);
    expect(total(["non_bank", "non_bank"])).toBe(5000);
    expect(total(["bank"])).toBe(25000);
    const r = priceBasket(["bank", "non_bank"], fresh);
    expect(r.lines.map((l) => l.amountMinor)).toEqual([25000, 0]);
    expect(total(["non_bank", "bank", "non_bank"])).toBe(30000);
  });

  it("offering matches carry the introduction fee for their institution type", () => {
    expect(matchFinancingOffering(offering("o", [product()]), applicant()).introductionFeeMinor).toBe(5000);
    expect(matchFinancingOffering(offering("b", [product()], { institutionType: "bank" }), applicant()).introductionFeeMinor).toBe(25000);
  });

  it("reuses the shared basket, free/paid confirmation and delivery services (route-agnostic)", () => {
    expect(read("src/lib/services/basket.ts")).toContain("confirmBasket");
    expect(read("src/lib/services/introductions.ts")).toBeTruthy();
    // Introduction text for the financing route does not name another service.
    expect(read("src/components/applicant/ResultsFlow.tsx")).not.toMatch(/Private Banking introduction/);
  });
});
