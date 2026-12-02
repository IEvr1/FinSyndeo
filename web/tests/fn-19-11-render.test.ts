import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinancingSteps } from "@/components/questionnaire/financing/FinancingSteps";
import { FinancingSummary } from "@/components/questionnaire/financing/FinancingSummary";
import { FINANCE_ENTITY_TYPES, auditYearKey, completedFinancialYears, facilityKey } from "@/lib/questionnaire/financing-config";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

/**
 * Render smoke test: every financing page and the review render for several branches without throwing, show the
 * branch-specific wording, and never render the removed controls.
 */

const COMPANY = FINANCE_ENTITY_TYPES[0];
const LLP = FINANCE_ENTITY_TYPES[2];
const noop = () => undefined;

function render(step: number, values: QuestionnaireValues, pickers: CountryPickers = {}) {
  return renderToStaticMarkup(
    createElement(FinancingSteps, {
      step,
      values,
      pickers,
      onChange: noop,
      onPickerChange: noop,
      fieldErrors: {},
      applicationId: null,
    })
  );
}

const base: QuestionnaireValues = {
  applicant: "company",
  "account-type": "financing",
  "company-name": "Aegean Marine Ltd",
  "entity-type": COMPANY,
  incorporation: "Cyprus",
  "contact-name": "Anna Papas",
  "contact-email": "anna@example.com",
  "representative-role": "Director",
  "finance-purpose": "working_capital",
  "finance-amount": "1250000",
  "finance-currency": "EUR",
};

describe("financing pages render", () => {
  it("renders every page for the default state", () => {
    for (const step of [64, 65, 66, 2, 12, 13, 14, 39, 4, 5]) {
      const html = render(step, base, { "finance-industries": ["shipping_logistics"] });
      expect(html.length).toBeGreaterThan(100);
    }
  });

  it("Quick Check: website first and the preliminary controls, no Other purpose", () => {
    const html = render(64, { ...base, "finance-purpose": "" });
    expect(html).toContain("Review website");
    expect(html).toContain("Continue without a website");
    expect(html).toContain("Maritime / vessel finance");
    expect(html).not.toContain(">Other<option");
    expect(html.indexOf("Company website")).toBeLessThan(html.indexOf("Financing you need"));
  });

  it("contact page: a director sees the declaration; an employee sees limited authorisation", () => {
    expect(render(65, base)).toContain("I am a director of Aegean Marine Ltd");
    const employee = render(65, { ...base, "representative-role": "Employee" });
    expect(employee).toContain("Limited authorisation");
    expect(employee).not.toContain("I am a director of");
    const partner = render(65, { ...base, "entity-type": LLP, "representative-role": "Partner / member" });
    expect(partner).toContain("authorised partner or member");
  });

  it("financing need shows thousands separators, currency symbol, Other ISO field and a purpose example", () => {
    const html = render(12, { ...base, "finance-purpose": "maritime_vessel_finance", "finance-currency": "Other", "finance-currency-other": "CHF" });
    expect(html).toContain("1,250,000");
    expect(html).toContain("purchasing a cargo vessel for contracted freight services");
    expect(html).toContain("ISO currency code");
    expect(html).toContain("I am not yet sure of the repayment term");
    expect(html).not.toContain("Date financing is needed");
    expect(render(12, { ...base, "finance-timeline": "specific_date" })).toContain("Date financing is needed");
  });

  it("business and project: branch wording, structure only for project finance, year checkboxes only when Yes", () => {
    const wc = render(13, base);
    expect(wc).toContain("Business stage");
    expect(wc).not.toContain("Financing structure");
    expect(wc).not.toContain("Vessel / investment details");
    const sea = render(13, { ...base, "finance-purpose": "maritime_vessel_finance" });
    expect(sea).toContain("Vessel purchase or maritime project stage");
    expect(sea).toContain("Project / asset location");
    expect(sea).toContain("Vessel / investment details (optional)");
    const project = render(13, { ...base, "finance-purpose": "project_finance" }, { "finance-qc-structures": ["Debt financing", "Convertible loan"] });
    expect(project).toContain("Financing structure");
    expect(project).toContain("Quick Check offered more than one preliminary structure");
    expect(wc).not.toContain("Available audited financial years");
    const now = new Date();
    const years = completedFinancialYears(now);
    const audited = render(13, { ...base, "finance-audited": "Yes", [auditYearKey(years[0])]: true });
    expect(audited).toContain("Available audited financial years");
    for (const y of years) expect(audited).toContain(`<span>${y}</span>`);
    expect(audited).not.toMatch(/Period start|Period end/);
    // Pre-revenue is shown directly with no turnover input.
    const pre = render(13, { ...base, "finance-revenue-status": "Pre-revenue / no revenue yet" });
    expect(pre).toContain("Pre-revenue is recorded as stated");
    expect(pre).not.toContain("Latest annual revenue / turnover");
    // The financial year selector appears for a profit-only answer.
    const profit = render(13, { ...base, "finance-profit": "-1000" });
    expect(profit).toContain("Financial year for these figures");
  });

  it("financing and security: No hides facility and security rows; Yes reveals them", () => {
    const no = render(14, { ...base, "finance-existing": "No", "finance-security": "No" });
    expect(no).not.toContain("Facility 1");
    expect(no).not.toContain("Describe the assets or guarantees");
    const yes = render(14, {
      ...base,
      "finance-purpose": "refinancing",
      "finance-existing": "Yes",
      "finance-facility-count": "1",
      [facilityKey(0, "lender")]: "Bank X",
      "finance-security": "Yes",
    });
    expect(yes).toContain("Facility 1");
    expect(yes).toContain("Final repayment date is not yet known");
    expect(yes).toContain("Which facilities would be refinanced");
    expect(yes).toContain("Describe the assets or guarantees");
    expect(yes).toContain("Are these assets already pledged or committed as security?");
  });

  it("ownership: wording per legal form and no removed group preferences", () => {
    const company = render(4, base);
    expect(company).toContain("Is the entity part of a group?");
    expect(company).not.toMatch(/same institution|personal account/i);
    const llp = render(4, { ...base, "entity-type": LLP });
    expect(llp).toContain("fixed interests");
    expect(llp).toContain("Partners and members");
  });

  it("review is complete and shows only active facts", () => {
    const html = renderToStaticMarkup(
      createElement(FinancingSummary, {
        values: {
          ...base,
          "finance-existing": "No",
          "finance-security": "No",
          "finance-facility-count": "1",
          [facilityKey(0, "lender")]: "STALE LENDER",
          "finance-security-details": "STALE ASSET",
          "group-same-institution": "Yes",
          "onboarding-no-preference": true,
        },
        pickers: { "finance-industries": ["shipping_logistics"] },
        onEdit: noop,
      })
    );
    expect(html).toContain("Entity details");
    expect(html).toContain("Aegean Marine Ltd");
    expect(html).not.toContain("STALE LENDER");
    expect(html).not.toContain("STALE ASSET");
    expect(html).not.toMatch(/same institution|onboarding/i);
    expect(html).toContain("Edit Financing need");
    expect(html).toContain("€1,250,000.00");
  });
});
