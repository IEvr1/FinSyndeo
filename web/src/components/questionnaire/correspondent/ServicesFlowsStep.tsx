"use client";

import { useState } from "react";
import { FieldError } from "@/components/questionnaire/legal-entity-bank/fields";
import {
  CO_ACCOUNT_STRUCTURES,
  CO_SCOPE_OPERATING_CLIENT,
  CO_SERVICES,
  CO_TOOLS,
  CO_TOOLS_NEED_KEY,
  activeStructures,
  clientFundsActive,
  coSelectedCurrencies,
  coStructKey,
  coSvcKey,
  coToolKey,
  setAccountScope,
} from "@/lib/questionnaire/correspondent-config";
import { highRiskUnderlying } from "@/lib/questionnaire/correspondent-typed";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { AccountScopeChoice, CurrencyBlock, FlowSchedule } from "./shared";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
};

/**
 * CR03 / CR04 / CR10 — Services & flows: account scope, client-funds-only structures, requested services (clearing
 * retired), operational tools (optional Yes/No) and currencies with per-currency, per-account monthly schedules.
 */
export function ServicesFlowsStep({ values, pickers, onChange, onPickerChange, fieldErrors }: Props) {
  const [askSafeguard, setAskSafeguard] = useState(false);
  const clientFunds = clientFundsActive(values);
  const structures = activeStructures(values);
  const concrete = coSelectedCurrencies(values, pickers);
  const toolsNeed = String(values[CO_TOOLS_NEED_KEY] ?? "");
  const highRisk = highRiskUnderlying(values);
  const viban = structures.includes("virtual_ibans");
  const baas = values[coSvcKey("baas")] === true;

  return (
    <>
      <p className="field-label">Account scope</p>
      <p className="text-sm text-[var(--muted)] mb-3">
        An operating account for the institution’s own funds is the baseline. A dedicated client-funds account is only offered alongside
        it. Deselecting client funds deactivates its structures and schedules and keeps your operating answers.
      </p>
      <AccountScopeChoice values={values} onChange={onChange} errors={fieldErrors} />

      {clientFunds && (
        <>
          <p className="field-label mt-4">Client-funds account structures (optional)</p>
          <div className="checks spaced-checks" data-field="co-structures">
            {CO_ACCOUNT_STRUCTURES.map((s) => (
              <label key={s.id} className="checkline">
                <input
                  type="checkbox"
                  checked={structures.includes(s.id)}
                  onChange={(e) => {
                    onChange(coStructKey(s.id), e.target.checked);
                    // The legacy id is switched together so an older draft never contradicts the visible value.
                    if (s.legacy !== s.id) onChange(coStructKey(s.legacy), e.target.checked);
                  }}
                />
                <span>{s.label}</span>
              </label>
            ))}
          </div>
          <p className="text-sm text-[var(--muted)]">
            Virtual IBANs for clients are distinct from a dedicated company IBAN, an omnibus structure and safeguarding.
          </p>
        </>
      )}

      <p className="field-label mt-6">Additional services</p>
      <div className="service-card-grid">
        {CO_SERVICES.map((s) => {
          const on = values[coSvcKey(s.id)] === true;
          return (
            <div key={s.id} className={`service-card ${on ? "service-card-on" : ""}`}>
              <label className="checkline">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    if (s.id === "client_funds_safeguarding" && checked && !clientFunds) {
                      // Never silently tick the client-funds account: ask for an explicit confirmation first.
                      setAskSafeguard(true);
                      return;
                    }
                    onChange(coSvcKey(s.id), checked);
                  }}
                />
                <span>{s.label}</span>
              </label>
              {"hint" in s && s.hint ? <p className="text-sm text-[var(--muted)] mt-1">{s.hint}</p> : null}
            </div>
          );
        })}
      </div>
      {askSafeguard && (
        <div className="notice" role="alertdialog" aria-label="Confirm client-funds account">
          <p>
            Safeguarding of client funds needs a dedicated client-funds account. Do you want to add the client-funds account to this
            assessment?
          </p>
          <div className="flex flex-wrap gap-3 mt-2">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setAccountScope(onChange, CO_SCOPE_OPERATING_CLIENT);
                onChange(coSvcKey("client_funds_safeguarding"), true);
                setAskSafeguard(false);
              }}
            >
              Yes, add the client-funds account
            </button>
            <button type="button" className="btn" onClick={() => setAskSafeguard(false)}>
              No, keep operating only
            </button>
          </div>
        </div>
      )}
      <FieldError id="co-svc" errors={fieldErrors} />
      {values[coSvcKey("other")] === true && (
        <label className="field" data-field="co-svc-other-text">
          <span>Describe the other service</span>
          <textarea rows={2} value={String(values["co-svc-other-text"] ?? "")} onChange={(e) => onChange("co-svc-other-text", e.target.value)} />
          <FieldError id="co-svc-other-text" errors={fieldErrors} />
        </label>
      )}
      {highRisk.length > 0 && (viban || baas) && (
        <label className="field" data-field="co-highrisk-notes">
          <span>Specific requirements for Forex or Gambling/Gaming clients (optional)</span>
          <textarea rows={2} value={String(values["co-highrisk-notes"] ?? "")} onChange={(e) => onChange("co-highrisk-notes", e.target.value)} />
          <p className="hint">
            Virtual IBANs and BaaS for these clients depend on the provider’s industry policy and on EU / non-EU licence conditions. Nothing
            here presumes unrestricted BaaS or IBAN issuance.
          </p>
        </label>
      )}

      <p className="field-label mt-6">Operational tools and infrastructure</p>
      <fieldset className="field" data-field={CO_TOOLS_NEED_KEY}>
        <legend className="field-label">Do you need any tools or infrastructure for your institution’s operations?</legend>
        <div className="flex gap-4">
          {["Yes", "No"].map((o) => (
            <label key={o} className="checkline">
              <input type="radio" name={CO_TOOLS_NEED_KEY} checked={toolsNeed === o} onChange={() => onChange(CO_TOOLS_NEED_KEY, o)} />
              <span>{o}</span>
            </label>
          ))}
        </div>
        {toolsNeed === "Yes" && (
          <div className="checks spaced-checks mt-2" data-field="co-tools">
            {CO_TOOLS.map((t) => (
              <label key={t.id} className="checkline">
                <input type="checkbox" checked={values[coToolKey(t.id)] === true} onChange={(e) => onChange(coToolKey(t.id), e.target.checked)} />
                <span>{t.label}</span>
              </label>
            ))}
            <FieldError id="co-tools" errors={fieldErrors} />
          </div>
        )}
      </fieldset>

      <p className="field-label mt-6">Currencies</p>
      <CurrencyBlock
        values={values}
        pickers={pickers}
        onChange={onChange}
        onPickerChange={onPickerChange}
        errors={fieldErrors}
        defaultLevel="preferred"
      />

      {concrete.map((code) => (
        <div key={code}>
          <FlowSchedule
            scope="operating"
            currency={code}
            values={values}
            pickers={pickers}
            onChange={onChange}
            onPickerChange={onPickerChange}
            errors={fieldErrors}
          />
          {clientFunds && (
            <FlowSchedule
              scope="client"
              currency={code}
              values={values}
              pickers={pickers}
              onChange={onChange}
              onPickerChange={onPickerChange}
              errors={fieldErrors}
            />
          )}
        </div>
      ))}
    </>
  );
}
