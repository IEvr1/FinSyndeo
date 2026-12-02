"use client";

import { CurrencyGrid } from "@/components/questionnaire/CurrencyGrid";
import {
  LE_ACCOUNT_CHOICES,
  LE_CF_STRUCTURES,
  LE_CURRENCIES,
  LE_MULTICURRENCY_KEY,
  LE_OTHER_CURRENCIES_KEY,
  LE_PRIORITY_EXPLANATION,
  LE_UNDERLYING_FACILITIES,
  cbPurposes,
  clientFundsEligible,
  leAcctKey,
  leCfStructureKey,
  leCurrKey,
  leCurrLevelKey,
  leRailKey,
  lePurposeKey,
  levelLabel,
  multicurrencyRequested,
  otherCurrencies,
  purposeQuestionApplies,
  railsForCurrency,
  selectedCurrencies,
  selectedIndustries,
  underlyingClientFacilitiesApply,
} from "@/lib/questionnaire/legal-entity-bank-config";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { FieldError, Hint, LevelToggle, RadioList, TextField, type Errors } from "./fields";

type Base = {
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Errors;
};

/** CB00 / CB03: operating account for own funds, or operating plus a dedicated client-funds account. */
export function AccountChoice({ values, onChange, fieldErrors }: Base) {
  if (!selectedIndustries(values).length) return null;
  if (!clientFundsEligible(values)) {
    return (
      <p className="hint" data-field="le-account-choice">
        A company operating account will be assessed.
      </p>
    );
  }
  const current =
    String(values["le-account-choice"] ?? "") ||
    (values[leAcctKey("client_funds")] === true ? "operating_client_funds" : values[leAcctKey("client_funds")] === false ? "operating" : "");
  return (
    <RadioList
      id="le-account-choice"
      legend="Which account do you need?"
      name="le-account-choice"
      value={current}
      options={LE_ACCOUNT_CHOICES}
      onChange={(v) => {
        onChange("le-account-choice", v);
        onChange(leAcctKey("operating"), true);
        onChange(leAcctKey("client_funds"), v === "operating_client_funds");
        if (v !== "operating_client_funds") {
          // Deselecting client funds removes only that account's schedules and dependent facilities.
          onChange("le-viban", "");
          onChange("le-baas", "");
        }
      }}
      errors={fieldErrors}
    />
  );
}

/** CB00 / CB03: general purpose — omitted on the six client-funds industries. */
export function PurposeBlock({ values, onChange, fieldErrors }: Base) {
  if (!selectedIndustries(values).length || !purposeQuestionApplies(values)) return null;
  const purposes = cbPurposes(values);
  return (
    <>
      <p className="field-label mt-4">What will the account be used for?</p>
      <div className="checks-grid" data-field="le-purposes">
        {purposes.map((p) => (
          <label key={p.id} className="checkline service-card">
            <input
              type="checkbox"
              checked={values[lePurposeKey(p.id)] === true}
              onChange={(e) => onChange(lePurposeKey(p.id), e.target.checked)}
            />
            <span>{p.label}</span>
          </label>
        ))}
      </div>
      <FieldError id="le-purposes" errors={fieldErrors} />
      {values[lePurposeKey("facility")] === true && (
        <TextField
          id="le-facility-text"
          label="Which banking facility do you need?"
          value={values["le-facility-text"]}
          onChange={(v) => onChange("le-facility-text", v)}
          errors={fieldErrors}
        />
      )}
    </>
  );
}

/** G01 currency layout: EUR/GBP, USD/Multicurrency, then searchable Other (including CHF). */
export function CbCurrencyBlock({
  values,
  onChange,
  fieldErrors,
  showLevels = true,
  showRails = true,
  defaultLevel = "preferred",
  both = false,
}: Base & { showLevels?: boolean; showRails?: boolean; defaultLevel?: "required" | "preferred"; both?: boolean }) {
  const selected = selectedCurrencies(values);
  const main = (LE_CURRENCIES as readonly string[]).filter((c) => values[leCurrKey(c)] === true);

  function ensureLevel(code: string) {
    if (!values[leCurrLevelKey(code)]) onChange(leCurrLevelKey(code), defaultLevel);
  }

  return (
    <div data-field="le-currencies">
      <CurrencyGrid
        selected={main}
        multicurrency={multicurrencyRequested(values)}
        otherCodes={otherCurrencies(values)}
        onToggleFiat={(code) => {
          const next = values[leCurrKey(code)] !== true;
          onChange(leCurrKey(code), next);
          if (next) ensureLevel(code);
        }}
        onToggleMulticurrency={(next) => onChange(LE_MULTICURRENCY_KEY, next)}
        onChangeOther={(codes) => {
          onChange(LE_OTHER_CURRENCIES_KEY, codes);
          codes.forEach(ensureLevel);
        }}
        error={fieldErrors?.["le-currencies"]}
      />
      {multicurrencyRequested(values) && (
        <Hint>
          Multicurrency holds your selected balances ({selected.join(", ") || "choose currencies above"}) in one account. It does
          not select every currency and does not imply every payment method.
        </Hint>
      )}
      {showLevels &&
        selected.map((code) => {
          const level = String(values[leCurrLevelKey(code)] ?? defaultLevel);
          const rails = railsForCurrency(code);
          return (
            <div key={code} className="check-block">
              <p className="field-label">{code}</p>
              <LevelToggle name={`le-curr-${code}`} value={level} onChange={(v) => onChange(leCurrLevelKey(code), v)} />
              {showRails && rails.length > 0 && (
                <>
                  <p className="text-sm text-[var(--muted)] mt-2">
                    Payment methods for {code}
                    {both ? " — applies to the operating and client-funds accounts" : " — applies to the requested account"}.
                    Methods inherit the currency priority: {levelLabel(level)}.
                  </p>
                  <div className="checks-grid">
                    {rails.map((r) => (
                      <label key={r.id} className="checkline">
                        <input
                          type="checkbox"
                          checked={values[leRailKey(r.id)] === true}
                          onChange={(e) => onChange(leRailKey(r.id), e.target.checked)}
                        />
                        <span>{r.label}</span>
                      </label>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
      {showLevels && <Hint>{LE_PRIORITY_EXPLANATION}</Hint>}
    </div>
  );
}

/** CB03.7 — underlying-client virtual IBANs and BaaS: independent, only with an operating + client-funds request. */
export function UnderlyingFacilities({ values, onChange, fieldErrors }: Base) {
  if (!underlyingClientFacilitiesApply(values)) return null;
  return (
    <section className="panel" data-field="le-underlying">
      <h3 className="mt-0">Facilities for your underlying clients</h3>
      <Hint>
        These concern your own clients, not a dedicated IBAN for your company. They are matched independently of each other.
      </Hint>
      {LE_UNDERLYING_FACILITIES.map((f) => {
        const answer = String(values[f.key] ?? "");
        return (
          <div key={f.id} className="mb-3">
            <RadioList
              id={f.key}
              legend={f.label}
              name={f.key}
              value={answer}
              options={[
                { value: "Yes", label: "Yes" },
                { value: "No", label: "No" },
              ]}
              onChange={(v) => {
                onChange(f.key, v);
                if (v !== "Yes") {
                  onChange(`${f.key}-level`, "");
                  onChange(`${f.key}-notes`, "");
                }
              }}
              errors={fieldErrors}
            />
            {answer === "Yes" && (
              <>
                <div data-field={`${f.key}-level`}>
                  <LevelToggle
                    name={`${f.key}-level`}
                    value={String(values[`${f.key}-level`] ?? "")}
                    onChange={(v) => onChange(`${f.key}-level`, v)}
                  />
                  <FieldError id={`${f.key}-level`} errors={fieldErrors} />
                </div>
                <TextField
                  id={`${f.key}-notes`}
                  label="Specific requirements (optional)"
                  value={values[`${f.key}-notes`]}
                  onChange={(v) => onChange(`${f.key}-notes`, v)}
                  errors={fieldErrors}
                  multiline
                />
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** CB03.3 — client-funds structure preferences (distinct from any claim of regulatory safeguarding). */
export function ClientFundsStructure({ values, onChange }: Base) {
  return (
    <div className="mb-3">
      <p className="field-label">Preferred client-funds structure (optional)</p>
      <Hint>A structure preference is not a claim of regulatory safeguarding.</Hint>
      <div className="checks-grid">
        {LE_CF_STRUCTURES.map((s) => (
          <label key={s.id} className="checkline">
            <input
              type="checkbox"
              checked={values[leCfStructureKey(s.id)] === true}
              onChange={(e) => onChange(leCfStructureKey(s.id), e.target.checked)}
            />
            <span>{s.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
