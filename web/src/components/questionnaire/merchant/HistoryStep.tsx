"use client";

import { FieldError } from "@/components/questionnaire/private-banking/shared";
import {
  MERCHANT_HISTORY_KEYS as H,
  MERCHANT_HISTORY_PROVIDE_NOTE,
  MERCHANT_HISTORY_STATUS,
  MERCHANT_PCI_OPTIONAL_HELPER,
  MERCHANT_PCI_STATUS,
  MERCHANT_RATIO_HELP,
  MERCHANT_STATEMENT_AVAILABILITY,
  chargebackCountKey,
  chargebackRatioKey,
  chargebackUnavailableKey,
  formatChargebackMonthLabel,
} from "@/lib/questionnaire/merchant-config";
import { applicableHistoryMonths, bool, latestCompletedMonth, str } from "@/lib/questionnaire/merchant-helpers";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = {
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Record<string, string>;
};

/**
 * MC06: short processing history. At most six applicable completed months of chargeback figures, newest first,
 * built backwards from the last processing month for a former processor. A new merchant has no history requirements.
 * Unavailable figures never become zero and never need an explanation.
 */
export function HistoryStep({ values, onChange, fieldErrors }: Props) {
  const status = str(values[H.status] || values.history);
  const experienced = status === "currently" || status === "previously";
  const months = applicableHistoryMonths(values);
  const completed = Number(str(values[H.months] ?? values["history-months"] ?? values["completed-months"]));
  const allUnavailable = bool(values[H.unavailableAll]);

  function markAll(on: boolean) {
    onChange(H.unavailableAll, on);
    for (const ym of months) {
      onChange(chargebackUnavailableKey(ym), on);
      if (on) {
        onChange(chargebackCountKey(ym), "");
        onChange(chargebackRatioKey(ym), "");
      }
    }
  }

  return (
    <>
      <p className="lead">Processing history</p>

      <fieldset className="field" data-field={H.status}>
        <legend className="field-label">Card processing status</legend>
        {MERCHANT_HISTORY_STATUS.map((s) => (
          <label key={s.value} className="checkline" style={{ marginBottom: "0.5rem" }}>
            <input
              type="radio"
              name={H.status}
              checked={status === s.value}
              onChange={() => {
                onChange(H.status, s.value);
                onChange("history", s.value);
                if (s.value === "never") {
                  // A new merchant has no historical chargeback requirements.
                  onChange(H.months, "");
                  onChange(H.lastMonth, "");
                  onChange(H.unavailableAll, false);
                }
                if (s.value !== "previously") onChange(H.lastMonth, "");
              }}
            />
            <span>{s.label}</span>
          </label>
        ))}
      </fieldset>
      <FieldError id={H.status} errors={fieldErrors} />

      {experienced && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="field" data-field={H.months}>
            <span>Total completed processing months</span>
            <input
              type="number"
              min={0}
              max={600}
              step={1}
              inputMode="numeric"
              value={str(values[H.months] ?? values["history-months"] ?? values["completed-months"])}
              onChange={(e) => {
                onChange(H.months, e.target.value);
                onChange("history-months", e.target.value);
                onChange("completed-months", e.target.value);
              }}
            />
            <small className="hint">Up to the latest six completed months are shown below.</small>
            <FieldError id={H.months} errors={fieldErrors} />
          </label>
          {status === "previously" && (
            <label className="field" data-field={H.lastMonth}>
              <span>Last month in which card payments were processed</span>
              <input
                type="month"
                max={latestCompletedMonth()}
                value={str(values[H.lastMonth])}
                onChange={(e) => onChange(H.lastMonth, e.target.value)}
              />
              <FieldError id={H.lastMonth} errors={fieldErrors} />
            </label>
          )}
        </div>
      )}

      {experienced && months.length > 0 && (
        <section className="panel mb-4">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-2">
            <h3 className="mt-0 mb-0">Chargebacks, latest {months.length} completed {months.length === 1 ? "month" : "months"}</h3>
            <button type="button" className="btn btn-secondary" onClick={() => markAll(!allUnavailable)}>
              {allUnavailable ? "Clear unavailable marks" : "Mark all figures unavailable"}
            </button>
          </div>
          <p className="hint mb-2">{MERCHANT_RATIO_HELP} Genuine zeroes are accepted; unavailable is not the same as zero.</p>
          <div className="hidden md:grid grid-cols-12 gap-3 field-label" aria-hidden="true">
            <span className="col-span-3">Month</span>
            <span className="col-span-3">Chargeback count</span>
            <span className="col-span-3">Chargeback ratio (%)</span>
            <span className="col-span-3">Figures unavailable</span>
          </div>
          {months.map((ym) => {
            const unavailable = allUnavailable || bool(values[chargebackUnavailableKey(ym)]);
            return (
              <div key={ym} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end mb-2">
                <p className="md:col-span-3 mb-0">{formatChargebackMonthLabel(ym)}</p>
                <label className="field md:col-span-3 mb-0" data-field={chargebackCountKey(ym)}>
                  <span className="md:sr-only">Chargeback count</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    disabled={unavailable}
                    value={unavailable ? "" : str(values[chargebackCountKey(ym)])}
                    onChange={(e) => onChange(chargebackCountKey(ym), e.target.value)}
                    aria-label={`Chargeback count ${formatChargebackMonthLabel(ym)}`}
                  />
                </label>
                <label className="field md:col-span-3 mb-0" data-field={chargebackRatioKey(ym)}>
                  <span className="md:sr-only">Chargeback ratio (%)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    inputMode="decimal"
                    disabled={unavailable}
                    value={unavailable ? "" : str(values[chargebackRatioKey(ym)])}
                    onChange={(e) => onChange(chargebackRatioKey(ym), e.target.value)}
                    aria-label={`Chargeback ratio (%) ${formatChargebackMonthLabel(ym)}`}
                  />
                </label>
                <label className="checkline md:col-span-3">
                  <input
                    type="checkbox"
                    checked={unavailable}
                    onChange={(e) => {
                      if (allUnavailable && !e.target.checked) onChange(H.unavailableAll, false);
                      onChange(chargebackUnavailableKey(ym), e.target.checked);
                      if (e.target.checked) {
                        onChange(chargebackCountKey(ym), "");
                        onChange(chargebackRatioKey(ym), "");
                      }
                    }}
                  />
                  <span>Unavailable</span>
                </label>
                <div className="md:col-span-12">
                  <FieldError id={chargebackCountKey(ym)} errors={fieldErrors} />
                  <FieldError id={chargebackRatioKey(ym)} errors={fieldErrors} />
                </div>
              </div>
            );
          })}
          {(Number.isFinite(completed) ? completed : 0) < 6 && (
            <label className="field mt-2" data-field={H.availableMonths}>
              <span>
                How many months of history could be provided? <span className="optional">Optional</span>
              </span>
              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={str(values[H.availableMonths])}
                onChange={(e) => onChange(H.availableMonths, e.target.value)}
              />
              <FieldError id={H.availableMonths} errors={fieldErrors} />
            </label>
          )}
          <label className="field mt-2">
            <span>
              Explanation <span className="optional">Optional</span>
            </span>
            <textarea
              rows={2}
              value={str(values["merchant-cb-explanation"])}
              onChange={(e) => onChange("merchant-cb-explanation", e.target.value)}
            />
            <small className="hint">An explanation never prevents you from continuing.</small>
          </label>
        </section>
      )}

      {experienced && (
        <>
          <label className="field" data-field="merchant-current-provider">
            <span>
              Current processing provider <span className="optional">Optional</span>
            </span>
            <input
              value={str(values["merchant-current-provider"] ?? values["current-provider"])}
              onChange={(e) => {
                onChange("merchant-current-provider", e.target.value);
                onChange("current-provider", e.target.value);
              }}
            />
          </label>

          <label className="field" data-field="merchant-statement-availability">
            <span>
              Could this history be provided to a financial institution? <span className="optional">Optional</span>
            </span>
            <select
              value={str(values["merchant-statement-availability"])}
              onChange={(e) => onChange("merchant-statement-availability", e.target.value)}
            >
              <option value="">Select…</option>
              {MERCHANT_STATEMENT_AVAILABILITY.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <small className="hint">{MERCHANT_HISTORY_PROVIDE_NOTE}</small>
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="field" data-field="merchant-fraud">
              <span>
                Fraud ratio (%) <span className="optional">Optional</span>
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                inputMode="decimal"
                value={str(values["merchant-fraud"] ?? values["fraud-ratio"])}
                onChange={(e) => {
                  onChange("merchant-fraud", e.target.value);
                  onChange("fraud-ratio", e.target.value);
                  if (!e.target.value) onChange(H.fraudMonth, "");
                }}
              />
            </label>
            {str(values["merchant-fraud"] ?? values["fraud-ratio"]) !== "" && (
              <label className="field" data-field={H.fraudMonth}>
                <span>
                  Fraud ratio reporting month <span className="optional">Optional</span>
                </span>
                <input
                  type="month"
                  max={latestCompletedMonth()}
                  value={str(values[H.fraudMonth])}
                  onChange={(e) => onChange(H.fraudMonth, e.target.value)}
                />
              </label>
            )}
          </div>
        </>
      )}

      <label className="field" data-field="merchant-pci">
        <span>
          PCI DSS status <span className="optional">Optional</span>
        </span>
        <select value={str(values["merchant-pci"])} onChange={(e) => onChange("merchant-pci", e.target.value)}>
          <option value="">Select…</option>
          {MERCHANT_PCI_STATUS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <small className="hint">{MERCHANT_PCI_OPTIONAL_HELPER}</small>
      </label>
    </>
  );
}
