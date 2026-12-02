"use client";

import { useState } from "react";
import { ISO_4217_FIAT_CODES, isKnownIsoCurrencyCode } from "@/lib/catalogues/currencies";

type Props = {
  id: string;
  label?: string;
  value: string[];
  onChange: (next: string[]) => void;
  /** Hide EUR/GBP/USD quick toggles (not used for local currency pickers). */
  hideProminent?: boolean;
  error?: string;
  hint?: string;
};

const PROMINENT = ["EUR", "GBP", "USD"] as const;

/**
 * MC05.3: searchable multi-select of real ISO fiat codes. EUR/GBP/USD are prominent; every other ISO fiat currency
 * is available through search. Invented codes (for example ZZZ) and crypto tickers are rejected on entry.
 */
export function IsoCurrencyPicker({ id, label, value, onChange, hideProminent, error, hint }: Props) {
  const [draft, setDraft] = useState("");
  const [localError, setLocalError] = useState("");
  const listId = `${id}-iso-list`;

  function add(raw: string) {
    const code = raw.trim().toUpperCase();
    if (!code) return;
    if (!isKnownIsoCurrencyCode(code)) {
      setLocalError(`"${code}" is not a valid ISO fiat currency code.`);
      return;
    }
    setLocalError("");
    if (!value.includes(code)) onChange([...value, code]);
    setDraft("");
  }

  const others = value.filter((c) => !(PROMINENT as readonly string[]).includes(c));

  return (
    <div className="field" data-field={id}>
      {label && <span>{label}</span>}
      {!hideProminent && (
        <div className="flex flex-wrap gap-4 mt-1">
          {PROMINENT.map((c) => (
            <label key={c} className="checkline">
              <input
                type="checkbox"
                checked={value.includes(c)}
                onChange={(e) => onChange(e.target.checked ? [...value, c] : value.filter((x) => x !== c))}
              />
              <span>{c}</span>
            </label>
          ))}
        </div>
      )}
      <div className="flex gap-2 flex-wrap items-center mt-2">
        <input
          className="input"
          list={listId}
          placeholder="Search ISO code, e.g. THB"
          value={draft}
          aria-label={label ? `${label} - add another currency` : "Add currency"}
          onChange={(e) => {
            setDraft(e.target.value.toUpperCase());
            setLocalError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            }
          }}
        />
        <datalist id={listId}>
          {ISO_4217_FIAT_CODES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <button type="button" className="btn btn-secondary" onClick={() => add(draft)}>
          Add
        </button>
      </div>
      {hint && <p className="hint">{hint}</p>}
      {others.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-2">
          {others.map((c) => (
            <button
              key={c}
              type="button"
              className="btn btn-secondary"
              aria-label={`Remove ${c}`}
              onClick={() => onChange(value.filter((x) => x !== c))}
            >
              {c} ×
            </button>
          ))}
        </div>
      )}
      {(localError || error) && (
        <p className="field-error" role="alert">
          {localError || error}
        </p>
      )}
    </div>
  );
}
