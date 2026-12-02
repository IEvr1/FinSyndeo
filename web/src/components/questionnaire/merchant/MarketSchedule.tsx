"use client";

import { useMemo } from "react";
import { FieldError } from "@/components/questionnaire/private-banking/shared";
import { REGION_CATALOGUE } from "@/lib/catalogues/regions";
import { sharesReconcile } from "@/lib/matching/contract/merchant-math";
import {
  MERCHANT_CARD_COUNT_KEY,
  MERCHANT_CARD_VOLUME_EUR_KEY,
  MERCHANT_METHOD_DEFS,
  MERCHANT_METHODS_KEY,
  MERCHANT_SHARE_TOLERANCE,
  marketsKey,
  methodDef,
  newMarketRowId,
  parseMarkets,
  parseMethodRows,
  serializeMarkets,
  serializeMethodRows,
  type MerchantLocalMethodLine,
  type MerchantMarketRow,
  type MerchantMethodId,
  type MerchantMethodRow,
} from "@/lib/questionnaire/merchant-config";
import { bool, num, selectableMarketCountries, str } from "@/lib/questionnaire/merchant-helpers";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { IsoCurrencyPicker } from "./IsoCurrencyPicker";

type Props = {
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Record<string, string>;
};

function totalOf(raw: string[]): { total: number; ok: boolean } {
  const positives = raw.map((s) => num(s)).filter((n): n is number => n !== null && n > 0);
  if (!positives.length) return { total: 0, ok: false };
  const r = sharesReconcile(positives, 100, MERCHANT_SHARE_TOLERANCE);
  return { total: r.total, ok: r.ok };
}

/**
 * MC05: two compact, independent sections. Customer markets (type, country/region, share) and business-wide payment
 * methods (one row per method). Neither section asks about the other and there are no per-market methods and no
 * per-currency volumes. Cards carry one EUR-equivalent monthly volume and one monthly count across all currencies.
 */
export function MarketSchedule({ values, onChange, fieldErrors }: Props) {
  const countries = useMemo(() => selectableMarketCountries(), []);
  const markets = parseMarkets(values);
  const methods = parseMethodRows(values);

  const saveMarkets = (next: MerchantMarketRow[]) => onChange(marketsKey, serializeMarkets(next));
  const saveMethods = (next: MerchantMethodRow[]) => onChange(MERCHANT_METHODS_KEY, serializeMethodRows(next));
  const patchMarket = (id: string, patch: Partial<MerchantMarketRow>) =>
    saveMarkets(markets.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const patchMethod = (id: MerchantMethodId, patch: Partial<MerchantMethodRow>) =>
    saveMethods(methods.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  const marketTotal = totalOf(markets.map((m) => m.sharePercent));
  const methodTotal = totalOf(methods.map((m) => m.sharePercent));
  const missingMethods = MERCHANT_METHOD_DEFS.filter((d) => !methods.some((m) => m.id === d.id));
  const cardsActive = methods.some((m) => m.id === "cards" && (num(m.sharePercent) ?? 0) > 0);

  function patchLocal(rowId: MerchantMethodId, lineId: string, patch: Partial<MerchantLocalMethodLine>) {
    const row = methods.find((m) => m.id === rowId);
    if (!row) return;
    patchMethod(rowId, { local: (row.local ?? []).map((l) => (l.id === lineId ? { ...l, ...patch } : l)) });
  }

  return (
    <>
      <p className="lead">Customer markets and payment methods</p>

      {/* ── Customer markets ───────────────────────────────────────────── */}
      <section className="panel" data-field={marketsKey}>
        <h2 className="mt-0">Customer markets</h2>
        <p className="hint mb-3">
          Where your customers are, as a share (%) of total monthly processing. Shares of the listed markets total 100%.
          Separately listed countries are excluded from their region automatically.
        </p>
        <div className="hidden md:grid grid-cols-12 gap-3 field-label" aria-hidden="true">
          <span className="col-span-3">Type</span>
          <span className="col-span-5">Country / region</span>
          <span className="col-span-2">Share (%)</span>
          <span className="col-span-2" />
        </div>
        {markets.map((m, i) => (
          <div key={m.id} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end mb-2" data-field={`${marketsKey}:${m.id}:name`}>
            <label className="field md:col-span-3 mb-0">
              <span className="md:sr-only">Type</span>
              <select
                value={m.kind}
                onChange={(e) => patchMarket(m.id, { kind: e.target.value as "country" | "region", name: "" })}
              >
                <option value="country">Country</option>
                <option value="region">Region</option>
              </select>
            </label>
            <label className="field md:col-span-5 mb-0">
              <span className="md:sr-only">Country / region</span>
              <select value={m.name} onChange={(e) => patchMarket(m.id, { name: e.target.value })}>
                <option value="">Select…</option>
                {(m.kind === "region" ? REGION_CATALOGUE.map((r) => r.label) : countries).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="field md:col-span-2 mb-0" data-field={`${marketsKey}:${m.id}:share`}>
              <span className="md:sr-only">Share (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={0.01}
                inputMode="decimal"
                value={m.sharePercent}
                onChange={(e) => patchMarket(m.id, { sharePercent: e.target.value })}
                aria-label={`Share (%) for market ${i + 1}`}
              />
            </label>
            <button
              type="button"
              className="mini md:col-span-2"
              onClick={() => saveMarkets(markets.filter((x) => x.id !== m.id))}
            >
              Remove
            </button>
            <div className="md:col-span-12">
              <FieldError id={`${marketsKey}:${m.id}:name`} errors={fieldErrors} />
              <FieldError id={`${marketsKey}:${m.id}:share`} errors={fieldErrors} />
            </div>
          </div>
        ))}
        <button
          type="button"
          className="btn mt-2"
          onClick={() => saveMarkets([...markets, { id: newMarketRowId(), kind: "country", name: "", sharePercent: "" }])}
        >
          Add country / region
        </button>
        <p className={marketTotal.ok || !markets.length ? "hint mt-2" : "field-error mt-2"}>
          Market total: {marketTotal.total}% (must be 100%)
        </p>
        <FieldError id={marketsKey} errors={fieldErrors} />
        <FieldError id={`${marketsKey}:total`} errors={fieldErrors} />
      </section>

      {/* ── Payment methods ────────────────────────────────────────────── */}
      <section className="panel mt-4" data-field="merchant-methods">
        <h2 className="mt-0">Payment methods</h2>
        <p className="hint mb-3">
          One row per method for the whole business, as a share (%) of total monthly processing. Method shares total 100%
          independently of the markets above.
        </p>
        {methods.map((row) => {
          const def = methodDef(row.id);
          if (!def) return null;
          const active = (num(row.sharePercent) ?? 0) > 0;
          return (
            <div key={row.id} className="panel nested-panel mb-3" data-field={`merchant-method:${row.id}:share`}>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-6">
                  <p className="field-label mb-0">{def.label}</p>
                  {def.helper && <small className="hint">{def.helper}</small>}
                </div>
                <label className="field md:col-span-3 mb-0">
                  <span className="md:sr-only">Share (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.01}
                    inputMode="decimal"
                    value={row.sharePercent}
                    onChange={(e) => patchMethod(row.id, { sharePercent: e.target.value })}
                    aria-label={`Share (%) for ${def.label}`}
                    placeholder="Share (%)"
                  />
                </label>
                <button
                  type="button"
                  className="mini md:col-span-3"
                  onClick={() => saveMethods(methods.filter((m) => m.id !== row.id))}
                >
                  Remove
                </button>
              </div>
              <FieldError id={`merchant-method:${row.id}:share`} errors={fieldErrors} />

              {active && def.currencyMode === "fiat" && (
                <div data-field={`merchant-method:${row.id}:currencies`}>
                  <IsoCurrencyPicker
                    id={`merchant-method-${row.id}-currencies`}
                    label="Fiat currencies"
                    value={row.currencies}
                    onChange={(next) => patchMethod(row.id, { currencies: next })}
                    error={fieldErrors?.[`merchant-method:${row.id}:currencies`]}
                  />
                </div>
              )}

              {active && def.currencyMode === "local" && (
                <div data-field={`merchant-method:${row.id}:local`}>
                  {(row.local ?? []).map((l, i) => (
                    <div key={l.id} className="panel nested-panel mb-2">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        <label className="field md:col-span-8 mb-0" data-field={`merchant-method:${row.id}:local:${i}:name`}>
                          <span>Local payment method</span>
                          <input
                            value={l.name}
                            placeholder="e.g. PIX, PromptPay, SPEI"
                            onChange={(e) => patchLocal(row.id, l.id, { name: e.target.value })}
                          />
                        </label>
                        <button
                          type="button"
                          className="mini md:col-span-4"
                          onClick={() => patchMethod(row.id, { local: (row.local ?? []).filter((x) => x.id !== l.id) })}
                        >
                          Remove
                        </button>
                      </div>
                      <FieldError id={`merchant-method:${row.id}:local:${i}:name`} errors={fieldErrors} />
                      <div data-field={`merchant-method:${row.id}:local:${i}:currencies`}>
                        <IsoCurrencyPicker
                          id={`merchant-local-${l.id}-currencies`}
                          label="Local currencies"
                          hideProminent
                          hint="Name the actual currencies, for example THB, BRL or MXN."
                          value={l.currencies}
                          onChange={(next) => patchLocal(row.id, l.id, { currencies: next })}
                          error={fieldErrors?.[`merchant-method:${row.id}:local:${i}:currencies`]}
                        />
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      patchMethod(row.id, {
                        local: [
                          ...(row.local ?? []),
                          // Currencies chosen in Quick Check carry forward; nothing is invented.
                          { id: newMarketRowId(), name: "", currencies: (row.local ?? []).length ? [] : row.currencies },
                        ],
                      })
                    }
                  >
                    Add local payment method
                  </button>
                  <FieldError id={`merchant-method:${row.id}:local`} errors={fieldErrors} />
                </div>
              )}
            </div>
          );
        })}

        {missingMethods.length > 0 && (
          <label className="field">
            <span>Add a payment method</span>
            <select
              value=""
              onChange={(e) => {
                const id = e.target.value as MerchantMethodId;
                if (id) saveMethods([...methods, { id, sharePercent: "", currencies: [] }]);
              }}
            >
              <option value="">Select…</option>
              {missingMethods.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <p className={methodTotal.ok || !methods.length ? "hint mt-2" : "field-error mt-2"}>
          Payment-method total: {methodTotal.total}% (must be 100%)
        </p>
        <FieldError id="merchant-methods" errors={fieldErrors} />
        <FieldError id="merchant-methods:total" errors={fieldErrors} />

        {cardsActive && (
          <div className="panel nested-panel mt-3" data-field={MERCHANT_CARD_VOLUME_EUR_KEY}>
            <h3 className="mt-0">Cards: monthly volume and count</h3>
            <p className="hint">One figure each, across all card currencies. Not filled from your Quick Check estimate.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="field" data-field={MERCHANT_CARD_VOLUME_EUR_KEY}>
                <span>Monthly card volume (EUR equivalent)</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  disabled={bool(values["merchant-card-unknown"])}
                  value={str(values[MERCHANT_CARD_VOLUME_EUR_KEY])}
                  onChange={(e) => onChange(MERCHANT_CARD_VOLUME_EUR_KEY, e.target.value)}
                />
                <FieldError id={MERCHANT_CARD_VOLUME_EUR_KEY} errors={fieldErrors} />
              </label>
              <label className="field" data-field={MERCHANT_CARD_COUNT_KEY}>
                <span>Monthly card transaction count</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  disabled={bool(values["merchant-card-unknown"])}
                  value={str(values[MERCHANT_CARD_COUNT_KEY])}
                  onChange={(e) => onChange(MERCHANT_CARD_COUNT_KEY, e.target.value)}
                />
                <FieldError id={MERCHANT_CARD_COUNT_KEY} errors={fieldErrors} />
              </label>
            </div>
            <label className="checkline">
              <input
                type="checkbox"
                checked={bool(values["merchant-card-unknown"])}
                onChange={(e) => {
                  onChange("merchant-card-unknown", e.target.checked);
                  if (e.target.checked) {
                    onChange(MERCHANT_CARD_VOLUME_EUR_KEY, "");
                    onChange(MERCHANT_CARD_COUNT_KEY, "");
                  }
                }}
              />
              <span>Not yet known</span>
            </label>
          </div>
        )}
      </section>
    </>
  );
}
