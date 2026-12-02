"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { FieldError, Hint, SelectField, TextField } from "@/components/questionnaire/legal-entity-bank/fields";
import { addDaysIso, RENEWAL_DAYS } from "@/lib/commercial/introduction-fees";
import {
  CO_CLIENT_TYPES,
  CO_INSTITUTION_CATEGORIES,
  CO_LOOKUP_NOTE,
  CO_QC_KEYS,
  CO_QC_NOTICE,
  CO_REGISTRY_NOTE,
  CO_REGULATORY_STATUS,
  authorisationJurisdiction,
  clientFundsActive,
  coClientTypeKey,
  coMulticurrency,
  coSelectedCurrencies,
  institutionCategoryLabel,
  selectedRegionIds,
  suggestInstitutionCategory,
  CO_SCOPE_OPERATING,
  CO_SCOPE_OPERATING_CLIENT,
} from "@/lib/questionnaire/correspondent-config";
import { PB_SCOPE_COUNTRIES_PICKER, PB_SCOPE_TYPES_PICKER } from "@/lib/questionnaire/pb-helpers";
import { validateCorrespondentFields } from "@/lib/questionnaire/validate-correspondent";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { AccountScopeChoice, CurrencyBlock, RegionMultiSelect } from "./shared";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
  onFieldErrors?: (fields: Record<string, string>) => void;
  guidedMode?: boolean;
};

type Review = {
  status: "retrieved" | "insufficient" | "unreachable" | "invalid";
  sourceUrl: string;
  retrievedAt: string;
  summary: string;
  suggestions: { legalName?: string; legalForm?: string; registrationNumber?: string; incorporationCountry?: string };
  sources: Array<{ field: string; value: string; source: string }>;
  registry: { status: string; note: string };
  warnings: string[];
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
  tools: "Tools and infrastructure",
};

/** Only the confirmed Quick Check answers sent to the server (also the change-detection hash). */
export function correspondentQuickCheckAnswers(values: QuestionnaireValues, pickers: CountryPickers) {
  const same = values[CO_QC_KEYS.authSame] !== false;
  return {
    category: String(values["co-institution-category"] ?? ""),
    jurisdiction: String(values.incorporation ?? ""),
    authorisationJurisdiction: same ? "" : authorisationJurisdiction(values),
    status: String(values["fi-status"] ?? ""),
    accountScope: clientFundsActive(values) ? CO_SCOPE_OPERATING_CLIENT : CO_SCOPE_OPERATING,
    clientTypes: CO_CLIENT_TYPES.filter((t) => values[coClientTypeKey(t.id)] === true).map((t) => t.id),
    regions: selectedRegionIds(values),
    currencies: coSelectedCurrencies(values, pickers),
    multicurrency: coMulticurrency(values),
    scopeTypes: pickers[PB_SCOPE_TYPES_PICKER] ?? [],
    scopeCountries: pickers[PB_SCOPE_COUNTRIES_PICKER] ?? [],
  };
}

function fmtCount(n: number | "suppressed" | undefined): string {
  if (n === undefined) return "0";
  return n === "suppressed" ? "fewer than 3" : String(n);
}

/**
 * CR00 — Financial institution → Correspondent / Payment Account Quick Check. Website first, then the identity facts
 * for confirmation (nothing is verified), account scope, underlying clients/regions and actual currencies, then safe
 * anonymous preliminary counts. Manual and AI-guided modes use the same fields and rules; answers carry into the
 * full questionnaire, so nothing is asked twice.
 */
export function CorrespondentQuickCheck({ values, pickers, onChange, onPickerChange, fieldErrors, onFieldErrors, guidedMode }: Props) {
  const [review, setReview] = useState<Review | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [result, setResult] = useState<QcResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scopeOpen, setScopeOpen] = useState(false);
  const [stopped, setStopped] = useState(false);

  const answers = useMemo(() => correspondentQuickCheckAnswers(values, pickers), [values, pickers]);
  const hashAnswers = JSON.stringify({ ...answers, scopeTypes: undefined, scopeCountries: undefined });
  const runAt = String(values[CO_QC_KEYS.runAt] ?? "");
  const savedAt = String(values[CO_QC_KEYS.savedAt] ?? "");
  const lastHash = String(values[CO_QC_KEYS.hash] ?? "");
  const refreshDate = runAt ? addDaysIso(new Date(runAt), RENEWAL_DAYS) : "";
  const changedSinceRun = lastHash !== "" && lastHash !== hashAnswers;
  const refreshLocked = Boolean(runAt && savedAt && !changedSinceRun && new Date(refreshDate) > new Date());
  const authSame = values[CO_QC_KEYS.authSame] !== false;
  const website = String(values["fi-website"] ?? "");
  const lookupStatus = String(values[CO_QC_KEYS.lookupStatus] ?? "");

  async function reviewWebsite() {
    setReviewError("");
    setReviewBusy(true);
    try {
      const res = await fetch("/api/public/website-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: website }),
      });
      const data = await res.json();
      if (!res.ok) {
        // A failed lookup leaves every manual control usable.
        onChange(CO_QC_KEYS.lookupStatus, "failed");
        onChange(CO_QC_KEYS.lookupAt, new Date().toISOString());
        setReviewError(data.error ?? "The website could not be reviewed. You can continue with manual details.");
        return;
      }
      const r = data.review as Review;
      setReview(r);
      onChange(CO_QC_KEYS.lookupStatus, r.status);
      onChange(CO_QC_KEYS.lookupSource, r.sourceUrl);
      onChange(CO_QC_KEYS.lookupAt, r.retrievedAt);
      onChange(CO_QC_KEYS.lookupSources, JSON.stringify(r.sources));
      onChange(CO_QC_KEYS.manual, r.status !== "retrieved");
    } catch {
      onChange(CO_QC_KEYS.lookupStatus, "failed");
      setReviewError("The website could not be reviewed. You can continue with manual details.");
    } finally {
      setReviewBusy(false);
    }
  }

  function applySuggestion(field: string, value: string) {
    if (field === "Legal name") onChange("company-name", value);
    else if (field === "Registration number") {
      onChange("registration", value);
      onChange("registration-notissued", false);
    } else if (field === "Country of incorporation") onChange("incorporation", value);
  }

  const categorySuggestion = review?.status === "retrieved" ? suggestInstitutionCategory(`${review.suggestions.legalName ?? ""} ${review.summary}`) : "";

  async function run() {
    const check = validateCorrespondentFields(70, values, pickers);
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
        body: JSON.stringify({ route: "correspondent", answers }),
      });
      const data = (await res.json()) as QcResult & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Quick Check could not run. Please try again.");
        return;
      }
      setResult(data);
      onChange(CO_QC_KEYS.runAt, new Date().toISOString());
      onChange(CO_QC_KEYS.hash, hashAnswers);
      onChange(CO_QC_KEYS.noOptions, data.noOptions);
      setStopped(false);
    } finally {
      setBusy(false);
    }
  }

  const types = Object.keys(result?.aggregates.byInstitutionType ?? {}).filter(
    (t) => (result?.aggregates.byInstitutionType[t] ?? 0) !== 0
  );
  const selectedTypes = pickers[PB_SCOPE_TYPES_PICKER] ?? [];
  const selectedCountries = pickers[PB_SCOPE_COUNTRIES_PICKER] ?? [];
  const activeTypes = selectedTypes.length ? selectedTypes : types;
  const relevantCountries = Array.from(
    new Set(activeTypes.flatMap((t) => (result?.aggregates.locationsByType?.[t] ?? []).map((l) => l.country)))
  ).sort();
  const scopeSelected = selectedTypes.length > 0 || selectedCountries.length > 0;

  return (
    <>
      <p className="lead">
        Start with Quick Check. {guidedMode ? "Typed guidance: answer in order — the same fields and rules as the short form. " : ""}
        We ask for your website first so we can suggest what we can. You then give the main contact and authority before the
        full questionnaire.
      </p>

      <section className="panel" data-field="fi-website">
        <h2 className="mt-0">Institution website</h2>
        <TextField
          id="fi-website"
          label="Institution website URL"
          type="url"
          placeholder="https://"
          value={website}
          onChange={(v) => onChange("fi-website", v)}
          errors={fieldErrors}
        />
        <div className="flex flex-wrap gap-3 items-center mb-3">
          <button type="button" className="btn btn-primary" disabled={reviewBusy || !website.trim()} onClick={() => void reviewWebsite()}>
            {reviewBusy ? "Reviewing…" : "Review website"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              onChange(CO_QC_KEYS.manual, true);
              onChange(CO_QC_KEYS.lookupStatus, lookupStatus || "manual");
            }}
          >
            Continue with manual details
          </button>
          {values[CO_QC_KEYS.manual] === true && <span className="hint">Manual details selected. Fill in the fields below.</span>}
        </div>
        {reviewError && (
          <div className="notice notice-error" role="alert">
            {reviewError} Your manual details remain available below.
          </div>
        )}
        {review && (
          <div className="panel" aria-live="polite" data-field="co-lookup">
            <h3 className="mt-0">Website information</h3>
            {review.status !== "retrieved" ? (
              <p>{review.warnings[0] ?? "The website could not be reviewed."} Please enter the details below yourself.</p>
            ) : (
              <>
                <p className="hint">
                  Source: {review.sourceUrl}. Retrieved {new Date(review.retrievedAt).toLocaleString("en-GB")}. Lookup status: {review.status}.
                </p>
                <ul className="mb-3">
                  {review.sources.map((s) => (
                    <li key={s.field}>
                      <strong>{s.field}:</strong> {s.value} <span className="hint">(source: {s.source})</span>{" "}
                      <button type="button" className="link-btn" onClick={() => applySuggestion(s.field, s.value)}>
                        Use
                      </button>
                    </li>
                  ))}
                  {categorySuggestion && (
                    <li>
                      <strong>Institution category:</strong> {institutionCategoryLabel(categorySuggestion)}{" "}
                      <span className="hint">(suggested from the website text)</span>{" "}
                      <button type="button" className="link-btn" onClick={() => onChange("co-institution-category", categorySuggestion)}>
                        Use
                      </button>
                    </li>
                  )}
                </ul>
              </>
            )}
            <p className="hint">{CO_LOOKUP_NOTE}</p>
            <p className="hint">{review.registry?.note || CO_REGISTRY_NOTE}</p>
          </div>
        )}
        {!review && lookupStatus && lookupStatus !== "not_run" && <p className="hint">Lookup status: {lookupStatus}.</p>}
      </section>

      <section className="panel">
        <h2 className="mt-0">The institution</h2>
        <SelectField
          id="co-institution-category"
          label="Institution type"
          value={values["co-institution-category"]}
          options={CO_INSTITUTION_CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
          onChange={(v) => onChange("co-institution-category", v)}
          errors={fieldErrors}
        />
        <TextField
          id="company-name"
          label="Registered legal name"
          value={values["company-name"]}
          onChange={(v) => onChange("company-name", v)}
          errors={fieldErrors}
        />
        <div data-field="incorporation">
          <CountrySearchSelect
            id="incorporation"
            label="Country of incorporation"
            required
            value={String(values.incorporation ?? "")}
            onChange={(v) => onChange("incorporation", v)}
          />
          <FieldError id="incorporation" errors={fieldErrors} />
        </div>
        {values["registration-notissued"] !== true && (
          <TextField
            id="registration"
            label="Registration number or reference"
            value={values.registration}
            onChange={(v) => onChange("registration", v)}
            errors={fieldErrors}
          />
        )}
        <label className="checkline">
          <input
            type="checkbox"
            checked={values["registration-notissued"] === true}
            onChange={(e) => {
              onChange("registration-notissued", e.target.checked);
              if (e.target.checked) onChange("registration", "");
            }}
          />
          <span>No official identifier is issued for this entity</span>
        </label>
        {values["registration-notissued"] === true && (
          <TextField
            id="registration-exception-reason"
            label="Explain the identifier exception"
            value={values["registration-exception-reason"]}
            onChange={(v) => onChange("registration-exception-reason", v)}
            errors={fieldErrors}
            multiline
          />
        )}
        <SelectField
          id="fi-status"
          label="Regulatory status"
          value={values["fi-status"]}
          options={CO_REGULATORY_STATUS}
          onChange={(v) => onChange("fi-status", v)}
          errors={fieldErrors}
        />
        <Hint>A pending application, a registration claim or a website statement is never treated as an active licence.</Hint>
        <label className="checkline" data-field={CO_QC_KEYS.authSame}>
          <input
            type="checkbox"
            checked={authSame}
            onChange={(e) => {
              onChange(CO_QC_KEYS.authSame, e.target.checked);
              if (e.target.checked) onChange(CO_QC_KEYS.authCountry, "");
            }}
          />
          <span>Authorisation jurisdiction is the same as incorporation</span>
        </label>
        {!authSame && (
          <div data-field={CO_QC_KEYS.authCountry}>
            <CountrySearchSelect
              id={CO_QC_KEYS.authCountry}
              label="Licence / authorisation jurisdiction"
              required
              value={String(values[CO_QC_KEYS.authCountry] ?? "")}
              onChange={(v) => onChange(CO_QC_KEYS.authCountry, v)}
            />
            <FieldError id={CO_QC_KEYS.authCountry} errors={fieldErrors} />
          </div>
        )}
      </section>

      <section className="panel">
        <h2 className="mt-0">Account and clients</h2>
        <AccountScopeChoice values={values} onChange={onChange} errors={fieldErrors} />
        <fieldset className="field" data-field="co-clients">
          <legend className="field-label">Underlying client types</legend>
          <div className="checks spaced-checks">
            {CO_CLIENT_TYPES.map((t) => (
              <label key={t.id} className="checkline">
                <input
                  type="checkbox"
                  checked={values[coClientTypeKey(t.id)] === true}
                  onChange={(e) => onChange(coClientTypeKey(t.id), e.target.checked)}
                />
                <span>{t.label}</span>
              </label>
            ))}
          </div>
          <FieldError id="co-clients" errors={fieldErrors} />
        </fieldset>
        <RegionMultiSelect values={values} onChange={onChange} errors={fieldErrors} />
        <p className="field-label mt-4">Which currencies do you need?</p>
        <CurrencyBlock
          values={values}
          pickers={pickers}
          onChange={onChange}
          onPickerChange={onPickerChange}
          errors={fieldErrors}
          defaultLevel="required"
        />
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
        <section className="panel mt-4" aria-live="polite" data-field="co-qc-results">
          <h2 className="mt-0">Preliminary results</h2>
          <p>{result.notice || CO_QC_NOTICE}</p>
          {result.noOptions ? (
            <div className="notice" role="status">
              <p>
                With these answers there are no options{scopeSelected ? " in the selected scope" : " at the moment"}. You can widen
                the search, change an answer, save this Quick Check, or stop here.
              </p>
              <div className="flex flex-wrap gap-3 mt-2">
                {scopeSelected && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      onPickerChange(PB_SCOPE_TYPES_PICKER, []);
                      onPickerChange(PB_SCOPE_COUNTRIES_PICKER, []);
                    }}
                  >
                    Widen search
                  </button>
                )}
                <button type="button" className="btn" onClick={() => onChange(CO_QC_KEYS.savedAt, new Date().toISOString())}>
                  Save Quick Check
                </button>
                <button type="button" className="btn" onClick={() => setStopped(true)}>
                  Stop
                </button>
              </div>
              {stopped && (
                <p className="hint mt-2">
                  Your answers are kept. You can return any time from <Link href="/applicant/assessments">My assessments</Link>.
                </p>
              )}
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
          <p className="hint">{result.fees}</p>
          <p className="hint">
            Up to three introduction opportunities are available. Introductions become available again {RENEWAL_DAYS} days after use.
          </p>
          <div className="flex flex-wrap gap-3 mt-3 items-center">
            {!result.noOptions && (
              <button type="button" className="btn" onClick={() => onChange(CO_QC_KEYS.savedAt, new Date().toISOString())}>
                Save Quick Check
              </button>
            )}
            {savedAt && (
              <span className="hint">
                Saved. Next refresh available {new Date(refreshDate || addDaysIso(new Date(), RENEWAL_DAYS)).toLocaleDateString("en-GB")}.
              </span>
            )}
          </div>

          {!result.noOptions && (
            <div className="mt-4">
              <button type="button" className="link-btn" onClick={() => setScopeOpen((o) => !o)}>
                {scopeOpen ? "Hide search filters" : "Choose institution types and provider countries"}
              </button>
              {scopeOpen && (
                <div className="panel mt-3" data-field="co-scope">
                  <p className="field-label">Institution types</p>
                  <div className="flex flex-wrap gap-4">
                    {types.map((t) => (
                      <label key={t} className="checkline">
                        <input
                          type="checkbox"
                          checked={activeTypes.includes(t)}
                          onChange={(e) =>
                            onPickerChange(
                              PB_SCOPE_TYPES_PICKER,
                              e.target.checked ? [...new Set([...activeTypes, t])] : activeTypes.filter((x) => x !== t)
                            )
                          }
                        />
                        <span>{TYPE_LABELS[t] ?? t}</span>
                      </label>
                    ))}
                    <button type="button" className="link-btn" onClick={() => onPickerChange(PB_SCOPE_TYPES_PICKER, types)}>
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
                                    PB_SCOPE_COUNTRIES_PICKER,
                                    e.target.checked ? [...new Set([...base, c])] : base.filter((x) => x !== c)
                                  );
                                }}
                              />
                              <span>{c}</span>
                            </label>
                          );
                        })}
                      </div>
                      <button type="button" className="link-btn" onClick={() => onPickerChange(PB_SCOPE_COUNTRIES_PICKER, relevantCountries)}>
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
                        onPickerChange(PB_SCOPE_TYPES_PICKER, []);
                        onPickerChange(PB_SCOPE_COUNTRIES_PICKER, []);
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