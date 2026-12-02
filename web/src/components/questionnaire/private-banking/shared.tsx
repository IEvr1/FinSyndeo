"use client";

import { useState } from "react";
import { CurrencyGrid } from "@/components/questionnaire/CurrencyGrid";
import {
  PB_CURRENCIES,
  currKey,
  currLevelKey,
  railKey,
  railsForCurrency,
} from "@/lib/questionnaire/private-banking-config";
import {
  PB_MULTICURRENCY_KEY,
  PB_OTHER_CURRENCY_PICKER,
  pbSelectedCurrencies,
} from "@/lib/questionnaire/pb-helpers";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";

export function LevelToggle({
  name,
  value,
  onChange,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="level-toggle" role="group" aria-label={`Priority for ${name}`}>
      <label>
        <input type="radio" name={name} checked={value === "required"} onChange={() => onChange("required")} />
        Must-have
      </label>
      <label>
        <input type="radio" name={name} checked={value !== "required"} onChange={() => onChange("preferred")} />
        Good to have
      </label>
    </div>
  );
}

export function FieldError({ id, errors }: { id: string; errors?: Record<string, string> }) {
  const msg = errors?.[id];
  if (!msg) return null;
  return (
    <p className="field-error" id={`${id}-error`} role="alert">
      {msg}
    </p>
  );
}

/** Radio group with stable ids; used for Yes/No/Not yet known style questions. */
export function ChoiceGroup({
  name,
  value,
  options,
  onChange,
  legend,
  error,
  dataField,
}: {
  name: string;
  value: string;
  options: ReadonlyArray<{ id: string; label: string }>;
  onChange: (id: string) => void;
  legend?: string;
  error?: string;
  dataField?: string;
}) {
  return (
    <fieldset className="field" data-field={dataField ?? name}>
      {legend && <legend className="field-label">{legend}</legend>}
      <div className="flex flex-wrap gap-4">
        {options.map((o) => (
          <label key={o.id} className="checkline">
            <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export const YES_NO_UNKNOWN = [
  { id: "Yes", label: "Yes" },
  { id: "No", label: "No" },
  { id: "Not yet known", label: "Not yet known" },
] as const;

type CurrencyBlockProps = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
  /** Quick Check treats chosen currencies as requested (Must-have); full questionnaire defaults to Good to have. */
  defaultLevel?: "required" | "preferred";
  showLevels?: boolean;
  showRails?: boolean;
};

/** G01 currency layout shared by Quick Check and the full questionnaire (EUR/GBP, USD/Multicurrency, Other). */
export function PbCurrencyBlock({
  values,
  pickers,
  onChange,
  onPickerChange,
  fieldErrors,
  defaultLevel = "preferred",
  showLevels = true,
  showRails = true,
}: CurrencyBlockProps) {
  const selected = pbSelectedCurrencies(values, pickers);
  const mainSelected = PB_CURRENCIES.filter((c) => values[currKey(c)] === true) as string[];
  const otherCodes = pickers[PB_OTHER_CURRENCY_PICKER] ?? [];

  function ensureLevel(code: string) {
    if (!values[currLevelKey(code)]) onChange(currLevelKey(code), defaultLevel);
  }

  return (
    <div data-field="pb-currencies">
      <CurrencyGrid
        selected={mainSelected}
        multicurrency={values[PB_MULTICURRENCY_KEY] === true}
        otherCodes={otherCodes}
        onToggleFiat={(code) => {
          const next = values[currKey(code)] !== true;
          onChange(currKey(code), next);
          if (next) ensureLevel(code);
        }}
        onToggleMulticurrency={(next) => onChange(PB_MULTICURRENCY_KEY, next)}
        onChangeOther={(codes) => {
          onPickerChange(PB_OTHER_CURRENCY_PICKER, codes);
          codes.forEach(ensureLevel);
        }}
        error={fieldErrors?.["pb-currencies"]}
      />
      {values[PB_MULTICURRENCY_KEY] === true && (
        <p className="hint">
          Multicurrency means holding your selected balances ({selected.join(", ") || "choose currencies above"}) within
          one account.
        </p>
      )}
      {showLevels &&
        selected.map((code) => (
          <div key={code} className="check-block">
            <p className="field-label">{code}</p>
            <LevelToggle
              name={`curr-${code}`}
              value={String(values[currLevelKey(code)] ?? defaultLevel)}
              onChange={(v) => onChange(currLevelKey(code), v)}
            />
            <FieldError id={`pb-curr-level:${code}`} errors={fieldErrors} />
            {showRails && railsForCurrency(code).length > 0 && (
              <>
                <p className="text-sm text-[var(--muted)] mt-2">Payment methods for {code} (optional)</p>
                <div className="checks-grid">
                  {railsForCurrency(code).map((r) => (
                    <label key={r.id} className="checkline">
                      <input
                        type="checkbox"
                        checked={values[railKey(r.id)] === true}
                        onChange={(e) => onChange(railKey(r.id), e.target.checked)}
                      />
                      <span>{r.label}</span>
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
        ))}
    </div>
  );
}

/** Repeatable free-text list (institution names/websites). Stores into a picker-style string[]. */
export function NameListInput({
  id,
  label,
  placeholder,
  value,
  onChange,
  hint,
  disabled,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string[];
  onChange: (next: string[]) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  function add() {
    const t = draft.trim();
    if (!t) return;
    if (value.some((v) => v.toLowerCase() === t.toLowerCase())) {
      setDraft("");
      return;
    }
    onChange([...value, t]);
    setDraft("");
  }
  return (
    <div className="field" data-field={id}>
      <span>{label}</span>
      <div className="flex gap-2 flex-wrap items-center">
        <input
          id={id}
          className="input"
          value={draft}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn btn-secondary" disabled={disabled} onClick={add}>
          Add
        </button>
      </div>
      {hint && <p className="hint">{hint}</p>}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-2">
          {value.map((v) => (
            <button
              key={v}
              type="button"
              className="btn btn-secondary"
              disabled={disabled}
              onClick={() => onChange(value.filter((x) => x !== v))}
              aria-label={`Remove ${v}`}
            >
              {v} Ã—
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

