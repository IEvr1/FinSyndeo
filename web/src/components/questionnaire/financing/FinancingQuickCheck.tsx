"use client";

import { useMemo, useState } from "react";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { FutureProviderOptIn } from "@/components/questionnaire/merchant/FutureProviderOptIn";
import { IndustryMultiSelect } from "@/components/questionnaire/merchant/IndustryMultiSelect";
import {
  FieldError,
  FinanceCurrencyField,
  MoneyInput,
  RadioChoice,
  type FieldProps,
} from "@/components/questionnaire/financing/fields";
import { runFinanceWebsiteReview } from "@/components/questionnaire/financing/website-review";
import { addDaysIso, RENEWAL_DAYS } from "@/lib/commercial/introduction-fees";
import { feeSummaryCopy } from "@/lib/commercial/introduction-fees";
import {
  FINANCE_ENTITY_TYPES,
  FINANCE_PURPOSES,
  FINANCE_QC_KEYS,
  FINANCE_QC_NOTICE,
  FINANCE_QC_PICKER,
  FINANCE_QC_PURPOSES,
  FINANCE_STRUCTURES,
  FINANCE_SCOPE_MESSAGE,
  canonicalFinanceEntityType,
  financePurposeKey,
} from "@/lib/questionnaire/financing-config";
import {
  financeIndustryIds,
  positiveAmount,
  quickCheckStructures,
  resolveFinanceCurrency,
  str,
} from "@/lib/questionnaire/financing-helpers";
import { validateFinancingQuickCheck } from "@/lib/questionnaire/validate-financing";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = FieldProps & {
  pickers: CountryPickers;
  onPickerChange: (id: string, list: string[]) => void;
  onFieldErrors?: (fields: Record<string, string>) => void;
  guidedMode?: boolean;
  applicationId?: string | null;
};

type QcResult = {
  notice: string;
  fees: string;
  noOptions: boolean;
  aggregates: {
    byInstitutionType: Record<string, number | "suppressed">;
    locations: Array<{ country: string; count: number | "suppressed" }>;
    locationsByType?: Record<string, Array<{ country: string; count: number }>>;
  };
};

const TYPE_LABELS: Record<string, string> = {
  bank: "Banks",
  non_bank: "Non-bank institutions",
  tools: "Tools / infrastructure",
};

function fmtCount(n: number | "suppressed" | undefined): string {
  if (n === undefined) return "0";
  return n === "suppressed" ? "fewer than 3" : String(n);
}

/** The answers sent to the server (also the change-detection hash). The full form reads the same keys. */
export function financingQuickCheckAnswers(values: QuestionnaireValues, pickers: CountryPickers) {
  return {
    jurisdiction: str(values.incorporation),
    entityType: canonicalFinanceEntityType(str(values["entity-type"])) || str(values["entity-type"]),
    industries: financeIndustryIds(values, pickers),
    purpose: financePurposeKey(str(values["finance-purpose"])),
    amount: positiveAmount(values["finance-amount"]),
    currency: resolveFinanceCurrency(values["finance-currency"], values["finance-currency-other"]),
    structures: financePurposeKey(str(values["finance-purpose"])) === "project_finance" ? quickCheckStructures(pickers) : [],
    scopeTypes: pickers[FINANCE_QC_PICKER.scopeTypes] ?? [],
    scopeCountries: pickers[FINANCE_QC_PICKER.scopeCountries] ?? [],
  };
}

/**
 * FN00: Quick Check. Website first (Review website / Continue without a website), editable suggestions for identity,
 * activity and industries, then the primary financing purpose, amount and currency. Manual and AI-guided use the same
 * controls and answer keys; results are anonymous aggregates and are labelled preliminary.
 */
export function FinancingQuickCheck({
  values,
  pickers,
  onChange,
  onPickerChange,
  fieldErrors,
  onFieldErrors,
  guidedMode,
  applicationId = null,
}: Props) {
  const [result, setResult] = useState<QcResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scopeOpen, setScopeOpen] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMsg, setReviewMsg] = useState("");

  const ids = financeIndustryIds(values, pickers);
  const holding = ids.includes("holding_investment");
  const answers = useMemo(() => financingQuickCheckAnswers(values, pickers), [values, pickers]);
  const hashAnswers = JSON.stringify({ ...answers, scopeTypes: undefined, scopeCountries: undefined });
  const runAt = str(values[FINANCE_QC_KEYS.runAt]);
  const savedAt = str(values[FINANCE_QC_KEYS.savedAt]);
  const lastHash = str(values[FINANCE_QC_KEYS.hash]);
  const refreshDate = runAt ? addDaysIso(new Date(runAt), RENEWAL_DAYS) : "";
  const changedSinceRun = lastHash !== "" && lastHash !== hashAnswers;
  const refreshLocked = Boolean(runAt && savedAt && !changedSinceRun && new Date(refreshDate) > new Date());
  const website = str(values.website);
  const decision = str(values[FINANCE_QC_KEYS.websiteDecision]);
  const purposeKey = financePurposeKey(str(values["finance-purpose"]));
  const structures = quickCheckStructures(pickers);
  const entityType = str(values["entity-type"]);
  const legacyType = entityType && !canonicalFinanceEntityType(entityType);
  const currencyChoice = str(values["finance-currency"]);
  const currencyCode = resolveFinanceCurrency(values["finance-currency"], values["finance-currency-other"]);

  async function reviewWebsite() {
    setReviewBusy(true);
    setReviewMsg("");
    const r = await runFinanceWebsiteReview({ values, pickers, onChange, onPickerChange, identity: true });
    setReviewMsg(r.message);
    setReviewBusy(false);
  }

  async function run() {
    const check = validateFinancingQuickCheck(values, pickers);
    onFieldErrors?.(check?.fields ?? {});
    if (check) {
      setError(check.message);
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/public/quick-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ route: "financing", answers }),
      });
      const data = (await res.json()) as QcResult & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Quick Check could not run. Please try again.");
        return;
      }
      setResult(data);
      onChange(FINANCE_QC_KEYS.runAt, new Date().toISOString());
      onChange(FINANCE_QC_KEYS.hash, hashAnswers);
      onChange(FINANCE_QC_KEYS.noOptions, data.noOptions);
    } finally {
      setBusy(false);
    }
  }

  const types = Object.keys(result?.aggregates.byInstitutionType ?? {}).filter(
    (t) => (result?.aggregates.byInstitutionType[t] ?? 0) !== 0
  );
  const selectedTypes = pickers[FINANCE_QC_PICKER.scopeTypes] ?? [];
  const selectedCountries = pickers[FINANCE_QC_PICKER.scopeCountries] ?? [];
  const activeTypes = selectedTypes.length ? selectedTypes : types;
  const relevantCountries = Array.from(
    new Set(activeTypes.flatMap((t) => (result?.aggregates.locationsByType?.[t] ?? []).map((l) => l.country)))
  ).sort();

  return (
    <>
      <p className="lead">
        Start with Quick Check.{" "}
        {guidedMode
          ? "Typed guidance: answer in order. The same questions, criteria and rules as the manual form are used."
          : "A few preliminary answers show roughly what is available."}{" "}
        After Quick Check and your authority step, the full questionnaire opens with your answers filled in.
      </p>

      <div className="level-toggle mb-3" role="group" aria-label="Quick Check mode">
        {(["manual", "guided"] as const).map((m) => (
          <label key={m}>
            <input
              type="radio"
              name="finance-qc-mode"
              checked={(str(values[FINANCE_QC_KEYS.mode]) || (guidedMode ? "guided" : "manual")) === m}
              onChange={() => onChange(FINANCE_QC_KEYS.mode, m)}
            />
            {m === "manual" ? "Manual" : "AI-guided"}
          </label>
        ))}
      </div>

      {/* 1. Website first (FN00.2) */}
      <section className="panel" data-field="website">
        <h2 className="mt-0">Company website</h2>
        <label className="field">
          <span>Website address</span>
          <input
            type="url"
            value={website}
            placeholder="https://"
            onChange={(e) => {
              onChange("website", e.target.value);
              // A new website invalidates the earlier review.
              onChange(FINANCE_QC_KEYS.websiteReviewed, false);
              if (decision === "none") onChange(FINANCE_QC_KEYS.websiteDecision, "");
            }}
          />
        </label>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary" disabled={reviewBusy} onClick={() => void reviewWebsite()}>
            {reviewBusy ? "Reviewing…" : "Review website"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              onChange(FINANCE_QC_KEYS.websiteDecision, "none");
              onChange("website-status", "not_applicable");
              onChange("website", "");
            }}
          >
            Continue without a website
          </button>
        </div>
        {reviewMsg && <p className="hint mt-2">{reviewMsg}</p>}
        {decision === "none" && <p className="hint mt-2">Continuing without a website. Enter the details below.</p>}
      </section>

      {/* 2. Identity: editable suggestions (FN00.2) */}
      <section className="panel mt-3">
        <h2 className="mt-0">Company details</h2>
        <p className="hint">Confirm or correct each answer. Declared answers are not verified.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="field" data-field="company-name">
            <span>Legal name</span>
            <input value={str(values["company-name"])} onChange={(e) => onChange("company-name", e.target.value)} />
            <FieldError id="company-name" errors={fieldErrors} />
          </label>
          <label className="field" data-field="entity-type">
            <span>Legal form</span>
            <select value={entityType} onChange={(e) => onChange("entity-type", e.target.value)}>
              <option value="">Select…</option>
              {FINANCE_ENTITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              {legacyType && <option value={entityType}>{entityType} (outside financing scope)</option>}
            </select>
            {legacyType && <small className="hint">{FINANCE_SCOPE_MESSAGE}</small>}
            <FieldError id="entity-type" errors={fieldErrors} />
          </label>
          <label className="field" data-field="registration">
            <span>Registration number</span>
            <input value={str(values.registration)} onChange={(e) => onChange("registration", e.target.value)} />
            <small className="hint">Needed on the next step if not entered here.</small>
          </label>
          <div data-field="incorporation">
            <CountrySearchSelect
              id="finance-qc-incorporation"
              label="Incorporation country"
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
            <small className="hint">
              A registry match is not available, so please enter the date from the certificate. You can also add it on the
              entity step.
            </small>
          </label>
        </div>
      </section>

      {/* 3. Industries + activity (G08 shared catalogue) */}
      <section className="panel mt-3">
        <IndustryMultiSelect
          id={FINANCE_QC_PICKER.industries}
          label="Industries"
          hint="Select every activity that applies. The same catalogue is used for providers."
          value={ids}
          onChange={(next) => onPickerChange(FINANCE_QC_PICKER.industries, next)}
          error={fieldErrors?.[FINANCE_QC_PICKER.industries]}
        />
        <label className="field" data-field="activity">
          <span>Short factual description of the activity</span>
          <textarea
            rows={3}
            value={str(values.activity)}
            onChange={(e) => {
              onChange("activity", e.target.value);
              if (/^https?:\/\//i.test(website)) onChange("finance-activity-confirmed-for", website);
            }}
          />
          <small className="hint">This is the same single description used in the full questionnaire.</small>
        </label>
        {holding && (
          <div>
            <RadioChoice
              name="finance-holding-subsidiaries"
              legend="Does the holding company have subsidiaries relevant to this financing?"
              value={str(values["finance-holding-subsidiaries"])}
              options={[
                { value: "Yes", label: "Yes" },
                { value: "No", label: "No" },
              ]}
              onChange={(v) => onChange("finance-holding-subsidiaries", v)}
            />
            {str(values["finance-holding-subsidiaries"]) === "Yes" && (
              <label className="field" data-field="finance-group-structure">
                <span>Group structure (optional)</span>
                <textarea
                  rows={2}
                  value={str(values["finance-group-structure"])}
                  onChange={(e) => onChange("finance-group-structure", e.target.value)}
                />
              </label>
            )}
          </div>
        )}
      </section>

      {/* 4. Financing request (FN00.3) */}
      <section className="panel mt-3">
        <h2 className="mt-0">Financing you need</h2>
        <label className="field" data-field="finance-purpose">
          <span>Primary financing purpose</span>
          <select
            value={purposeKey === "other" ? "" : purposeKey}
            onChange={(e) => {
              onChange("finance-purpose", e.target.value);
              if (e.target.value !== "project_finance") onPickerChange(FINANCE_QC_PICKER.structures, []);
            }}
          >
            <option value="">Select…</option>
            {FINANCE_QC_PURPOSES.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
          {FINANCE_PURPOSES.find((p) => p.key === purposeKey && "helper" in p) && (
            <small className="hint">Shipping finance, including vessel acquisition</small>
          )}
          <FieldError id="finance-purpose" errors={fieldErrors} />
        </label>

        {purposeKey === "project_finance" && (
          <fieldset className="field" data-field={FINANCE_QC_PICKER.structures}>
            <legend className="field-label">Financing structures you would consider</legend>
            <p className="hint mb-2">You can pick several. The full assessment confirms the primary structure.</p>
            <div className="checks-grid">
              {FINANCE_STRUCTURES.map((s) => (
                <label key={s} className="checkline">
                  <input
                    type="checkbox"
                    checked={structures.includes(s)}
                    onChange={(e) =>
                      onPickerChange(
                        FINANCE_QC_PICKER.structures,
                        e.target.checked ? [...structures, s] : structures.filter((x) => x !== s)
                      )
                    }
                  />
                  <span>{s}</span>
                </label>
              ))}
            </div>
            <FieldError id={FINANCE_QC_PICKER.structures} errors={fieldErrors} />
          </fieldset>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <MoneyInput
            id="finance-amount"
            label="Amount sought"
            value={str(values["finance-amount"])}
            currency={currencyCode || undefined}
            onChange={(v) => onChange("finance-amount", v)}
            error={fieldErrors?.["finance-amount"]}
          />
          <FinanceCurrencyField
            id="finance-currency"
            label="Financing currency"
            choice={currencyChoice}
            other={str(values["finance-currency-other"])}
            onChoice={(v) => onChange("finance-currency", v)}
            onOther={(v) => onChange("finance-currency-other", v)}
            error={fieldErrors?.["finance-currency"]}
          />
        </div>
      </section>

      <div className="flex flex-wrap gap-3 mt-4">
        <button type="button" className="btn btn-primary" disabled={busy || refreshLocked} onClick={() => void run()}>
          {runAt && !changedSinceRun ? "Refresh results" : "Show preliminary results"}
        </button>
        {refreshLocked && (
          <span className="hint">
            Results can be refreshed after {new Date(refreshDate).toLocaleDateString("en-GB")} unless you change an answer.
          </span>
        )}
      </div>
      {error && (
        <div className="notice notice-error mt-3" role="alert">
          {error}
        </div>
      )}

      {result && (
        <section className="panel mt-4" aria-live="polite">
          <h2 className="mt-0">Preliminary results</h2>
          <p>{FINANCE_QC_NOTICE}</p>
          {result.noOptions ? (
            <div className="notice" role="status">
              <p>
                Based on these answers there are no options in the selected scope. You can widen the scope, save this
                Quick Check, or stop here.
              </p>
            </div>
          ) : (
            <>
              <h3>By institution type</h3>
              <ul>
                {Object.entries(result.aggregates.byInstitutionType).map(([t, n]) => (
                  <li key={t}>
                    {TYPE_LABELS[t] ?? t}: {fmtCount(n)}
                  </li>
                ))}
              </ul>
              {result.aggregates.locations.length > 0 && (
                <>
                  <h3>Provider countries (aggregate)</h3>
                  <ul>
                    {result.aggregates.locations.map((l) => (
                      <li key={l.country}>
                        {l.country}: {fmtCount(l.count)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
          <p className="hint">{result.fees || feeSummaryCopy()}</p>
          <p className="hint">
            Introduction fees: the first available non-bank introduction is free, later non-bank introductions are €50
            and every bank introduction is €250. Up to three introductions at a time; each becomes available again 30
            days after use. Preliminary checks can be refreshed after 30 days.
          </p>
          <div className="flex flex-wrap gap-3 mt-3 items-center">
            <button type="button" className="btn" onClick={() => onChange(FINANCE_QC_KEYS.savedAt, new Date().toISOString())}>
              Save Quick Check
            </button>
            {savedAt && (
              <span className="hint">
                Saved. Next refresh available{" "}
                {new Date(refreshDate || addDaysIso(new Date(), RENEWAL_DAYS)).toLocaleDateString("en-GB")}.
              </span>
            )}
          </div>
          <FutureProviderOptIn
            applicationId={applicationId}
            onSaved={(enabled: boolean) => onChange(FINANCE_QC_KEYS.notify, enabled)}
          />

          {!result.noOptions && (
            <div className="mt-4">
              <button type="button" className="link-btn" onClick={() => setScopeOpen((o) => !o)}>
                {scopeOpen ? "Hide search scope" : "Choose institution types and provider countries"}
              </button>
              {scopeOpen && (
                <div className="panel mt-3" data-field="finance-scope">
                  <p className="field-label">Institution types</p>
                  <div className="flex flex-wrap gap-4">
                    {types.map((t) => (
                      <label key={t} className="checkline">
                        <input
                          type="checkbox"
                          checked={activeTypes.includes(t)}
                          onChange={(e) =>
                            onPickerChange(
                              FINANCE_QC_PICKER.scopeTypes,
                              e.target.checked ? [...new Set([...activeTypes, t])] : activeTypes.filter((x) => x !== t)
                            )
                          }
                        />
                        <span>{TYPE_LABELS[t] ?? t}</span>
                      </label>
                    ))}
                    <button type="button" className="link-btn" onClick={() => onPickerChange(FINANCE_QC_PICKER.scopeTypes, types)}>
                      Select all
                    </button>
                  </div>
                  {relevantCountries.length > 0 && (
                    <>
                      <p className="field-label mt-3">Provider countries</p>
                      <div className="checks-grid">
                        {relevantCountries.map((c) => {
                          const on = selectedCountries.length === 0 || selectedCountries.includes(c);
                          return (
                            <label key={c} className="checkline">
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={(e) => {
                                  const base = selectedCountries.length ? selectedCountries : relevantCountries;
                                  onPickerChange(
                                    FINANCE_QC_PICKER.scopeCountries,
                                    e.target.checked ? [...new Set([...base, c])] : base.filter((x) => x !== c)
                                  );
                                }}
                              />
                              <span>{c}</span>
                            </label>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onPickerChange(FINANCE_QC_PICKER.scopeCountries, relevantCountries)}
                      >
                        Select all countries
                      </button>
                    </>
                  )}
                  <div className="mt-3 flex gap-3">
                    <button type="button" className="btn btn-primary" onClick={() => setScopeOpen(false)}>
                      Done
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        onPickerChange(FINANCE_QC_PICKER.scopeTypes, []);
                        onPickerChange(FINANCE_QC_PICKER.scopeCountries, []);
                      }}
                    >
                      Widen search (all options)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}