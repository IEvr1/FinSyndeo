"use client";

/**
 * G01 — Applicant currency grid: EUR / GBP then USD / Multicurrency; Other follows.
 * Provider PB uses providerLayout.
 */

import { useState } from "react";
import {
  APPLICANT_CURRENCY_GRID,
  OTHER_FIAT_SUGGESTIONS,
  PROVIDER_PB_CURRENCY_GRID,
} from "@/lib/catalogues/currencies";

type Props = {
  selected: string[];
  multicurrency: boolean;
  otherCodes: string[];
  onToggleFiat: (code: string) => void;
  onToggleMulticurrency: (next: boolean) => void;
  onChangeOther: (codes: string[]) => void;
  layout?: "applicant" | "provider_pb";
  error?: string;
};

export function CurrencyGrid({
  selected,
  multicurrency,
  otherCodes,
  onToggleFiat,
  onToggleMulticurrency,
  onChangeOther,
  layout = "applicant",
  error,
}: Props) {
  const grid = layout === "provider_pb" ? PROVIDER_PB_CURRENCY_GRID : APPLICANT_CURRENCY_GRID;
  const [otherInput, setOtherInput] = useState("");

  function addOther() {
    const code = otherInput.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(code) && !otherCodes.includes(code) && !["EUR", "GBP", "USD"].includes(code)) {
      onChangeOther([...otherCodes, code]);
      setOtherInput("");
    }
  }

  return (
    <div className="currency-grid" data-layout={layout}>
      <div className="service-card-grid">
        {grid.map((item) => {
          if (item.kind === "multicurrency") {
            return (
              <label key={item.id} className="service-card">
                <input
                  type="checkbox"
                  checked={multicurrency}
                  onChange={(e) => onToggleMulticurrency(e.target.checked)}
                />
                <span className="service-card-title">{item.label}</span>
                <span className="service-card-desc">Hold selected balances in one account</span>
              </label>
            );
          }
          return (
            <label key={item.id} className="service-card">
              <input
                type="checkbox"
                checked={selected.includes(item.id)}
                onChange={() => onToggleFiat(item.id)}
              />
              <span className="service-card-title">{item.label}</span>
            </label>
          );
        })}
      </div>

      <div className="mt-4">
        <p className="field-label">Other currencies</p>
        <p className="hint mb-2">
          Searchable ISO fiat codes (for example CHF). Multicurrency is not a currency code.
        </p>
        <div className="flex gap-2 flex-wrap items-center">
          <input
            className="input"
            list="other-fiat-suggestions"
            placeholder="e.g. CHF"
            value={otherInput}
            onChange={(e) => setOtherInput(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addOther();
              }
            }}
          />
          <datalist id="other-fiat-suggestions">
            {OTHER_FIAT_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <button type="button" className="btn btn-secondary" onClick={addOther}>
            Add
          </button>
        </div>
        {otherCodes.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {otherCodes.map((c) => (
              <button
                key={c}
                type="button"
                className="btn btn-secondary"
                onClick={() => onChangeOther(otherCodes.filter((x) => x !== c))}
              >
                {c} ×
              </button>
            ))}
          </div>
        )}
      </div>
      {error && <p className="field-error mt-2">{error}</p>}
    </div>
  );
}
