"use client";

import { useMemo, useState } from "react";
import { addDaysIso, RENEWAL_DAYS } from "@/lib/commercial/introduction-fees";
import {
  PB_MIN_PLACEMENT_EUR,
  PB_PLACEMENT_BANDS,
  PB_QC_SERVICES,
  PB_QC_WEALTH,
  svcKey,
  svcLevelKey,
  wealthKey,
} from "@/lib/questionnaire/private-banking-config";
import {
  PB_SCOPE_COUNTRIES_PICKER,
  PB_SCOPE_TYPES_PICKER,
  pbIsMulticurrency,
  pbSelectedCurrencies,
} from "@/lib/questionnaire/pb-helpers";
import { validatePrivateBankingFields } from "@/lib/questionnaire/validate-private-banking";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { PbCountryBlock } from "./PbCountryBlock";
import { FieldError, PbCurrencyBlock } from "./shared";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
  guidedMode?: boolean;
  onFieldErrors?: (fields: Record<string, string>) => void;
};

type QcResult = {
  preliminary: boolean;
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

/** Serialises only the confirmed Quick Check answers (also used as the change-detection hash). */
export function quickCheckAnswers(values: QuestionnaireValues, pickers: CountryPickers) {
  return {
    residence: String(values["pb-residence"] ?? ""),
    nationalities: pickers["pb-nationality"] ?? [],
    taxResidences: pickers["pb-tax"] ?? [],
    currencies: pbSelectedCurrencies(values, pickers),
    multicurrency: pbIsMulticurrency(values),
    placementBand: String(values["pb-placement-band"] ?? ""),
    services: PB_QC_SERVICES.filter((s) => values[svcKey(s.id)] === true).map((s) => s.id),
    wealth: String(values["pb-wealth-main"] ?? ""),
    scopeTypes: pickers[PB_SCOPE_TYPES_PICKER] ?? [],
    scopeCountries: pickers[PB_SCOPE_COUNTRIES_PICKER] ?? [],
  };
}

function fmtCount(n: number | "suppressed" | undefined): string {
  if (n === undefined) return "0";
  return n === "suppressed" ? "fewer than 3" : String(n);
}

export function PrivateBankingQuickCheck({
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

  const answers = useMemo(() => quickCheckAnswers(values, pickers), [values, pickers]);
  const hashAnswers = JSON.stringify({ ...answers, scopeTypes: undefined, scopeCountries: undefined });
  const runAt = String(values["pb-qc-run-at"] ?? "");
  const savedAt = String(values["pb-qc-saved-at"] ?? "");
  const lastHash = String(values["pb-qc-hash"] ?? "");
  const refreshDate = runAt ? addDaysIso(new Date(runAt), RENEWAL_DAYS) : "";
  const changedSinceRun = lastHash !== "" && lastHash !== hashAnswers;
  const refreshLocked = Boolean(runAt && savedAt && !changedSinceRun && new Date(refreshDate) > new Date());

  async function run() {
    const check = validatePrivateBankingFields(19, values, pickers);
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
        body: JSON.stringify({ route: "private", answers }),
      });
      const data = (await res.json()) as QcResult & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Quick Check could not run. Please try again.");
        return;
      }
      setResult(data);
      onChange("pb-qc-run-at", new Date().toISOString());
      onChange("pb-qc-hash", hashAnswers);
      onChange("pb-qc-no-options", data.noOptions);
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
    new Set(
      activeTypes.flatMap((t) => (result?.aggregates.locationsByType?.[t] ?? []).map((l) => l.country))
    )
  ).sort();

  return (
    <>
      <p className="lead">
        Start with Quick Check.{" "}
        {guidedMode
          ? "Typed guidance: answer in order — the same controls, answers and rules as the short form."
          : "A few preliminary answers show roughly what is available."}{" "}
        You then continue to the full questionnaire.
      </p>

      <PbCountryBlock
        values={values}
        pickers={pickers}
        onChange={onChange}
        onPickerChange={onPickerChange}
        fieldErrors={fieldErrors}
      />

      <label className="field" data-field="pb-placement-band">
        <span>Expected placement — EUR equivalent</span>
        <p className="text-sm text-[var(--muted)] mb-2">
          The minimum expected placement is €{PB_MIN_PLACEMENT_EUR.toLocaleString("en-GB")} (EUR equivalent). The same
          minimum applies to your actual placement in the full assessment.
        </p>
        <select
          value={String(values["pb-placement-band"] ?? "")}
          onChange={(e) => onChange("pb-placement-band", e.target.value)}
        >
          <option value="">Select…</option>
          {PB_PLACEMENT_BANDS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        <FieldError id="pb-placement-band" errors={fieldErrors} />
      </label>
      {values["pb-placement-band"] === "unknown" && (
        <p className="hint">&quot;Not yet known&quot; is treated as unresolved — results stay preliminary.</p>
      )}

      <p className="field-label mt-4">Which services do you want?</p>
      <div className="checks-grid" data-field="pb-services">
        {PB_QC_SERVICES.map((s) => (
          <label key={s.id} className="checkline service-card">
            <input
              type="checkbox"
              checked={values[svcKey(s.id)] === true}
              onChange={(e) => {
                onChange(svcKey(s.id), e.target.checked);
                if (e.target.checked && !values[svcLevelKey(s.id)]) onChange(svcLevelKey(s.id), "required");
              }}
            />
            <span>{s.label}</span>
          </label>
        ))}
      </div>

      <p className="field-label mt-4">Which account currencies do you need?</p>
      <PbCurrencyBlock
        values={values}
        pickers={pickers}
        onChange={onChange}
        onPickerChange={onPickerChange}
        fieldErrors={fieldErrors}
        defaultLevel="required"
        showLevels={false}
        showRails={false}
      />

      <label className="field" data-field="pb-wealth-main">
        <span>Main source of wealth</span>
        <select
          value={String(values["pb-wealth-main"] ?? "")}
          onChange={(e) => {
            const next = e.target.value;
            const prev = String(values["pb-wealth-main"] ?? "");
            if (prev) onChange(wealthKey(prev), false);
            onChange("pb-wealth-main", next);
            if (next) onChange(wealthKey(next), true);
          }}
        >
          <option value="">Select…</option>
          {PB_QC_WEALTH.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label}
            </option>
          ))}
        </select>
        <FieldError id="pb-wealth-main" errors={fieldErrors} />
      </label>

      <div className="flex flex-wrap gap-3 mt-4">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || refreshLocked}
          onClick={() => void run()}
        >
          {runAt && !changedSinceRun ? "Refresh results" : "Show preliminary results"}
        </button>
        {refreshLocked && (
          <span className="hint">
            Results can be refreshed after {new Date(refreshDate).toLocaleDateString("en-GB")} unless you change an
            answer.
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
                Based on these answers there are no options at the moment. You can change an answer, save this Quick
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
            Up to three introduction opportunities are available. Introductions become available again 30 days after
            use.
          </p>
          <div className="flex flex-wrap gap-3 mt-3 items-center">
            <button
              type="button"
              className="btn"
              onClick={() => {
                onChange("pb-qc-saved-at", new Date().toISOString());
              }}
            >
              Save Quick Check
            </button>
            {savedAt && (
              <span className="hint">
                Saved. Next refresh available {new Date(refreshDate || addDaysIso(new Date(), RENEWAL_DAYS)).toLocaleDateString("en-GB")}.
              </span>
            )}
          </div>

          {!result.noOptions && (
            <div className="mt-4">
              <button type="button" className="link-btn" onClick={() => setScopeOpen((o) => !o)}>
                {scopeOpen ? "Hide search filters" : "Narrow by institution type and provider country"}
              </button>
              {scopeOpen && (
                <div className="panel mt-3" data-field="pb-scope">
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
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onPickerChange(PB_SCOPE_COUNTRIES_PICKER, relevantCountries)}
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
