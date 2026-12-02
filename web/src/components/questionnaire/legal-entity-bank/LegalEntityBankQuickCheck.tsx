"use client";

import { useMemo, useState } from "react";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { addDaysIso, RENEWAL_DAYS } from "@/lib/commercial/introduction-fees";
import {
  LE_AMOUNT_BANDS,
  LE_INCORPORATION_DATE_KEY,
  LE_QC_HASH,
  LE_QC_NO_OPTIONS,
  LE_QC_RUN_AT,
  LE_QC_SAVED_AT,
  LE_STRUCTURES,
  accountLabel,
  isTrust,
  leQcKey,
  selectedAccounts,
  selectedCurrencies,
  selectedIndustries,
  subsidiaryEntriesApply,
  multicurrencyRequested,
  underlyingClientFacilitiesApply,
} from "@/lib/questionnaire/legal-entity-bank-config";
import { PB_SCOPE_COUNTRIES_PICKER, PB_SCOPE_TYPES_PICKER } from "@/lib/questionnaire/pb-helpers";
import { validateLegalEntityBankFields } from "@/lib/questionnaire/validate-legal-entity-bank";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { AccountChoice, CbCurrencyBlock, PurposeBlock, UnderlyingFacilities } from "./AccountBlocks";
import { BandSelect, FieldError, Hint, SelectField, TextField, type Errors } from "./fields";
import { SubsidiaryEntries } from "./SubsidiaryEntries";
import { IndustriesField, WebsiteSection } from "./WebsiteSection";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Errors;
  guidedMode?: boolean;
  onFieldErrors?: (fields: Record<string, string>) => void;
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

const TYPE_LABELS: Record<string, string> = { bank: "Banks", non_bank: "Non-bank institutions" };

/** Only the confirmed Quick Check answers sent to the server (also the change-detection hash). */
export function corporateQuickCheckAnswers(values: QuestionnaireValues, pickers: CountryPickers) {
  const structure = LE_STRUCTURES.find((s) => s.label === String(values["entity-type"] ?? ""));
  return {
    entityType: structure?.label ?? "",
    jurisdiction: String(values.incorporation ?? ""),
    industries: selectedIndustries(values),
    currencies: selectedCurrencies(values),
    multicurrency: multicurrencyRequested(values),
    accounts: selectedAccounts(values),
    virtualIbans: underlyingClientFacilitiesApply(values) && values["le-viban"] === "Yes",
    baas: underlyingClientFacilitiesApply(values) && values["le-baas"] === "Yes",
    scopeTypes: pickers[PB_SCOPE_TYPES_PICKER] ?? [],
    scopeCountries: pickers[PB_SCOPE_COUNTRIES_PICKER] ?? [],
  };
}

function fmtCount(n: number | "suppressed" | undefined): string {
  if (n === undefined) return "0";
  return n === "suppressed" ? "fewer than 3" : String(n);
}

/**
 * CB00 — Business bank account Quick Check: website first, identity facts for confirmation, industries, account choice,
 * currencies and EUR-equivalent monthly values, then anonymous preliminary counts. Short form and AI guidance use the
 * same fields and rules; answers carry into the full questionnaire.
 */
export function LegalEntityBankQuickCheck({
  values,
  pickers,
  onChange,
  onPickerChange,
  fieldErrors,
  guidedMode,
  onFieldErrors,
}: Props) {
  const [result, setResult] = useState<QcResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scopeOpen, setScopeOpen] = useState(false);

  const trust = isTrust(values);
  const accounts = selectedAccounts(values);
  const both = accounts.length > 1;
  const answers = useMemo(() => corporateQuickCheckAnswers(values, pickers), [values, pickers]);
  const hashAnswers = JSON.stringify({ ...answers, scopeTypes: undefined, scopeCountries: undefined });
  const runAt = String(values[LE_QC_RUN_AT] ?? "");
  const savedAt = String(values[LE_QC_SAVED_AT] ?? "");
  const lastHash = String(values[LE_QC_HASH] ?? "");
  const refreshDate = runAt ? addDaysIso(new Date(runAt), RENEWAL_DAYS) : "";
  const changedSinceRun = lastHash !== "" && lastHash !== hashAnswers;
  const refreshLocked = Boolean(runAt && savedAt && !changedSinceRun && new Date(refreshDate) > new Date());

  async function run() {
    const check = validateLegalEntityBankFields(26, values, pickers);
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
        body: JSON.stringify({ route: "corporate", answers }),
      });
      const data = (await res.json()) as QcResult & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Quick Check could not run. Please try again.");
        return;
      }
      setResult(data);
      onChange(LE_QC_RUN_AT, new Date().toISOString());
      onChange(LE_QC_HASH, hashAnswers);
      onChange(LE_QC_NO_OPTIONS, data.noOptions);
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

  return (
    <>
      <p className="lead">
        Start with Quick Check. {guidedMode ? "Typed guidance: answer in order — the same fields and rules as the short form. " : ""}
        We ask for your website first so we can suggest what we can. You then give the main contact and authority before the full
        questionnaire.
      </p>

      <WebsiteSection values={values} onChange={onChange} fieldErrors={fieldErrors} withIdentitySuggestions />

      <section className="panel">
        <h2 className="mt-0">The entity</h2>
        <SelectField
          id="entity-type"
          label="Legal structure"
          value={values["entity-type"]}
          options={LE_STRUCTURES.map((s) => s.label)}
          onChange={(v) => onChange("entity-type", v)}
          errors={fieldErrors}
        />
        <TextField
          id="company-name"
          label={trust ? "Trust name" : "Registered entity name"}
          value={values["company-name"]}
          onChange={(v) => onChange("company-name", v)}
          errors={fieldErrors}
        />
        <div data-field="incorporation">
          <CountrySearchSelect
            id="incorporation"
            label={trust ? "Country where the trust is established" : "Country / jurisdiction of incorporation"}
            required
            value={String(values.incorporation ?? "")}
            onChange={(v) => onChange("incorporation", v)}
          />
          <FieldError id="incorporation" errors={fieldErrors} />
        </div>
        {values["registration-notissued"] !== true && (
          <TextField
            id="registration"
            label={trust ? "Trust registration / reference number, if applicable" : "Registration number or official identifier"}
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
          <span>{trust ? "No registration or reference number is issued." : "No official identifier is issued for this entity"}</span>
        </label>
        {values["registration-notissued"] === true && !trust && (
          <TextField
            id="registration-exception-reason"
            label="Explain the identifier exception"
            value={values["registration-exception-reason"]}
            onChange={(v) => onChange("registration-exception-reason", v)}
            errors={fieldErrors}
            multiline
          />
        )}
        <TextField
          id={LE_INCORPORATION_DATE_KEY}
          label={trust ? "Date the trust was established" : "Incorporation date"}
          type="date"
          value={values[LE_INCORPORATION_DATE_KEY]}
          onChange={(v) => onChange(LE_INCORPORATION_DATE_KEY, v)}
          errors={fieldErrors}
          hint="The company registry could not be checked, so please enter the date yourself."
        />
        <IndustriesField values={values} onChange={onChange} fieldErrors={fieldErrors} />
      </section>

      {subsidiaryEntriesApply(values) && <SubsidiaryEntries values={values} onChange={onChange} fieldErrors={fieldErrors} />}

      <section className="panel">
        <h2 className="mt-0">Account and currencies</h2>
        <AccountChoice values={values} onChange={onChange} fieldErrors={fieldErrors} />
        <PurposeBlock values={values} onChange={onChange} fieldErrors={fieldErrors} />
        <p className="field-label mt-4">Which account currencies do you need?</p>
        <CbCurrencyBlock
          values={values}
          onChange={onChange}
          fieldErrors={fieldErrors}
          defaultLevel="required"
          showLevels={false}
          showRails={false}
        />
        {selectedCurrencies(values).length > 0 && (
          <>
            <p className="field-label mt-4">Expected monthly activity — EUR equivalent</p>
            <Hint>Estimates only. &quot;No activity&quot; and &quot;Not yet known&quot; are different answers.</Hint>
            {accounts.map((account) => (
              <div key={account} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(["in", "out"] as const).map((dir) => (
                  <BandSelect
                    key={`${account}-${dir}`}
                    id={leQcKey(dir, account)}
                    label={`${dir === "in" ? "Incoming" : "Outgoing"} per month (EUR equivalent)${both ? ` — ${accountLabel(account)}` : ""}`}
                    value={values[leQcKey(dir, account)]}
                    bands={LE_AMOUNT_BANDS}
                    onChange={(v) => onChange(leQcKey(dir, account), v)}
                    errors={fieldErrors}
                  />
                ))}
              </div>
            ))}
          </>
        )}
        <UnderlyingFacilities values={values} onChange={onChange} fieldErrors={fieldErrors} />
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
          <p>{result.notice}</p>
          {result.noOptions ? (
            <div className="notice" role="status">
              <p>
                With these answers there are no options at the moment. You can widen the search, change an answer, save this Quick
                Check, or stop here.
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
          <p className="hint">{result.fees}</p>
          <p className="hint">
            Up to three introduction opportunities are available. Introductions become available again {RENEWAL_DAYS} days after use.
          </p>
          <div className="flex flex-wrap gap-3 mt-3 items-center">
            <button type="button" className="btn" onClick={() => onChange(LE_QC_SAVED_AT, new Date().toISOString())}>
              Save Quick Check
            </button>
            {savedAt && (
              <span className="hint">
                Saved. Next refresh available{" "}
                {new Date(refreshDate || addDaysIso(new Date(), RENEWAL_DAYS)).toLocaleDateString("en-GB")}.
              </span>
            )}
          </div>

          {!result.noOptions && (
            <div className="mt-4">
              <button type="button" className="link-btn" onClick={() => setScopeOpen((o) => !o)}>
                {scopeOpen ? "Hide search filters" : "Choose institution types and provider countries"}
              </button>
              {scopeOpen && (
                <div className="panel mt-3" data-field="le-scope">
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
