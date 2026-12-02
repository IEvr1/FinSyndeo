"use client";

import type { ReactNode } from "react";
import { formatMoney } from "@/lib/catalogues/currencies";
import { industryLabel } from "@/lib/catalogues/industries";
import {
  FINANCE_CONTACT_KEYS as K,
  FINANCE_PURPOSES,
  FINANCE_STEP,
  FINANCE_TIMELINES,
  FINANCE_WEBSITE_STATUS,
  financeBranch,
  financeStageLabel,
  isPartnershipForm,
} from "@/lib/questionnaire/financing-config";
import {
  activeAuditedYears,
  activeBanks,
  activeEntityHolders,
  activeFinanceFacilities,
  activeFinancialYear,
  activeProfit,
  activeRefinanceTargets,
  activeTurnover,
  activePurposeKey,
  bool,
  financeCapacityLabel,
  financeIndustryIds,
  financePersons,
  financeWebsiteStatus,
  num,
  ownershipCoverage,
  percentagesApply,
  personNationalities,
  quickCheckStructures,
  resolveFinanceCurrency,
  securityYes,
  str,
  structureApplies,
  timelineIsSpecificDate,
  existingFinancingYes,
} from "@/lib/questionnaire/financing-helpers";
import { licenceState } from "@/lib/questionnaire/merchant-helpers";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onEdit: (step: number) => void;
};

function Row({ label, value }: { label: string; value?: string | null }) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  return (
    <div className="summary-row contents">
      <dt>{label}</dt>
      <dd style={{ whiteSpace: "pre-wrap" }}>{text}</dd>
    </div>
  );
}

function Section({
  title,
  step,
  onEdit,
  children,
}: {
  title: string;
  step: number;
  onEdit: (step: number) => void;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <header className="flex justify-between items-center gap-3">
        <h2>{title}</h2>
        <button type="button" className="mini" onClick={() => onEdit(step)}>
          Edit {title}
        </button>
      </header>
      <dl className="summary">{children}</dl>
    </section>
  );
}

/** Money with its own currency; unknown stays labelled unknown and a deliberate zero stays zero. */
function money(amount: number | null, currency: string | null, unknown = "Not provided"): string {
  if (amount === null) return unknown;
  return currency ? formatMoney(amount, currency) : String(amount);
}

/**
 * FN14: compact, complete, editable review. Active facts only. Purpose, financing amount/currency, term, timing,
 * revenue year/reporting currency and security valuation are separately scoped; pre-revenue, unknowns and all selected
 * audited years are shown accurately. Inactive lender/collateral/group fields, onboarding and the removed cross-service
 * preferences never appear. Reviewing does not submit or contact a lender.
 */
export function FinancingSummary({ values, pickers, onEdit }: Props) {
  const purposeKey = activePurposeKey(values);
  const branch = financeBranch(purposeKey);
  const purposeLabel = FINANCE_PURPOSES.find((p) => p.key === purposeKey)?.label ?? "";
  const financingCurrency = resolveFinanceCurrency(values["finance-currency"], values["finance-currency-other"]);
  const reportingCurrency = resolveFinanceCurrency(values["finance-report-currency"], values["finance-report-currency-other"]);
  const ids = financeIndustryIds(values, pickers);
  const lic = licenceState(values, ids);
  const website = financeWebsiteStatus(values);
  const timeline = str(values["finance-timeline"]);
  const termUnknown = bool(values["finance-term-unknown"]);
  const facilities = activeFinanceFacilities(values);
  const targets = activeRefinanceTargets(values);
  const years = activeAuditedYears(values);
  const turnover = activeTurnover(values);
  const profit = activeProfit(values);
  const year = activeFinancialYear(values);
  const banks = activeBanks(values);
  const holders = activeEntityHolders(values);
  const persons = financePersons(values);
  const partnership = isPartnershipForm(str(values["entity-type"]));
  const pct = percentagesApply(values);
  const secYes = securityYes(values);
  const offices = str(values.offices || values["office-status"]);
  const audited = str(values["finance-audited"]);
  const lang = str(values["relationship-manager-language"]);

  return (
    <div className="financing-summary">
      <p className="lead">
        Review your answers before checking results. Matching is not loan approval, and reviewing does not submit anything
        or contact a lender.
      </p>

      <Section title="Contact and authority" step={FINANCE_STEP.contact} onEdit={onEdit}>
        <Row label="Main contact" value={[str(values[K.name]), str(values[K.email])].filter(Boolean).join(" · ")} />
        <Row label="Capacity" value={financeCapacityLabel(values)} />
        <Row
          label="Authority"
          value={
            str(values[K.authorityStatus]) === "accepted"
              ? "Accepted"
              : values[K.declaration] === true
                ? "Declared by an authorised director / partner or member"
                : str(values[K.authorityStatus])
          }
        />
        <Row label="Authorised signatory" value={[str(values[K.signatoryName]), str(values[K.signatoryEmail])].filter(Boolean).join(" · ")} />
      </Section>

      <Section title="Entity details" step={FINANCE_STEP.entity} onEdit={onEdit}>
        <Row label="Registered entity name" value={str(values["company-name"])} />
        <Row label="Legal entity type" value={str(values["entity-type"])} />
        <Row label="Incorporation jurisdiction" value={str(values.incorporation)} />
        <Row label="Incorporation date" value={str(values["incorporation-date"])} />
        <Row
          label="Registration identifier"
          value={bool(values["registration-notissued"]) ? `None issued — ${str(values["registration-exception-reason"])}` : str(values.registration)}
        />
      </Section>

      <Section title="Business activity" step={FINANCE_STEP.business} onEdit={onEdit}>
        <Row label="Website" value={website === "available" ? str(values.website) : FINANCE_WEBSITE_STATUS.find((s) => s.value === website)?.label} />
        <Row label="Industries" value={ids.map(industryLabel).join("; ")} />
        <Row label="Business activity" value={str(values.activity)} />
        {lic.needsDetails && (
          <Row
            label="Licence / authorisation"
            value={`${str(values["licence-name"])} · ref ${str(values["licence-number"])} · ${str(values["licence-authority"])} · ${str(values["licence-jurisdiction"])}`}
          />
        )}
        {lic.clarification && <Row label="Licence" value="To be clarified" />}
        <Row label="Offices" value={offices.replace(/_/g, " ")} />
        <Row label="Employees" value={str(values.employees)} />
      </Section>

      <Section title="Financing need" step={FINANCE_STEP.need} onEdit={onEdit}>
        <Row label="Primary purpose" value={purposeLabel} />
        {purposeKey === "other" && <Row label="Purpose explanation" value={str(values["finance-other-text"])} />}
        <Row label="Financing amount" value={money(num(values["finance-amount"]), financingCurrency || null, "")} />
        <Row label="Financing currency" value={financingCurrency} />
        <Row label="Use of funds" value={str(values["finance-use"])} />
        <Row
          label="When needed"
          value={
            timelineIsSpecificDate(timeline)
              ? `On ${str(values["finance-date"])}`
              : (FINANCE_TIMELINES.find((t) => t.value === timeline)?.label ?? "")
          }
        />
        <Row label="Preferred repayment term" value={termUnknown ? "Not yet sure" : str(values["finance-term"]) ? `${str(values["finance-term"])} years` : ""} />
      </Section>

      <Section title="Business and project" step={FINANCE_STEP.project} onEdit={onEdit}>
        <Row label={financeStageLabel(purposeKey)} value={str(values["finance-stage"])} />
        {(branch === "project" || branch === "maritime") && <Row label="Project / asset location" value={str(values["finance-project-country"])} />}
        {structureApplies(values) && (
          <>
            <Row label="Financing structure" value={str(values["finance-structure"])} />
            <Row label="Quick Check preliminary preferences" value={quickCheckStructures(pickers).join(", ")} />
          </>
        )}
        {branch === "maritime" && (
          <>
            <Row label="Vessel type" value={str(values["finance-vessel-type"])} />
            <Row label="Purchase or refit" value={str(values["finance-vessel-activity"])} />
            <Row label="Intended use" value={str(values["finance-vessel-use"])} />
            <Row label="Proposed owner" value={str(values["finance-vessel-owner"])} />
          </>
        )}
        <Row label="Brief project or business update" value={str(values["finance-update"])} />
        <Row label="Revenue status" value={str(values["finance-revenue-status"])} />
        <Row label="Financial reporting currency" value={reportingCurrency} />
        {turnover !== null && <Row label={`Annual revenue / turnover${year ? ` (${year})` : ""}`} value={money(turnover, reportingCurrency || null)} />}
        {profit !== null && <Row label={`Profit or loss${year ? ` (${year})` : ""}`} value={money(profit, reportingCurrency || null)} />}
        <Row
          label="Audited statements could be provided"
          value={audited}
        />
        {audited === "Yes" && <Row label="Available audited financial years" value={years.length ? years.join(", ") : "None selected"} />}
      </Section>

      <Section title="Financing and security" step={FINANCE_STEP.security} onEdit={onEdit}>
        <Row label="Existing financing" value={str(values["finance-existing"])} />
        {existingFinancingYes(values) &&
          facilities.map((f) => (
            <Row
              key={f.index}
              label={`Facility ${f.index + 1}`}
              value={[
                f.lender,
                f.type,
                `outstanding ${money(f.amount, f.currency || null)}`,
                f.maturityUnknown ? "final repayment date not yet known" : f.maturity ? `final repayment ${f.maturity}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          ))}
        {targets.length > 0 && (
          <Row
            label="Facilities to be refinanced"
            value={targets.map((i) => `Facility ${i + 1} (${facilities.find((f) => f.index === i)?.lender ?? ""})`).join("; ")}
          />
        )}
        <Row label="Guarantees or assets available" value={str(values["finance-security"])} />
        {secYes && (
          <>
            <Row label="Security description" value={str(values["finance-security-details"])} />
            <Row label="Owned / provided by" value={str(values["finance-security-owner"])} />
            <Row
              label="Estimated value (valuation currency)"
              value={
                bool(values["finance-security-value-unknown"]) || str(values["finance-security-value"]) === ""
                  ? "Not yet known"
                  : money(
                      num(values["finance-security-value"]),
                      resolveFinanceCurrency(values["finance-security-currency"], values["finance-security-currency-other"]) || null
                    )
              }
            />
            <Row label="Already pledged or committed" value={str(values["finance-pledged"])} />
          </>
        )}
      </Section>

      <Section title="Current banking" step={FINANCE_STEP.banking} onEdit={onEdit}>
        {banks.length === 0 ? (
          <Row label="Current banking relationships" value={str(values["finance-existing-banking"]) === "Yes" ? "None named" : str(values["finance-existing-banking"]) || "Not provided"} />
        ) : (
          banks.map((b, i) => <Row key={i} label={`Institution ${i + 1}`} value={[b.name, b.country].filter(Boolean).join(" · ")} />)
        )}
      </Section>

      <Section title="Ownership and group" step={FINANCE_STEP.ownership} onEdit={onEdit}>
        <Row label="Part of a group" value={str(values.group) === "Yes" ? `Yes${str(values["group-name"]) ? ` (${str(values["group-name"])})` : ""}` : str(values.group)} />
        {partnership && <Row label="Fixed partner / member interests" value={str(values["finance-fixed-interests"])} />}
        <Row label={partnership ? "Legal-entity partners / members" : "Legal-entity shareholders"} value={str(values.corporate)} />
        {holders.map((h) => (
          <Row
            key={h.id}
            label={`Entity: ${str(h.legalName)}`}
            value={[str(h.jurisdiction), pct && str(h.interest) ? `${str(h.interest)}%` : ""].filter(Boolean).join(" · ")}
          />
        ))}
        {persons.map((p) => (
          <Row
            key={p.id}
            label={`${pct ? (partnership ? "Partner / member" : "Beneficial owner") : "Control person"}: ${str(p.fullName)}`}
            value={[
              pct ? `${str(p.ownership)}%` : str(p.basis),
              str(p.holding),
              `born ${str(p.dob)}`,
              `nationalities ${personNationalities(p, pickers).join(", ")}`,
              `resident in ${str(p.residence)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
        {pct && persons.length > 0 && <Row label="Ownership coverage" value={`${ownershipCoverage(persons).toFixed(2)}%`} />}
        <Row label="Unconfirmed ownership structure" value={str(values["ownership-clarification"])} />
      </Section>

      <Section title="Relationship language" step={FINANCE_STEP.language} onEdit={onEdit}>
        <Row label="Preferred relationship-manager language" value={lang === "Other" ? str(values["relationship-manager-language-other"]) || "Other" : lang || "No preference"} />
      </Section>
    </div>
  );
}
