"use client";

import { FieldError } from "@/components/questionnaire/private-banking/shared";
import {
  MERCHANT_BANKING_SEPARATE,
  MERCHANT_CRYPTO_ASSETS,
  MERCHANT_CRYPTO_NETWORKS,
  MERCHANT_OWN_BANK_BLOCK,
  MERCHANT_OWN_BANK_KEY,
  MERCHANT_OWN_BANK_QUESTION,
  MERCHANT_SETTLEMENT_BOTH_MODES,
  MERCHANT_SETTLEMENT_CURRENCIES,
  MERCHANT_SETTLEMENT_KEYS as S,
  MERCHANT_SETTLEMENT_OWN_ACCOUNT_STATEMENT,
  MERCHANT_SETTLEMENT_TYPE,
  receiveNotSureKey,
  receiveRailKey,
  settlementCurrencyKey,
} from "@/lib/questionnaire/merchant-config";
import {
  SETTLE_OTHER_PICKER,
  activeCryptoPairs,
  activeSettlementCurrencies,
  bool,
  parseJsonList,
  receivingRailOptions,
  settlementIncludesCrypto,
  settlementIncludesFiat,
  settlementSplit,
  str,
  type CryptoPair,
} from "@/lib/questionnaire/merchant-helpers";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { IsoCurrencyPicker } from "./IsoCurrencyPicker";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
};

function newPairId() {
  return `pair-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * MC08: settlement and the mandatory own-legal-name bank account. Fiat settlement currencies stay separate from
 * processing currencies and from crypto assets; one set of receiving rails per selected currency; linked crypto
 * asset/network pairs. Irrelevant branches are deactivated (ignored) when the settlement type changes.
 */
export function SettlementStep({ values, pickers, onChange, onPickerChange, fieldErrors }: Props) {
  const own = str(values[MERCHANT_OWN_BANK_KEY]);
  const type = str(values[S.type] || values["settlement-type"]);
  const bothMode = str(values[S.bothMode]);
  const fiat = settlementIncludesFiat(type);
  const crypto = settlementIncludesCrypto(type);
  const currencies = activeSettlementCurrencies(values, pickers);
  const pairs = activeCryptoPairs(values);
  const split = settlementSplit(values);
  const otherCodes = pickers[SETTLE_OTHER_PICKER] ?? [];

  function savePairs(next: CryptoPair[]) {
    onChange(S.cryptoPairs, JSON.stringify(next));
  }
  const storedPairs = parseJsonList<CryptoPair>(values[S.cryptoPairs]);

  return (
    <>
      <p className="lead">Settlement</p>

      <fieldset className="field" data-field={MERCHANT_OWN_BANK_KEY}>
        <legend className="field-label">{MERCHANT_OWN_BANK_QUESTION}</legend>
        <div className="flex gap-6">
          {(["Yes", "No"] as const).map((a) => (
            <label key={a} className="checkline">
              <input
                type="radio"
                name={MERCHANT_OWN_BANK_KEY}
                checked={own === a}
                onChange={() => onChange(MERCHANT_OWN_BANK_KEY, a)}
              />
              <span>{a}</span>
            </label>
          ))}
        </div>
        {own === "No" && (
          <div className="notice notice-error" role="alert">
            <p>{MERCHANT_OWN_BANK_BLOCK}</p>
            <p className="hint">{MERCHANT_BANKING_SEPARATE}</p>
            <p className="hint">Your merchant acquiring draft is saved. You stay on this page.</p>
          </div>
        )}
        {own !== "No" && <FieldError id={MERCHANT_OWN_BANK_KEY} errors={fieldErrors} />}
      </fieldset>

      {own === "Yes" && (
        <>
          <p className="hint">{MERCHANT_SETTLEMENT_OWN_ACCOUNT_STATEMENT}</p>

          <fieldset className="field" data-field={S.type}>
            <legend className="field-label">Settlement type</legend>
            {MERCHANT_SETTLEMENT_TYPE.map((t) => (
              <label key={t.value} className="checkline" style={{ marginBottom: "0.5rem" }}>
                <input
                  type="radio"
                  name={S.type}
                  checked={type === t.value}
                  onChange={() => {
                    onChange(S.type, t.value);
                    onChange("settlement-type", t.value);
                  }}
                />
                <span>{t.label}</span>
              </label>
            ))}
            <FieldError id={S.type} errors={fieldErrors} />
          </fieldset>

          {type === "both" && (
            <fieldset className="field" data-field={S.bothMode}>
              <legend className="field-label">Which is needed?</legend>
              {MERCHANT_SETTLEMENT_BOTH_MODES.map((m) => (
                <label key={m.value} className="checkline">
                  <input
                    type="radio"
                    name={S.bothMode}
                    checked={bothMode === m.value}
                    onChange={() => {
                      onChange(S.bothMode, m.value);
                      if (m.value !== "both_required") {
                        onChange(S.splitRequested, "");
                        onChange(S.fiatPercent, "");
                      }
                    }}
                  />
                  <span>{m.label}</span>
                </label>
              ))}
              <FieldError id={S.bothMode} errors={fieldErrors} />
              {bothMode === "both_required" && (
                <div className="mt-2">
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={str(values[S.splitRequested]) === "Yes"}
                      onChange={(e) => {
                        onChange(S.splitRequested, e.target.checked ? "Yes" : "No");
                        if (!e.target.checked) onChange(S.fiatPercent, "");
                      }}
                    />
                    <span>I need a specific fiat / crypto split</span>
                  </label>
                  {str(values[S.splitRequested]) === "Yes" && (
                    <label className="field" data-field={S.fiatPercent}>
                      <span>Fiat settlement (%)</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.01}
                        value={str(values[S.fiatPercent])}
                        onChange={(e) => onChange(S.fiatPercent, e.target.value)}
                      />
                      <small className="hint">
                        {split ? `Crypto settlement: ${split.crypto}% (the remainder).` : "The crypto share is the remainder."}
                      </small>
                      <FieldError id={S.fiatPercent} errors={fieldErrors} />
                    </label>
                  )}
                </div>
              )}
            </fieldset>
          )}

          {fiat && (
            <section className="panel mb-4" data-field="merchant-settle-currencies">
              <h2 className="mt-0">Fiat settlement</h2>
              <p className="hint mb-2">Settlement currencies are separate from the currencies your customers pay in.</p>
              <div className="flex flex-wrap gap-4">
                {MERCHANT_SETTLEMENT_CURRENCIES.map((c) => (
                  <label key={c} className="checkline">
                    <input
                      type="checkbox"
                      checked={bool(values[settlementCurrencyKey(c)]) || bool(values[`settle-curr:${c}`])}
                      onChange={(e) => {
                        onChange(settlementCurrencyKey(c), e.target.checked);
                        onChange(`settle-curr:${c}`, e.target.checked);
                      }}
                    />
                    <span>{c}</span>
                  </label>
                ))}
              </div>
              <IsoCurrencyPicker
                id={SETTLE_OTHER_PICKER}
                label="Other settlement currencies"
                hideProminent
                value={otherCodes}
                onChange={(next) => onPickerChange(SETTLE_OTHER_PICKER, next)}
              />
              <FieldError id="merchant-settle-currencies" errors={fieldErrors} />

              {currencies.map((code) => {
                const rails = receivingRailOptions(code);
                const notSure = bool(values[receiveNotSureKey(code)]);
                return (
                  <div key={code} className="panel nested-panel mt-3" data-field={`merchant-receive-rails:${code}`}>
                    <p className="field-label">What can your {code} account receive?</p>
                    <div className="checks-grid">
                      {rails.map((r) => (
                        <label key={r.id} className="checkline">
                          <input
                            type="checkbox"
                            checked={!notSure && bool(values[receiveRailKey(r.id)])}
                            disabled={notSure}
                            onChange={(e) => onChange(receiveRailKey(r.id), e.target.checked)}
                          />
                          <span>{r.label}</span>
                        </label>
                      ))}
                      <label className="checkline">
                        <input
                          type="checkbox"
                          checked={notSure}
                          onChange={(e) => {
                            onChange(receiveNotSureKey(code), e.target.checked);
                            if (e.target.checked) rails.forEach((r) => onChange(receiveRailKey(r.id), false));
                          }}
                        />
                        <span>Not sure</span>
                      </label>
                    </div>
                    <small className="hint">One rail does not imply another: EUR SEPA does not mean SWIFT.</small>
                    <FieldError id={`merchant-receive-rails:${code}`} errors={fieldErrors} />
                  </div>
                );
              })}
            </section>
          )}

          {crypto && (
            <section className="panel mb-4" data-field="merchant-crypto-pairs">
              <h2 className="mt-0">Crypto settlement</h2>
              <p className="hint mb-2">Choose each asset together with the network it settles on.</p>
              {storedPairs.map((p, i) => (
                <div key={p.id || i} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end mb-2" data-field={`merchant-crypto-pair:${i}`}>
                  <label className="field md:col-span-5 mb-0">
                    <span>Asset</span>
                    <select
                      value={p.asset}
                      onChange={(e) => savePairs(storedPairs.map((x, j) => (j === i ? { ...x, asset: e.target.value } : x)))}
                    >
                      <option value="">Select…</option>
                      {MERCHANT_CRYPTO_ASSETS.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                      <option value="Other">Other (needs clarification)</option>
                    </select>
                  </label>
                  <label className="field md:col-span-5 mb-0">
                    <span>Network</span>
                    <select
                      value={p.network}
                      onChange={(e) => savePairs(storedPairs.map((x, j) => (j === i ? { ...x, network: e.target.value } : x)))}
                    >
                      <option value="">Select…</option>
                      {MERCHANT_CRYPTO_NETWORKS.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                      <option value="Other">Other (needs clarification)</option>
                    </select>
                  </label>
                  <button type="button" className="mini md:col-span-2" onClick={() => savePairs(storedPairs.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                  <div className="md:col-span-12">
                    <FieldError id={`merchant-crypto-pair:${i}`} errors={fieldErrors} />
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="btn"
                onClick={() => savePairs([...storedPairs, { id: newPairId(), asset: "", network: "" }])}
              >
                Add asset and network
              </button>
              {pairs.some((p) => p.asset === "Other" || p.network === "Other") && (
                <p className="hint mt-2">Other assets or networks are not assumed supported and go to clarification.</p>
              )}
              <FieldError id="merchant-crypto-pairs" errors={fieldErrors} />

              <fieldset className="field mt-3" data-field={S.walletReady}>
                <legend className="field-label">Does the applicant have its own wallet or custodial account ready?</legend>
                <div className="flex gap-6">
                  {(["Yes", "No", "Not yet known"] as const).map((a) => (
                    <label key={a} className="checkline">
                      <input
                        type="radio"
                        name={S.walletReady}
                        checked={str(values[S.walletReady]) === a}
                        onChange={() => onChange(S.walletReady, a)}
                      />
                      <span>{a}</span>
                    </label>
                  ))}
                </div>
                <FieldError id={S.walletReady} errors={fieldErrors} />
              </fieldset>
            </section>
          )}
        </>
      )}
    </>
  );
}
