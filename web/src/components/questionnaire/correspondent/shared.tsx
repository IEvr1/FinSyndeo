"use client";

import { useEffect, useMemo, useState } from "react";
import { CountryMultiSelect } from "@/components/questionnaire/CountryMultiSelect";
import { CurrencyGrid } from "@/components/questionnaire/CurrencyGrid";
import { FieldError } from "@/components/questionnaire/legal-entity-bank/fields";
import {
  CO_ACCOUNT_SCOPES,
  CO_AMOUNT_RANGES,
  CO_COUNT_RANGES,
  CO_CURRENCIES,
  CO_MULTICURRENCY_KEY,
  CO_MULTICURRENCY_LEVEL_KEY,
  CO_OTHER_CURRENCY_PICKER,
  CO_REGION_OPTIONS,
  CO_REGIONS_KEY,
  CO_SCOPE_OPERATING,
  CO_SCOPE_OPERATING_CLIENT,
  amountBandLabel,
  clientFundsActive,
  coCurrKey,
  coCurrLevelKey,
  coRailKey,
  coSelectedCurrencies,
  currencyLevel,
  flowCountriesKey,
  flowKey,
  flowState,
  normaliseCountBand,
  railsForCurrency,
  selectedRegionIds,
  setAccountScope,
  type CoFlowScope,
} from "@/lib/questionnaire/correspondent-config";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";

type OnChange = (key: string, value: FieldValue) => void;
type Errors = Record<string, string> | undefined;

/**
 * Must-have / Good to have. The control shows exactly what is stored: an unanswered priority has NEITHER option selected,
 * so "displayed as selected" and "saved and validated" can never disagree (CR04.2).
 */
export function CoLevelToggle({
  name,
  value,
  onChange,
}: {
  name: string;
  value: string;
  onChange: (v: "required" | "preferred") => void;
}) {
  return (
    <div className="level-toggle" role="group" aria-label={`Priority for ${name}`}>
      <label>
        <input type="radio" name={`lvl-${name}`} checked={value === "required"} onChange={() => onChange("required")} />
        Must-have
      </label>
      <label>
        <input type="radio" name={`lvl-${name}`} checked={value === "preferred"} onChange={() => onChange("preferred")} />
        Good to have
      </label>
    </div>
  );
}

/** Two-choice account scope (CR00 / CR03): operating baseline, or operating plus a dedicated client-funds account. */
export function AccountScopeChoice({
  values,
  onChange,
  errors,
}: {
  values: QuestionnaireValues;
  onChange: OnChange;
  errors: Errors;
}) {
  const current = String(values["co-account-scope"] ?? (values["co-client-funds"] === true ? CO_SCOPE_OPERATING_CLIENT : values["co-client-funds"] === false ? CO_SCOPE_OPERATING : ""));
  return (
    <fieldset className="field" data-field="co-account-scope">
      <legend className="field-label">Which account do you need?</legend>
      {CO_ACCOUNT_SCOPES.map((o) => (
        <label key={o.id} className="checkline">
          <input
            type="radio"
            name="co-account-scope"
            checked={current === o.id}
            onChange={() => {
              setAccountScope(onChange, o.id === CO_SCOPE_OPERATING ? CO_SCOPE_OPERATING : CO_SCOPE_OPERATING_CLIENT);
            }}
          />
          <span>{o.label}</span>
        </label>
      ))}
      <FieldError id="co-account-scope" errors={errors} />
    </fieldset>
  );
}

/**
 * CR02.2 — "Where are your underlying clients based?" Required searchable multi-selection of the eight shared region
 * groups (stable ids). A region never implies support for every country or overrides a prohibition.
 */
export function RegionMultiSelect({
  values,
  onChange,
  errors,
}: {
  values: QuestionnaireValues;
  onChange: OnChange;
  errors: Errors;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = selectedRegionIds(values);
  const options = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CO_REGION_OPTIONS.filter((r) => !q || r.label.toLowerCase().includes(q));
  }, [search]);
  function toggle(id: string) {
    onChange(CO_REGIONS_KEY, selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }
  return (
    <div
      className="field country-search"
      data-field="co-regions"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <span>Where are your underlying clients based?</span>
      <div className="chips" aria-live="polite">
        {selected.map((id) => {
          const label = CO_REGION_OPTIONS.find((r) => r.id === id)?.label ?? id;
          return (
            <button key={id} type="button" className="chip" onClick={() => toggle(id)} aria-label={`Remove ${label}`}>
              {label} ×
            </button>
          );
        })}
        {!selected.length && <span className="hint">No regions selected.</span>}
      </div>
      <input
        type="search"
        placeholder="Search and add regions…"
        value={search}
        aria-label="Search regions"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <div className="country-dropdown-panel">
          <ul className="country-dropdown" role="listbox" aria-multiselectable="true">
            {options.map((r) => (
              <li key={r.id}>
                <button type="button" role="option" aria-selected={selected.includes(r.id)} onClick={() => toggle(r.id)}>
                  {selected.includes(r.id) ? "✓ " : ""}
                  {r.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="country-dropdown-actions">
            <button
              type="button"
              className="btn mini"
              onClick={() => {
                setOpen(false);
                setSearch("");
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}
      <p className="hint">
        A region does not mean every country in it is supported. Where exact country detail matters we will ask during review.
      </p>
      <FieldError id="co-regions" errors={errors} />
    </div>
  );
}

/**
 * CR04.1-3 — shared currency grid (EUR / GBP, USD / Multicurrency, searchable Other incl. CHF) with Must-have /
 * Good to have per concrete currency and for Multicurrency, plus optional per-currency rails.
 */
export function CurrencyBlock({
  values,
  pickers,
  onChange,
  onPickerChange,
  errors,
  defaultLevel,
  showRails = true,
}: {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: OnChange;
  onPickerChange: (id: string, list: string[]) => void;
  errors: Errors;
  /** Quick Check requests chosen currencies as Must-have; the full form saves Good to have so display = saved. */
  defaultLevel: "required" | "preferred";
  showRails?: boolean;
}) {
  const concrete = coSelectedCurrencies(values, pickers);
  const main = CO_CURRENCIES.filter((c) => values[coCurrKey(c)] === true) as string[];
  const other = (pickers[CO_OTHER_CURRENCY_PICKER] ?? []).map((c) => c.toUpperCase());
  const multi = values[CO_MULTICURRENCY_KEY] === true;

  function ensureLevel(code: string) {
    if (!currencyLevel(values, code)) onChange(coCurrLevelKey(code), defaultLevel);
  }

  // Saved levels must always agree with what is displayed: fill any currency that is selected but has no stored level.
  useEffect(() => {
    for (const code of concrete) if (!currencyLevel(values, code)) onChange(coCurrLevelKey(code), defaultLevel);
    if (multi && !["required", "preferred"].includes(String(values[CO_MULTICURRENCY_LEVEL_KEY] ?? ""))) {
      onChange(CO_MULTICURRENCY_LEVEL_KEY, defaultLevel);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concrete.join("|"), multi]);

  return (
    <div data-field="co-currencies">
      <CurrencyGrid
        selected={main}
        multicurrency={multi}
        otherCodes={other}
        onToggleFiat={(code) => {
          const next = values[coCurrKey(code)] !== true;
          onChange(coCurrKey(code), next);
          if (next) ensureLevel(code);
        }}
        onToggleMulticurrency={(next) => {
          onChange(CO_MULTICURRENCY_KEY, next);
          if (next) onChange(CO_MULTICURRENCY_LEVEL_KEY, String(values[CO_MULTICURRENCY_LEVEL_KEY] ?? "") || defaultLevel);
        }}
        onChangeOther={(codes) => {
          onPickerChange(CO_OTHER_CURRENCY_PICKER, codes);
          codes.forEach(ensureLevel);
        }}
        error={errors?.["co-currencies"]}
      />
      {multi && (
        <p className="hint">
          Multicurrency means holding several currency balances in one account. Also select the actual currencies you need
          ({concrete.join(", ") || "choose them above"}).
        </p>
      )}
      <p className="hint">
        Currency and rail requirements apply to every selected account type. A missing Must-have excludes a provider; a
        missing Good to have does not.
      </p>
      {concrete.map((code) => (
        <div key={code} className="check-block" data-field={coCurrLevelKey(code)}>
          <p className="field-label">{code}</p>
          <CoLevelToggle
            name={`co-${code}`}
            value={currencyLevel(values, code)}
            onChange={(v) => onChange(coCurrLevelKey(code), v)}
          />
          <FieldError id={coCurrLevelKey(code)} errors={errors} />
          {showRails && railsForCurrency(code).length > 0 && (
            <>
              <p className="text-sm text-[var(--muted)] mt-2">Payment rails for {code} (optional; they inherit this priority)</p>
              <div className="checks-grid">
                {railsForCurrency(code).map((r) => (
                  <label key={r.id} className="checkline">
                    <input
                      type="checkbox"
                      checked={values[coRailKey(r.id)] === true}
                      onChange={(e) => onChange(coRailKey(r.id), e.target.checked)}
                    />
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
            </>
          )}
          {showRails && railsForCurrency(code).length === 0 && (
            <p className="hint">No payment-rail catalogue is published for {code}; rails are confirmed during matching.</p>
          )}
        </div>
      ))}
      {multi && (
        <div className="check-block" data-field={CO_MULTICURRENCY_LEVEL_KEY}>
          <p className="field-label">Multicurrency account</p>
          <CoLevelToggle
            name="co-multicurrency"
            value={String(values[CO_MULTICURRENCY_LEVEL_KEY] ?? "")}
            onChange={(v) => onChange(CO_MULTICURRENCY_LEVEL_KEY, v)}
          />
          <FieldError id={CO_MULTICURRENCY_LEVEL_KEY} errors={errors} />
        </div>
      )}
    </div>
  );
}

const STATE_OPTIONS = [
  { id: "expected", label: "Expected activity" },
  { id: "none", label: "No activity" },
  { id: "unknown", label: "Not yet known" },
] as const;

/**
 * CR04.4-6 — direction-specific monthly forecast per currency and active account. Expected activity, No activity and
 * Not yet known are three distinct states; only Expected activity asks for bands, countries and a purpose.
 */
export function FlowSchedule({
  scope,
  currency,
  values,
  pickers,
  onChange,
  onPickerChange,
  errors,
}: {
  scope: CoFlowScope;
  currency: string;
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: OnChange;
  onPickerChange: (id: string, list: string[]) => void;
  errors: Errors;
}) {
  const title = scope === "operating" ? "Operating account — own funds" : "Dedicated client-funds account";
  return (
    <div className="panel nested-panel mt-4">
      <h3 className="mt-0">
        {title} — {currency}
      </h3>
      {(["in", "out"] as const).map((dir) => {
        const stateKey = flowKey(scope, currency, dir, "state");
        const amountKey = flowKey(scope, currency, dir, "amount");
        const countKey = flowKey(scope, currency, dir, "count");
        const purposeKey = flowKey(scope, currency, dir, "purpose");
        const countriesKey = flowCountriesKey(scope, currency, dir);
        const state = flowState(values, scope, currency, dir);
        const dirLabel = dir === "in" ? "Incoming" : "Outgoing";
        return (
          <div key={dir} className="mt-4" data-field={stateKey}>
            <p className="field-label">
              {dirLabel} monthly activity ({currency})
            </p>
            <div className="flex flex-wrap gap-4">
              {STATE_OPTIONS.map((o) => (
                <label key={o.id} className="checkline">
                  <input
                    type="radio"
                    name={stateKey}
                    checked={state === o.id}
                    onChange={() => {
                      onChange(stateKey, o.id);
                      // Keep the stored bands in step so every reader (review, export, matching) agrees.
                      if (o.id === "none") {
                        onChange(amountKey, "No activity");
                        onChange(countKey, "No activity");
                      } else if (o.id === "unknown") {
                        onChange(amountKey, "Not yet known");
                        onChange(countKey, "Not yet known");
                      } else {
                        if (["No activity", "Not yet known"].includes(String(values[amountKey] ?? ""))) onChange(amountKey, "");
                        if (["No activity", "Not yet known"].includes(String(values[countKey] ?? ""))) onChange(countKey, "");
                      }
                    }}
                  />
                  <span>{o.label}</span>
                </label>
              ))}
            </div>
            <FieldError id={stateKey} errors={errors} />
            {state === "expected" && (
              <>
                <label className="field" data-field={amountKey}>
                  <span>Expected monthly amount ({currency})</span>
                  <select value={String(values[amountKey] ?? "")} onChange={(e) => onChange(amountKey, e.target.value)}>
                    <option value="">Select…</option>
                    {CO_AMOUNT_RANGES.map((b) => (
                      <option key={b} value={b}>
                        {amountBandLabel(b, currency)}
                      </option>
                    ))}
                  </select>
                  <FieldError id={amountKey} errors={errors} />
                </label>
                <label className="field" data-field={countKey}>
                  <span>Expected monthly transaction count</span>
                  <select
                    value={normaliseCountBand(values[countKey])}
                    onChange={(e) => onChange(countKey, e.target.value)}
                  >
                    <option value="">Select…</option>
                    {CO_COUNT_RANGES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                  <FieldError id={countKey} errors={errors} />
                </label>
                <div data-field={countriesKey}>
                  <CountryMultiSelect
                    id={countriesKey}
                    label={dir === "in" ? "Main sending countries" : "Main destination countries"}
                    required
                    value={pickers[countriesKey] ?? []}
                    onChange={(next) => onPickerChange(countriesKey, next)}
                  />
                  <FieldError id={countriesKey} errors={errors} />
                </div>
                <label className="field" data-field={purposeKey}>
                  <span>Purpose</span>
                  <textarea
                    rows={2}
                    value={String(values[purposeKey] ?? "")}
                    onChange={(e) => onChange(purposeKey, e.target.value)}
                    placeholder="Describe how these funds will be used"
                  />
                  <FieldError id={purposeKey} errors={errors} />
                </label>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

export { clientFundsActive };
