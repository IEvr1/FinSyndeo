"use client";

import { useState } from "react";
import { CountryMultiSelect } from "@/components/questionnaire/CountryMultiSelect";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { IndustryMultiSelect } from "@/components/questionnaire/merchant/IndustryMultiSelect";
import { FinancingContactStep } from "@/components/questionnaire/financing/FinancingContactStep";
import { FinancingOwnership } from "@/components/questionnaire/financing/FinancingOwnership";
import { FinancingQuickCheck } from "@/components/questionnaire/financing/FinancingQuickCheck";
import {
  FieldError,
  FinanceCurrencyField,
  MoneyInput,
  RadioChoice,
  YES_NO,
  type FieldProps,
} from "@/components/questionnaire/financing/fields";
import { runFinanceWebsiteReview } from "@/components/questionnaire/financing/website-review";
import { MERCHANT_LICENCE_ANSWERS, MERCHANT_OFFICE_STATUS } from "@/lib/questionnaire/merchant-config";
import {
  FINANCE_AUDIT_AVAILABILITY,
  FINANCE_BANKING_ANSWERS,
  FINANCE_BANKS_KEY,
  FINANCE_BUSINESS_STAGES,
  FINANCE_ENTITY_TYPES,
  FINANCE_PLEDGE_STATUS,
  FINANCE_PROJECT_STAGES,
  FINANCE_PURPOSES,
  FINANCE_QC_KEYS,
  FINANCE_QC_PICKER,
  FINANCE_REVENUE_HELPER,
  FINANCE_REVENUE_STATUS,
  FINANCE_SCOPE_MESSAGE,
  FINANCE_STRUCTURES,
  FINANCE_STRUCTURE_NOTE,
  FINANCE_TIMELINES,
  FINANCE_USE_EXAMPLES,
  FINANCE_VESSEL_ACTIVITIES,
  FINANCE_WEBSITE_STATUS,
  FINANCE_LANGUAGES,
  auditYearKey,
  canonicalFinanceEntityType,
  facilityKey,
  financeBranch,
  financePurposeKey,
  financeStageLabel,
  refinanceTargetKey,
} from "@/lib/questionnaire/financing-config";
import {
  activeFinanceFacilities,
  applicableFinancialYears,
  bool,
  facilityCount,
  existingFinancingYes,
  financeIndustryIds,
  financeWebsiteStatus,
  parseJsonList,
  quickCheckStructures,
  resolveFinanceCurrency,
  str,
  timelineIsSpecificDate,
  turnoverApplies,
  type FinanceBank,
} from "@/lib/questionnaire/financing-helpers";
import { licenceState } from "@/lib/questionnaire/merchant-helpers";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = FieldProps & {
  step: number;
  pickers: CountryPickers;
  onPickerChange: (id: string, list: string[]) => void;
  applicationId?: string | null;
  guidedMode?: boolean;
  onFieldErrors?: (fields: Record<string, string>) => void;
};

type SubProps = FieldProps & { pickers: CountryPickers; onPickerChange: (id: string, list: string[]) => void };

function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ─── FN01 Entity details (66) ──────────────────────────────────────────── */

function EntityStep({ values, onChange, fieldErrors }: FieldProps) {
  const entityType = str(values["entity-type"]);
  const canonical = canonicalFinanceEntityType(entityType);
  const legacy = entityType !== "" && canonical === "";
  const notIssued = bool(values["registration-notissued"]);
  return (
    <>
      <p className="lead">Confirm the legal entity details. Anything you already gave is filled in.</p>
      <label className="field" data-field="company-name">
        <span>Registered entity name</span>
        <input value={str(values["company-name"])} onChange={(e) => onChange("company-name", e.target.value)} />
        <FieldError id="company-name" errors={fieldErrors} />
      </label>
      <label className="field" data-field="entity-type">
        <span>Legal entity type</span>
        <select value={canonical || entityType} onChange={(e) => onChange("entity-type", e.target.value)}>
          <option value="">Select…</option>
          {FINANCE_ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
          {legacy && <option value={entityType}>{entityType} (outside financing scope)</option>}
        </select>
        {legacy && <small className="hint">{FINANCE_SCOPE_MESSAGE}</small>}
        <FieldError id="entity-type" errors={fieldErrors} />
      </label>
      <div data-field="incorporation">
        <CountrySearchSelect
          id="finance-entity-incorporation"
          label="Country / jurisdiction of incorporation"
          required
          value={str(values.incorporation)}
          onChange={(v) => onChange("incorporation", v)}
        />
        <FieldError id="incorporation" errors={fieldErrors} />
      </div>
      <label className="field" data-field="incorporation-date">
        <span>Incorporation date</span>
        <input
          type="date"
          value={str(values["incorporation-date"])}
          onChange={(e) => onChange("incorporation-date", e.target.value)}
        />
        <small className="hint">A registry match is not available, so please enter the date from the certificate.</small>
        <FieldError id="incorporation-date" errors={fieldErrors} />
      </label>
      {!notIssued && (
        <label className="field" data-field="registration">
          <span>Registration number or official identifier</span>
          <input value={str(values.registration)} onChange={(e) => onChange("registration", e.target.value)} />
          <FieldError id="registration" errors={fieldErrors} />
        </label>
      )}
      <label className="checkline" data-field="registration-notissued">
        <input
          type="checkbox"
          checked={notIssued}
          onChange={(e) => {
            onChange("registration-notissued", e.target.checked);
            if (e.target.checked) onChange("registration", "");
            else onChange("registration-exception-reason", "");
          }}
        />
        <span>No official identifier is issued for this entity</span>
      </label>
      {notIssued && (
        <label className="field" data-field="registration-exception-reason">
          <span>Explain the identifier exception</span>
          <textarea
            rows={2}
            value={str(values["registration-exception-reason"])}
            onChange={(e) => onChange("registration-exception-reason", e.target.value)}
          />
          <FieldError id="registration-exception-reason" errors={fieldErrors} />
        </label>
      )}
    </>
  );
}

/* ─── FN02 Business activity (2) ────────────────────────────────────────── */

function BusinessStep({ values, pickers, onChange, onPickerChange, fieldErrors }: SubProps) {
  const status = financeWebsiteStatus(values);
  const offices = str(values.offices || values["office-status"]);
  const ids = financeIndustryIds(values, pickers);
  const lic = licenceState(values, ids);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const website = str(values.website);

  async function review() {
    setBusy(true);
    setNote("");
    const r = await runFinanceWebsiteReview({ values, pickers, onChange, onPickerChange });
    setNote(
      r.retrieved
        ? "The description was filled from the website where it was empty. Please check, amend or expand it."
        : r.message
    );
    setBusy(false);
  }

  return (
    <>
      <p className="lead">Business activity</p>
      <RadioChoice
        name="website-status"
        legend="Company website"
        value={status}
        options={FINANCE_WEBSITE_STATUS}
        error={fieldErrors?.["website-status"]}
        onChange={(v) => {
          onChange("website-status", v);
          if (v !== "available") onChange(FINANCE_QC_KEYS.websiteReviewed, false);
        }}
      />
      {status === "available" && (
        <>
          <label className="field" data-field="website">
            <span>Website URL</span>
            <input
              type="url"
              value={website}
              placeholder="https://"
              onChange={(e) => {
                onChange("website", e.target.value);
                onChange(FINANCE_QC_KEYS.websiteReviewed, false);
              }}
            />
            <FieldError id="website" errors={fieldErrors} />
          </label>
          <button type="button" className="btn mb-3" disabled={busy} onClick={() => void review()}>
            {busy ? "Reviewing…" : "Review website information"}
          </button>
        </>
      )}
      {status !== "available" && status !== "" && (
        <p className="hint">Without a usable website, please write a meaningful description of the business below.</p>
      )}

      <IndustryMultiSelect
        id={FINANCE_QC_PICKER.industries}
        label="Industries"
        hint="Select every activity that applies. Shipping as an industry is separate from a maritime financing request."
        value={ids}
        onChange={(next) => onPickerChange(FINANCE_QC_PICKER.industries, next)}
        error={fieldErrors?.[FINANCE_QC_PICKER.industries]}
      />

      <label className="field" data-field="activity">
        <span>Business activity description</span>
        <textarea
          rows={5}
          value={str(values.activity)}
          onChange={(e) => {
            onChange("activity", e.target.value);
            // Editing counts as reviewing the description for the current website.
            if (status === "available" && website) onChange("finance-activity-confirmed-for", website);
          }}
          placeholder="Products or services, customers, how revenue is earned and how the business operates."
        />
        <small className="hint">A short factual summary of 2–5 sentences. You can amend or expand it.</small>
        <FieldError id="activity" errors={fieldErrors} />
      </label>
      {note && <p className="hint">{note}</p>}

      {lic.asksRequirement && (
        <RadioChoice
          name="licence"
          legend="Is a licence or authorisation required for this activity?"
          value={str(values.licence)}
          options={MERCHANT_LICENCE_ANSWERS}
          error={fieldErrors?.licence}
          onChange={(v) => onChange("licence", v)}
        />
      )}
      {(lic.needsDetails || (lic.mode === "required" && lic.clarification)) && (
        <div className="panel">
          <h3 className="mt-0">Licence or authorisation details</h3>
          {lic.needsDetails && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(
                [
                  ["licence-name", "Licence / authorisation name"],
                  ["licence-number", "Licence reference / number"],
                  ["licence-authority", "Issuing authority"],
                  ["licence-jurisdiction", "Jurisdiction"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="field" data-field={key}>
                  <span>{label}</span>
                  <input value={str(values[key])} onChange={(e) => onChange(key, e.target.value)} />
                  <FieldError id={key} errors={fieldErrors} />
                </label>
              ))}
            </div>
          )}
          {lic.needsDetails && (
            <>
              <label className="checkline">
                <input
                  type="checkbox"
                  checked={bool(values["licence-holder-different"])}
                  onChange={(e) => onChange("licence-holder-different", e.target.checked)}
                />
                <span>The licence is held by a different legal entity</span>
              </label>
              {bool(values["licence-holder-different"]) && (
                <label className="field" data-field="licence-holder">
                  <span>Actual licence holder (legal name)</span>
                  <input value={str(values["licence-holder"])} onChange={(e) => onChange("licence-holder", e.target.value)} />
                  <FieldError id="licence-holder" errors={fieldErrors} />
                </label>
              )}
            </>
          )}
          {lic.mode === "required" && (
            <label className="checkline">
              <input
                type="checkbox"
                checked={bool(values["licence-unresolved"])}
                onChange={(e) => onChange("licence-unresolved", e.target.checked)}
              />
              <span>The licence details are not yet available (goes to clarification)</span>
            </label>
          )}
          <p className="hint">Permissions are verified separately; a statement here or on a website is not treated as verified.</p>
        </div>
      )}

      <RadioChoice
        name="offices"
        legend="Offices"
        value={offices}
        options={MERCHANT_OFFICE_STATUS}
        error={fieldErrors?.offices}
        onChange={(v) => {
          onChange("offices", v);
          onChange("office-status", v);
        }}
      />
      {offices === "other_countries" && (
        <div data-field="operating-countries">
          <CountryMultiSelect
            id="operating-countries"
            label="Other operating countries"
            required
            value={pickers["operating-countries"] ?? pickers["office-countries"] ?? []}
            onChange={(next) => {
              onPickerChange("operating-countries", next);
              onPickerChange("office-countries", next);
            }}
          />
          <FieldError id="operating-countries" errors={fieldErrors} />
        </div>
      )}
      <label className="field" data-field="employees">
        <span>Number of employees</span>
        <input
          value={str(values.employees)}
          onChange={(e) => onChange("employees", e.target.value)}
          placeholder="e.g. 12 or 1–5"
        />
        <FieldError id="employees" errors={fieldErrors} />
      </label>
    </>
  );
}

/* ─── FN03–FN04 Financing need (12) ─────────────────────────────────────── */

function NeedStep({ values, onChange, fieldErrors }: FieldProps) {
  const purposeKey = financePurposeKey(str(values["finance-purpose"]));
  const timeline = str(values["finance-timeline"]);
  const termUnknown = bool(values["finance-term-unknown"]);
  const purposeMeta = FINANCE_PURPOSES.find((p) => p.key === purposeKey);
  const currency = resolveFinanceCurrency(values["finance-currency"], values["finance-currency-other"]);

  return (
    <>
      <label className="field" data-field="finance-purpose">
        <span>What is the primary purpose of the financing?</span>
        <select id="finance-purpose" value={purposeKey} onChange={(e) => onChange("finance-purpose", e.target.value)}>
          <option value="">Select…</option>
          {FINANCE_PURPOSES.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>
        {purposeMeta && "helper" in purposeMeta && purposeMeta.helper ? <small className="hint">{purposeMeta.helper}</small> : null}
        <FieldError id="finance-purpose" errors={fieldErrors} />
      </label>

      {purposeKey === "other" && (
        <label className="field" data-field="finance-other-text">
          <span>Please explain the purpose</span>
          <textarea
            id="finance-other-text"
            rows={3}
            value={str(values["finance-other-text"])}
            onChange={(e) => onChange("finance-other-text", e.target.value)}
          />
          <small className="hint">
            Other is reviewed for a supported product. It does not produce a confirmed match by itself.
          </small>
          <FieldError id="finance-other-text" errors={fieldErrors} />
        </label>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <MoneyInput
          id="finance-amount"
          label="Financing amount"
          value={str(values["finance-amount"])}
          currency={currency || undefined}
          onChange={(v) => onChange("finance-amount", v)}
          error={fieldErrors?.["finance-amount"]}
        />
        <FinanceCurrencyField
          id="finance-currency"
          label="Financing currency"
          choice={str(values["finance-currency"])}
          other={str(values["finance-currency-other"])}
          onChoice={(v) => onChange("finance-currency", v)}
          onOther={(v) => onChange("finance-currency-other", v)}
          error={fieldErrors?.["finance-currency"]}
          hint="This is separate from your reporting, facility and valuation currencies."
        />
      </div>

      <label className="field" data-field="finance-use">
        <span>How will the funds be used?</span>
        <textarea
          id="finance-use"
          rows={3}
          placeholder={FINANCE_USE_EXAMPLES[purposeKey] ?? FINANCE_USE_EXAMPLES.other}
          value={str(values["finance-use"])}
          onChange={(e) => onChange("finance-use", e.target.value)}
        />
        <FieldError id="finance-use" errors={fieldErrors} />
      </label>

      <label className="field" data-field="finance-timeline">
        <span>When do you need the financing?</span>
        <select
          id="finance-timeline"
          value={timeline}
          onChange={(e) => {
            onChange("finance-timeline", e.target.value);
            // Changing the answer deactivates an obsolete specific date.
            if (!timelineIsSpecificDate(e.target.value)) onChange("finance-date", "");
          }}
        >
          <option value="">Select…</option>
          {FINANCE_TIMELINES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <FieldError id="finance-timeline" errors={fieldErrors} />
      </label>
      {timelineIsSpecificDate(timeline) && (
        <label className="field" data-field="finance-date">
          <span>Date financing is needed</span>
          <input type="date" value={str(values["finance-date"])} onChange={(e) => onChange("finance-date", e.target.value)} />
          <FieldError id="finance-date" errors={fieldErrors} />
        </label>
      )}

      <div className="field" data-field="finance-term">
        <label className="field">
          <span>Preferred repayment term (years)</span>
          <input
            id="finance-term"
            type="number"
            min={0.1}
            step="0.5"
            disabled={termUnknown}
            value={termUnknown ? "" : str(values["finance-term"])}
            onChange={(e) => onChange("finance-term", e.target.value)}
          />
        </label>
        <label className="checkline">
          <input
            type="checkbox"
            checked={termUnknown}
            onChange={(e) => {
              onChange("finance-term-unknown", e.target.checked);
              if (e.target.checked) onChange("finance-term", "");
            }}
          />
          <span>I am not yet sure of the repayment term</span>
        </label>
        <small className="hint">Availability remains subject to lender assessment.</small>
        <FieldError id="finance-term" errors={fieldErrors} />
      </div>
    </>
  );
}

/* ─── FN05–FN07 Business and project (13) ──────────────────────────────── */

function ProjectStep({ values, pickers, onChange, fieldErrors }: SubProps) {
  const purposeKey = financePurposeKey(str(values["finance-purpose"]));
  const branch = financeBranch(purposeKey);
  const stageOptions: readonly string[] = branch === "business" || branch === "general" ? FINANCE_BUSINESS_STAGES : FINANCE_PROJECT_STAGES;
  const revenueStatus = str(values["finance-revenue-status"]);
  const turnoverShown = turnoverApplies(values);
  const years = applicableFinancialYears(values);
  const audited = str(values["finance-audited"]);
  const qcStructures = quickCheckStructures(pickers);
  const reportCurrency = resolveFinanceCurrency(values["finance-report-currency"], values["finance-report-currency-other"]);
  const hasFigure = (turnoverShown && str(values["finance-revenue"]) !== "") || str(values["finance-profit"]) !== "";
  const structure = str(values["finance-structure"]);

  return (
    <>
      <p className="lead">Business and project</p>

      <label className="field" data-field="finance-stage">
        <span>{financeStageLabel(purposeKey)}</span>
        <select id="finance-stage" value={str(values["finance-stage"])} onChange={(e) => onChange("finance-stage", e.target.value)}>
          <option value="">Select…</option>
          {stageOptions.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {(branch === "business" || branch === "general") && (
          <small className="hint">The business stage does not prove revenue status.</small>
        )}
        <FieldError id="finance-stage" errors={fieldErrors} />
      </label>

      {(branch === "project" || branch === "maritime") && (
        <div data-field="finance-project-country">
          <CountrySearchSelect
            id="finance-project-country-select"
            label="Project / asset location"
            required
            value={str(values["finance-project-country"])}
            onChange={(v) => onChange("finance-project-country", v)}
          />
          <FieldError id="finance-project-country" errors={fieldErrors} />
        </div>
      )}

      {purposeKey === "project_finance" && (
        <fieldset className="field" data-field="finance-structure">
          <legend className="field-label">Financing structure</legend>
          {qcStructures.length > 1 && (
            <p className="hint mb-2">
              {FINANCE_STRUCTURE_NOTE} Quick Check preliminary preferences: {qcStructures.join(", ")}.
            </p>
          )}
          <div className="flex flex-wrap gap-5">
            {FINANCE_STRUCTURES.map((s) => (
              <label key={s} className="checkline">
                <input type="radio" name="finance-structure" checked={structure === s} onChange={() => onChange("finance-structure", s)} />
                <span>{s}</span>
              </label>
            ))}
          </div>
          <small className="hint">
            Debt and equity financing means one offering supports the combined structure; separate debt-only and
            equity-only products do not.
          </small>
          <FieldError id="finance-structure" errors={fieldErrors} />
        </fieldset>
      )}

      {branch === "maritime" && (
        <div className="panel nested-panel">
          <h3 className="mt-0">Vessel / investment details (optional)</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="field">
              <span>Vessel type</span>
              <input
                value={str(values["finance-vessel-type"])}
                onChange={(e) => onChange("finance-vessel-type", e.target.value)}
                placeholder="e.g. bulk carrier, tanker, container ship"
              />
            </label>
            <label className="field">
              <span>Purchase or refit</span>
              <select value={str(values["finance-vessel-activity"])} onChange={(e) => onChange("finance-vessel-activity", e.target.value)}>
                <option value="">Select…</option>
                {FINANCE_VESSEL_ACTIVITIES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Intended use</span>
              <input value={str(values["finance-vessel-use"])} onChange={(e) => onChange("finance-vessel-use", e.target.value)} />
            </label>
            <label className="field">
              <span>Proposed owner</span>
              <input value={str(values["finance-vessel-owner"])} onChange={(e) => onChange("finance-vessel-owner", e.target.value)} />
            </label>
          </div>
        </div>
      )}

      <label className="field" data-field="finance-update">
        <span>Brief project or business update</span>
        <textarea rows={3} value={str(values["finance-update"])} onChange={(e) => onChange("finance-update", e.target.value)} />
      </label>

      <section className="panel" data-field="finance-financial-status">
        <h2 className="mt-0">Financial status</h2>
        <RadioChoice
          name="finance-revenue-status"
          legend="Revenue status"
          value={revenueStatus}
          options={FINANCE_REVENUE_STATUS.map((s) => ({ value: s, label: s }))}
          error={fieldErrors?.["finance-revenue-status"]}
          onChange={(v) => onChange("finance-revenue-status", v)}
          helper={
            revenueStatus === "Information not yet available"
              ? "Unknown stays unknown: it cannot prove a lender's revenue threshold."
              : undefined
          }
        />
        <FinanceCurrencyField
          id="finance-report-currency"
          label="Financial reporting currency"
          choice={str(values["finance-report-currency"])}
          other={str(values["finance-report-currency-other"])}
          onChoice={(v) => onChange("finance-report-currency", v)}
          onOther={(v) => onChange("finance-report-currency-other", v)}
          error={fieldErrors?.["finance-report-currency"]}
          hint="Your original amounts keep this currency. It is separate from the financing currency."
        />
        <label className="field">
          <span>Financial year ends in (optional, default December)</span>
          <select value={str(values["finance-fy-end-month"])} onChange={(e) => onChange("finance-fy-end-month", e.target.value)}>
            <option value="">December</option>
            {["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November"].map(
              (m, i) => (
                <option key={m} value={String(i + 1)}>
                  {m}
                </option>
              )
            )}
          </select>
        </label>

        {revenueStatus === "Pre-revenue / no revenue yet" ? (
          <p className="hint">Pre-revenue is recorded as stated. No historical turnover is requested.</p>
        ) : (
          <MoneyInput
            id="finance-revenue"
            label="Latest annual revenue / turnover (optional)"
            value={str(values["finance-revenue"])}
            currency={reportCurrency || undefined}
            onChange={(v) => onChange("finance-revenue", v)}
            error={fieldErrors?.["finance-revenue"]}
            hint={FINANCE_REVENUE_HELPER}
          />
        )}
        <MoneyInput
          id="finance-profit"
          label="Profit or loss for the same financial year (optional)"
          value={str(values["finance-profit"])}
          currency={reportCurrency || undefined}
          allowNegative
          onChange={(v) => onChange("finance-profit", v)}
          error={fieldErrors?.["finance-profit"]}
          hint="Enter a loss as a negative number. Zero is a genuine zero; leaving it blank means not provided."
        />
        {(hasFigure || str(values["finance-revenue-year"])) && (
          <label className="field" data-field="finance-revenue-year">
            <span>Financial year for these figures</span>
            <select value={str(values["finance-revenue-year"])} onChange={(e) => onChange("finance-revenue-year", e.target.value)}>
              <option value="">Select…</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
            <FieldError id="finance-revenue-year" errors={fieldErrors} />
          </label>
        )}
      </section>

      <section className="panel" data-field="finance-audited">
        <h2 className="mt-0">Audited financial statements</h2>
        <RadioChoice
          name="finance-audited"
          legend="Could audited financial statements be provided if requested by a lender?"
          value={audited}
          options={FINANCE_AUDIT_AVAILABILITY}
          error={fieldErrors?.["finance-audited"]}
          onChange={(v) => onChange("finance-audited", v)}
          helper="This records availability only. No statements are uploaded now."
        />
        {audited === "Yes" && (
          <fieldset className="field spaced-checks" data-field="finance-audit-years">
            <legend className="field-label">Available audited financial years</legend>
            <div className="checks-grid">
              {years.map((y) => (
                <label key={y} className="checkline">
                  <input
                    type="checkbox"
                    checked={bool(values[auditYearKey(y)])}
                    onChange={(e) => onChange(auditYearKey(y), e.target.checked)}
                  />
                  <span>{y}</span>
                </label>
              ))}
            </div>
            <small className="hint">
              A tick records stated availability, not receipt, validation or consent to disclose. Select the years that
              are actually available.
            </small>
            <FieldError id="finance-audit-years" errors={fieldErrors} />
          </fieldset>
        )}
      </section>
    </>
  );
}

/* ─── FN08–FN09 Financing and security (14) ────────────────────────────── */

function removeFacility(values: QuestionnaireValues, onChange: (k: string, v: FieldValue) => void, index: number) {
  const count = facilityCount(values);
  const fields = ["lender", "type", "amount", "currency", "currency-other", "maturity", "maturity-unknown"];
  for (let i = index; i < count; i += 1) {
    for (const f of fields) {
      const next = i + 1 < count ? values[facilityKey(i + 1, f)] : undefined;
      onChange(facilityKey(i, f), (next ?? (f === "maturity-unknown" ? false : "")) as FieldValue);
    }
    onChange(refinanceTargetKey(i), i + 1 < count ? bool(values[refinanceTargetKey(i + 1)]) : false);
  }
  onChange("finance-facility-count", String(Math.max(1, count - 1)));
}

function SecurityStep({ values, onChange, fieldErrors }: FieldProps) {
  const existing = str(values["finance-existing"]);
  const security = str(values["finance-security"]);
  const purposeKey = financePurposeKey(str(values["finance-purpose"]));
  const count = facilityCount(values);
  const declared = activeFinanceFacilities(values);
  const valueUnknown = bool(values["finance-security-value-unknown"]);

  return (
    <>
      <p className="lead">Financing and security</p>

      <section className="panel" data-field="finance-existing">
        <h2 className="mt-0">Existing financing</h2>
        <RadioChoice
          name="finance-existing"
          legend="Does the company have existing financing?"
          value={existing}
          options={YES_NO}
          error={fieldErrors?.["finance-existing"]}
          onChange={(v) => {
            onChange("finance-existing", v);
            // Yes -> No keeps old facility rows as inactive history; they leave review and matching.
            if (v === "Yes" && !str(values["finance-facility-count"])) onChange("finance-facility-count", "1");
          }}
        />
        {existing === "Yes" && (
          <div data-field="finance-facilities">
            {Array.from({ length: count }, (_, i) => (
              <div key={i} className="panel nested-panel mb-3">
                <div className="flex justify-between items-center gap-3 mb-2">
                  <h3 className="mt-0 mb-0">Facility {i + 1}</h3>
                  {count > 1 && (
                    <button type="button" className="mini" onClick={() => removeFacility(values, onChange, i)}>
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="field" data-field={facilityKey(i, "lender")}>
                    <span>Lender</span>
                    <input value={str(values[facilityKey(i, "lender")])} onChange={(e) => onChange(facilityKey(i, "lender"), e.target.value)} />
                    <FieldError id={facilityKey(i, "lender")} errors={fieldErrors} />
                  </label>
                  <label className="field" data-field={facilityKey(i, "type")}>
                    <span>Financing type</span>
                    <input
                      value={str(values[facilityKey(i, "type")])}
                      placeholder="e.g. term loan, revolving credit, leasing"
                      onChange={(e) => onChange(facilityKey(i, "type"), e.target.value)}
                    />
                    <FieldError id={facilityKey(i, "type")} errors={fieldErrors} />
                  </label>
                  <MoneyInput
                    id={facilityKey(i, "amount")}
                    label="Outstanding amount"
                    value={str(values[facilityKey(i, "amount")])}
                    currency={resolveFinanceCurrency(values[facilityKey(i, "currency")], values[facilityKey(i, "currency-other")]) || undefined}
                    onChange={(v) => onChange(facilityKey(i, "amount"), v)}
                    error={fieldErrors?.[facilityKey(i, "amount")]}
                  />
                  <FinanceCurrencyField
                    id={facilityKey(i, "currency")}
                    label="Facility currency"
                    choice={str(values[facilityKey(i, "currency")])}
                    other={str(values[facilityKey(i, "currency-other")])}
                    onChoice={(v) => onChange(facilityKey(i, "currency"), v)}
                    onOther={(v) => onChange(facilityKey(i, "currency-other"), v)}
                    error={fieldErrors?.[facilityKey(i, "currency")]}
                  />
                </div>
                <label className="field" data-field={facilityKey(i, "maturity")}>
                  <span>Final repayment date</span>
                  <input
                    type="date"
                    disabled={bool(values[facilityKey(i, "maturity-unknown")])}
                    value={bool(values[facilityKey(i, "maturity-unknown")]) ? "" : str(values[facilityKey(i, "maturity")])}
                    onChange={(e) => onChange(facilityKey(i, "maturity"), e.target.value)}
                  />
                  <FieldError id={facilityKey(i, "maturity")} errors={fieldErrors} />
                </label>
                <label className="checkline">
                  <input
                    type="checkbox"
                    checked={bool(values[facilityKey(i, "maturity-unknown")])}
                    onChange={(e) => {
                      onChange(facilityKey(i, "maturity-unknown"), e.target.checked);
                      if (e.target.checked) onChange(facilityKey(i, "maturity"), "");
                    }}
                  />
                  <span>Final repayment date is not yet known</span>
                </label>
              </div>
            ))}
            {count < 10 && (
              <button type="button" className="btn mb-2" onClick={() => onChange("finance-facility-count", String(count + 1))}>
                Add facility
              </button>
            )}
            <FieldError id="finance-facilities" errors={fieldErrors} />
            <p className="hint">No account numbers or financing documents are requested.</p>

            {purposeKey === "refinancing" && declared.length > 0 && (
              <fieldset className="field spaced-checks">
                <legend className="field-label">Which facilities would be refinanced, if any</legend>
                <div className="flex flex-col gap-2">
                  {declared.map((f) => (
                    <label key={f.index} className="checkline">
                      <input
                        type="checkbox"
                        checked={bool(values[refinanceTargetKey(f.index)])}
                        onChange={(e) => onChange(refinanceTargetKey(f.index), e.target.checked)}
                      />
                      <span>
                        Facility {f.index + 1}: {f.lender || "lender not named"}
                        {f.type ? ` · ${f.type}` : ""}
                      </span>
                    </label>
                  ))}
                </div>
                <small className="hint">If you do not choose any, the target stays open for clarification.</small>
              </fieldset>
            )}
          </div>
        )}
        {existing === "No" && purposeKey === "refinancing" && (
          <p className="field-error" role="alert">
            Refinancing is selected but no existing financing is declared. Add the facility to be refinanced, or change the
            financing purpose.
          </p>
        )}
      </section>

      <section className="panel" data-field="finance-security">
        <h2 className="mt-0">Security</h2>
        <RadioChoice
          name="finance-security"
          legend="Are guarantees or assets available to support the financing?"
          value={security}
          options={YES_NO}
          error={fieldErrors?.["finance-security"]}
          onChange={(v) => onChange("finance-security", v)}
          helper="Answering No is not a confirmed lender acceptance of unsecured financing."
        />
        {security === "Yes" && (
          <>
            <label className="field" data-field="finance-security-details">
              <span>Describe the assets or guarantees</span>
              <textarea
                rows={3}
                value={str(values["finance-security-details"])}
                onChange={(e) => onChange("finance-security-details", e.target.value)}
              />
              <FieldError id="finance-security-details" errors={fieldErrors} />
            </label>
            <label className="field" data-field="finance-security-owner">
              <span>Who owns or provides the security?</span>
              <input value={str(values["finance-security-owner"])} onChange={(e) => onChange("finance-security-owner", e.target.value)} />
              <FieldError id="finance-security-owner" errors={fieldErrors} />
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <MoneyInput
                id="finance-security-value"
                label="Estimated value (where available)"
                value={valueUnknown ? "" : str(values["finance-security-value"])}
                currency={resolveFinanceCurrency(values["finance-security-currency"], values["finance-security-currency-other"]) || undefined}
                onChange={(v) => onChange("finance-security-value", v)}
                error={fieldErrors?.["finance-security-value"]}
                hint="A stated value is not a verified valuation or proof of title. Zero and unknown are different."
              />
              <FinanceCurrencyField
                id="finance-security-currency"
                label="Valuation currency"
                choice={str(values["finance-security-currency"])}
                other={str(values["finance-security-currency-other"])}
                onChoice={(v) => onChange("finance-security-currency", v)}
                onOther={(v) => onChange("finance-security-currency-other", v)}
                error={fieldErrors?.["finance-security-currency"]}
              />
            </div>
            <label className="checkline">
              <input
                type="checkbox"
                checked={valueUnknown}
                onChange={(e) => {
                  onChange("finance-security-value-unknown", e.target.checked);
                  if (e.target.checked) onChange("finance-security-value", "");
                }}
              />
              <span>The value is not yet known</span>
            </label>
            <RadioChoice
              name="finance-pledged"
              legend="Are these assets already pledged or committed as security?"
              value={str(values["finance-pledged"])}
              options={FINANCE_PLEDGE_STATUS.map((s) => ({ value: s, label: s }))}
              error={fieldErrors?.["finance-pledged"]}
              onChange={(v) => onChange("finance-pledged", v)}
              helper="Partly and Not sure keep assessment conditions; they are not treated as unencumbered."
            />
          </>
        )}
      </section>
    </>
  );
}

/* ─── FN10 Current banking (39) ─────────────────────────────────────────── */

function BankingStep({ values, onChange, fieldErrors }: FieldProps) {
  const answer = str(values["finance-existing-banking"]);
  const banks = parseJsonList<FinanceBank>(values[FINANCE_BANKS_KEY]);
  const save = (next: FinanceBank[]) => onChange(FINANCE_BANKS_KEY, JSON.stringify(next));
  return (
    <>
      <p className="lead">Current banking relationships (optional)</p>
      <RadioChoice
        name="finance-existing-banking"
        legend="Does the company currently bank with any institution?"
        value={(FINANCE_BANKING_ANSWERS as readonly string[]).includes(answer) ? answer : ""}
        options={FINANCE_BANKING_ANSWERS.map((s) => ({ value: s, label: s }))}
        onChange={(v) => onChange("finance-existing-banking", v)}
        helper="You can skip this page. Existing banking context does not exclude institutions or authorise contact."
      />
      {answer === "Yes" && (
        <div data-field={FINANCE_BANKS_KEY}>
          {banks.map((b, i) => (
            <div key={b.id} className="panel nested-panel mb-3">
              <div className="flex justify-between items-center gap-3 mb-2">
                <h3 className="mt-0 mb-0">Institution {i + 1}</h3>
                <button type="button" className="mini" onClick={() => save(banks.filter((x) => x.id !== b.id))}>
                  Remove
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="field" data-field={`finance-bank-${b.id}-name`}>
                  <span>Institution name</span>
                  <input value={b.name ?? ""} onChange={(e) => save(banks.map((x) => (x.id === b.id ? { ...x, name: e.target.value } : x)))} />
                  <FieldError id={`finance-bank-${b.id}-name`} errors={fieldErrors} />
                </label>
                <div>
                  <CountrySearchSelect
                    id={`finance-bank-country-${b.id}`}
                    label="Country (optional)"
                    value={b.country ?? ""}
                    onChange={(v) => save(banks.map((x) => (x.id === b.id ? { ...x, country: v } : x)))}
                  />
                </div>
              </div>
            </div>
          ))}
          <button type="button" className="btn mb-2" onClick={() => save([...banks, { id: newId("bank"), name: "", country: "" }])}>
            Add institution
          </button>
        </div>
      )}
    </>
  );
}

/* ─── FN13 Relationship language (5) ───────────────────────────────────── */

function LanguageStep({ values, onChange, fieldErrors }: FieldProps) {
  const lang = str(values["relationship-manager-language"]);
  return (
    <>
      <p className="lead">Relationship language</p>
      <label className="field" data-field="relationship-manager-language">
        <span>Preferred relationship-manager language (optional)</span>
        <select value={lang} onChange={(e) => onChange("relationship-manager-language", e.target.value)}>
          <option value="">No preference</option>
          {FINANCE_LANGUAGES.filter((l) => l !== "No preference").map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {lang === "Other" && (
        <label className="field" data-field="relationship-manager-language-other">
          <span>Please specify the language</span>
          <input
            value={str(values["relationship-manager-language-other"])}
            onChange={(e) => onChange("relationship-manager-language-other", e.target.value)}
          />
          <FieldError id="relationship-manager-language-other" errors={fieldErrors} />
        </label>
      )}
      <p className="hint">
        Contact is by email through the platform. Entering contact information does not authorise disclosure or an
        introduction.
      </p>
    </>
  );
}

/* ─── dispatcher ───────────────────────────────────────────────────────── */

export function FinancingSteps({
  step,
  values,
  pickers,
  onChange,
  onPickerChange,
  fieldErrors,
  applicationId = null,
  guidedMode,
  onFieldErrors,
}: Props) {
  switch (step) {
    case 64:
      return (
        <FinancingQuickCheck
          values={values}
          pickers={pickers}
          onChange={onChange}
          onPickerChange={onPickerChange}
          fieldErrors={fieldErrors}
          onFieldErrors={onFieldErrors}
          guidedMode={guidedMode}
          applicationId={applicationId}
        />
      );
    case 65:
      return <FinancingContactStep applicationId={applicationId} values={values} onChange={onChange} fieldErrors={fieldErrors} />;
    case 66:
      return <EntityStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
    case 2:
      return <BusinessStep values={values} pickers={pickers} onChange={onChange} onPickerChange={onPickerChange} fieldErrors={fieldErrors} />;
    case 12:
      return <NeedStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
    case 13:
      return <ProjectStep values={values} pickers={pickers} onChange={onChange} onPickerChange={onPickerChange} fieldErrors={fieldErrors} />;
    case 14:
      return <SecurityStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
    case 39:
      return <BankingStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
    case 4:
      return (
        <FinancingOwnership
          values={values}
          pickers={pickers}
          onChange={onChange}
          onPickerChange={onPickerChange}
          fieldErrors={fieldErrors}
        />
      );
    case 5:
      return <LanguageStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
    default:
      return null;
  }
}

/** Exposed for tests/UI: whether existing financing rows are currently active. */
export { existingFinancingYes };
