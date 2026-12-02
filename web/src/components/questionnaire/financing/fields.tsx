"use client";

import { ISO_4217_FIAT_CODES } from "@/lib/catalogues/currencies";
import { FINANCE_CURRENCIES, FINANCE_CURRENCY_OTHER } from "@/lib/questionnaire/financing-config";
import { currencySymbol, formatThousands, str, unformatAmount } from "@/lib/questionnaire/financing-helpers";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { FieldError } from "@/components/questionnaire/private-banking/shared";

export { FieldError };

export type FieldProps = {
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Record<string, string>;
};

/** EUR / GBP / USD / Other. Other always needs an actual ISO fiat code (FN04.1, FN06.1, FN08.2, FN09.2). */
export function FinanceCurrencyField({
  id,
  label,
  choice,
  other,
  onChoice,
  onOther,
  error,
  hint,
}: {
  id: string;
  label: string;
  choice: string;
  other: string;
  onChoice: (v: string) => void;
  onOther: (v: string) => void;
  error?: string;
  hint?: string;
}) {
  return (
    <fieldset className="field" data-field={id}>
      <legend className="field-label">{label}</legend>
      <div className="flex flex-wrap gap-5">
        {[...FINANCE_CURRENCIES, FINANCE_CURRENCY_OTHER].map((c) => (
          <label key={c} className="checkline">
            <input
              type="radio"
              name={id}
              checked={choice === c}
              onChange={() => {
                onChoice(c);
                if (c !== FINANCE_CURRENCY_OTHER) onOther("");
              }}
            />
            <span>{c === FINANCE_CURRENCY_OTHER ? "Other" : `${c} (${currencySymbol(c)})`}</span>
          </label>
        ))}
      </div>
      {choice === FINANCE_CURRENCY_OTHER && (
        <label className="field mt-2" data-field={`${id}-other`}>
          <span>ISO currency code</span>
          <input
            list={`${id}-iso`}
            value={other}
            maxLength={3}
            placeholder="e.g. CHF, JPY, AED"
            onChange={(e) => onOther(e.target.value.toUpperCase())}
          />
          <datalist id={`${id}-iso`}>
            {ISO_4217_FIAT_CODES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
      )}
      {hint && <small className="hint">{hint}</small>}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Amount input: thousands separators while typing, plain digits stored. */
export function MoneyInput({
  id,
  label,
  value,
  currency,
  onChange,
  error,
  hint,
  allowNegative,
}: {
  id: string;
  label: string;
  value: string;
  currency?: string;
  onChange: (digits: string) => void;
  error?: string;
  hint?: string;
  allowNegative?: boolean;
}) {
  const negative = allowNegative && value.trim().startsWith("-");
  const shown = (negative ? "-" : "") + formatThousands(value.replace(/^-/, ""));
  return (
    <label className="field" data-field={id}>
      <span>{label}</span>
      <span className="flex items-center gap-2">
        {currency ? <span aria-hidden="true">{currencySymbol(currency)}</span> : null}
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={shown}
          onChange={(e) => {
            const raw = e.target.value;
            const neg = allowNegative && raw.trim().startsWith("-");
            const digits = unformatAmount(raw);
            onChange(neg ? `-${digits}` : digits);
          }}
        />
        {currency ? <span className="hint">{currency}</span> : null}
      </span>
      {hint && <small className="hint">{hint}</small>}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </label>
  );
}

export function RadioChoice({
  name,
  legend,
  value,
  options,
  onChange,
  error,
  dataField,
  helper,
}: {
  name: string;
  legend: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (v: string) => void;
  error?: string;
  dataField?: string;
  helper?: string;
}) {
  return (
    <fieldset className="field" data-field={dataField ?? name}>
      <legend className="field-label">{legend}</legend>
      {helper && <p className="hint mb-2">{helper}</p>}
      <div className="flex flex-wrap gap-5">
        {options.map((o) => (
          <label key={o.value} className="checkline">
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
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

export const YES_NO = [
  { value: "Yes", label: "Yes" },
  { value: "No", label: "No" },
] as const;

export function textValue(values: QuestionnaireValues, key: string): string {
  return str(values[key]);
}
