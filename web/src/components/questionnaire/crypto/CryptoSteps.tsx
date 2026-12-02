"use client";

/**
 * Doc 06 — Digital / Crypto Wallet custom steps (pages 80–88).
 */

import { useState } from "react";
import { CountryMultiSelect } from "@/components/questionnaire/CountryMultiSelect";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { CurrencyGrid } from "@/components/questionnaire/CurrencyGrid";
import { IndustryMultiSelect } from "@/components/questionnaire/merchant/IndustryMultiSelect";
import { FieldError } from "@/components/questionnaire/private-banking/shared";
import {
  CRYPTO_ASSETS,
  CRYPTO_CAPACITIES,
  CRYPTO_CONTACT_KEYS,
  CRYPTO_ENTITY_TYPES,
  CRYPTO_FIAT_OPERATIONS,
  CRYPTO_FUNDING_SOURCES,
  CRYPTO_FUNDS_OWNER,
  CRYPTO_KEY_CONTROL,
  CRYPTO_LEVELS,
  CRYPTO_MAIN_FIAT,
  CRYPTO_OTHER_ASSET_KEYS,
  CRYPTO_OWNERSHIP_KEYS,
  CRYPTO_QC_PICKER,
  CRYPTO_SERVICES,
  CRYPTO_STEP,
  CRYPTO_WALLET_KEYS,
  CRYPTO_WEBSITE_STATUS,
  assetKey,
  assetNetworksKey,
  cwSvcKey,
  fiatCurrenciesKey,
  fundingKey,
} from "@/lib/questionnaire/crypto-config";
import {
  activeFiatOperations,
  cryptoIndustryIds,
  cryptoWebsiteStatus,
  isCryptoValues,
  parseJsonList,
  selectedServices,
  str,
} from "@/lib/questionnaire/crypto-helpers";
// fundingKey imported from config above
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = {
  step: number;
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
  applicationId?: string | null;
  guidedMode?: boolean;
  onFieldErrors?: (fields: Record<string, string>) => void;
};

function ToggleList({
  items,
  isOn,
  onToggle,
}: {
  items: { id: string; label: string }[];
  isOn: (id: string) => boolean;
  onToggle: (id: string, next: boolean) => void;
}) {
  return (
    <div className="service-card-grid">
      {items.map((item) => (
        <label key={item.id} className="service-card">
          <input type="checkbox" checked={isOn(item.id)} onChange={(e) => onToggle(item.id, e.target.checked)} />
          <span className="service-card-title">{item.label}</span>
        </label>
      ))}
    </div>
  );
}

function QuickCheck({ values, pickers, onChange, onPickerChange, fieldErrors, guidedMode }: Omit<Props, "step">) {
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const industries = cryptoIndustryIds(values, pickers);
  const fiat = parseJsonList<string>(values["cw-qc-fiat"]);
  const otherFiat = parseJsonList<string>(values["cw-qc-other-fiat"]);
  const multicurrency = values["cw-qc-multicurrency"] === true;

  async function reviewWebsite() {
    setBusy(true);
    setReviewMsg(null);
    try {
      const res = await fetch("/api/public/website-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: str(values.website) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Lookup failed");
      const r = data.review ?? data;
      if (r.legalName) onChange("legal-name", r.legalName);
      if (r.registrationNumber) onChange("registration", r.registrationNumber);
      if (r.summary) onChange("business-description", r.summary);
      if (r.incorporationJurisdiction) onChange("incorporation", r.incorporationJurisdiction);
      setReviewMsg(r.status === "failed" ? "Lookup failed — complete details manually." : "Website reviewed. Confirm or edit the suggestions.");
    } catch (e) {
      setReviewMsg(e instanceof Error ? e.message : "Lookup failed — continue manually.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <p className="hint">
        {guidedMode
          ? "AI-guided Quick Check uses the same fields and matching as the manual form."
          : "Start with the company website, then wallet services. Preliminary results are anonymous aggregates only."}
      </p>
      <div>
        <p className="field-label">Company website</p>
        <div className="service-card-grid">
          {CRYPTO_WEBSITE_STATUS.map((s) => (
            <label key={s.value} className="service-card">
              <input
                type="radio"
                name="cw-website-status"
                checked={cryptoWebsiteStatus(values) === s.value}
                onChange={() => onChange("website-status", s.value)}
              />
              <span className="service-card-title">{s.label}</span>
            </label>
          ))}
        </div>
        {cryptoWebsiteStatus(values) === "available" && (
          <div className="mt-3 flex flex-wrap gap-2 items-center">
            <input
              className="input"
              placeholder="https://"
              value={str(values.website)}
              onChange={(e) => onChange("website", e.target.value)}
            />
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={reviewWebsite}>
              {busy ? "Reviewing…" : "Review website"}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => onChange("website-status", "not_applicable")}>
              Continue without a website
            </button>
          </div>
        )}
        {reviewMsg && <p className="hint mt-2">{reviewMsg}</p>}
        <FieldError id="err" errors={{ err: fieldErrors?.website ?? "" }} />
      </div>

      <div>
        <p className="field-label">Registered legal name</p>
        <input className="input" value={str(values["legal-name"])} onChange={(e) => onChange("legal-name", e.target.value)} />
        <FieldError id="err" errors={{ err: fieldErrors?.["legal-name"] ?? "" }} />
      </div>
      <div>
        <p className="field-label">Incorporation country</p>
        <CountrySearchSelect
          id="cw-incorporation"
          label=""
          value={str(values.incorporation)}
          onChange={(v) => onChange("incorporation", v)}
        />
      </div>
      <div>
        <p className="field-label">Industries (multi-select)</p>
        <IndustryMultiSelect
          id={CRYPTO_QC_PICKER.industries}
          value={industries}
          onChange={(ids) => onPickerChange(CRYPTO_QC_PICKER.industries, ids)}
        />
        <FieldError id="err" errors={{ err: fieldErrors?.[CRYPTO_QC_PICKER.industries] ?? "" }} />
      </div>
      <div>
        <p className="field-label">Business activity description</p>
        <textarea
          className="input"
          rows={4}
          value={str(values["business-description"])}
          onChange={(e) => onChange("business-description", e.target.value)}
        />
        <FieldError id="err" errors={{ err: fieldErrors?.["business-description"] ?? "" }} />
      </div>
      <div>
        <p className="field-label">Wallet services</p>
        <ToggleList
          items={CRYPTO_SERVICES.map((s) => ({ id: s.id, label: s.label }))}
          isOn={(id) => values[cwSvcKey(id)] === true}
          onToggle={(id, next) => onChange(cwSvcKey(id), next)}
        />
        <FieldError id="err" errors={{ err: fieldErrors?.["cw-services"] ?? "" }} />
      </div>
      {selectedServices(values).some((s) => s === "buy" || s === "convert") && (
        <div>
          <p className="field-label">Fiat currencies (for fiat operations)</p>
          <CurrencyGrid
            selected={fiat}
            multicurrency={multicurrency}
            otherCodes={otherFiat}
            onToggleFiat={(code) => {
              const next = fiat.includes(code) ? fiat.filter((c) => c !== code) : [...fiat, code];
              onChange("cw-qc-fiat", JSON.stringify(next));
            }}
            onToggleMulticurrency={(n) => onChange("cw-qc-multicurrency", n)}
            onChangeOther={(codes) => onChange("cw-qc-other-fiat", JSON.stringify(codes))}
          />
        </div>
      )}
    </div>
  );
}

function ContactStep({ values, onChange, fieldErrors }: Omit<Props, "step" | "pickers" | "onPickerChange">) {
  const K = CRYPTO_CONTACT_KEYS;
  return (
    <div className="space-y-4">
      <p className="hint">An authorised director may continue on declaration. Other capacities need accepted written authority.</p>
      <div>
        <p className="field-label">Main contact name</p>
        <input className="input" value={str(values[K.name])} onChange={(e) => onChange(K.name, e.target.value)} />
        <FieldError id="err" errors={{ err: fieldErrors?.[K.name] ?? "" }} />
      </div>
      <div>
        <p className="field-label">Main contact email</p>
        <input className="input" type="email" value={str(values[K.email])} onChange={(e) => onChange(K.email, e.target.value)} />
        <FieldError id="err" errors={{ err: fieldErrors?.[K.email] ?? "" }} />
      </div>
      <div>
        <p className="field-label">Capacity</p>
        <select className="input" value={str(values[K.capacity])} onChange={(e) => onChange(K.capacity, e.target.value)}>
          <option value="">Select…</option>
          {CRYPTO_CAPACITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <FieldError id="err" errors={{ err: fieldErrors?.[K.capacity] ?? "" }} />
      </div>
      <label className="service-card">
        <input
          type="checkbox"
          checked={values[K.privacyAck] === true}
          onChange={(e) => onChange(K.privacyAck, e.target.checked)}
        />
        <span className="service-card-title">I confirm I have read the Privacy Notice</span>
      </label>
      <FieldError id="err" errors={{ err: fieldErrors?.[K.privacyAck] ?? "" }} />
      <label className="service-card">
        <input
          type="checkbox"
          checked={values[K.declaration] === true}
          onChange={(e) => onChange(K.declaration, e.target.checked)}
        />
        <span className="service-card-title">I am authorised to complete this assessment for the applicant</span>
      </label>
    </div>
  );
}

function EntityStep({ values, onChange, fieldErrors }: Omit<Props, "step" | "pickers" | "onPickerChange">) {
  return (
    <div className="space-y-4">
      <div>
        <p className="field-label">Legal form</p>
        <select className="input" value={str(values["entity-type"])} onChange={(e) => onChange("entity-type", e.target.value)}>
          <option value="">Select…</option>
          {CRYPTO_ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <FieldError id="err" errors={{ err: fieldErrors?.["entity-type"] ?? "" }} />
      </div>
      <div>
        <p className="field-label">Registered legal name</p>
        <input className="input" value={str(values["legal-name"])} onChange={(e) => onChange("legal-name", e.target.value)} />
      </div>
      <div>
        <p className="field-label">Registration / reference</p>
        <input className="input" value={str(values.registration)} onChange={(e) => onChange("registration", e.target.value)} />
      </div>
      <div>
        <p className="field-label">Incorporation date</p>
        <input
          className="input"
          type="date"
          value={str(values["incorporation-date"])}
          onChange={(e) => onChange("incorporation-date", e.target.value)}
        />
        <FieldError id="err" errors={{ err: fieldErrors?.["incorporation-date"] ?? "" }} />
      </div>
    </div>
  );
}

function WalletStep({ values, onChange, fieldErrors }: Omit<Props, "step" | "pickers" | "onPickerChange">) {
  const K = CRYPTO_WALLET_KEYS;
  const services = selectedServices(values);
  const ops = activeFiatOperations(values);

  return (
    <div className="space-y-6">
      <div>
        <p className="field-label">Wallet services</p>
        <ToggleList
          items={CRYPTO_SERVICES.map((s) => ({ id: s.id, label: s.label }))}
          isOn={(id) => values[cwSvcKey(id)] === true}
          onToggle={(id, next) => onChange(cwSvcKey(id), next)}
        />
        <FieldError id="err" errors={{ err: fieldErrors?.["cw-services"] ?? "" }} />
      </div>

      {services.includes("custody") && (
        <div>
          <p className="field-label">Who should control the wallet keys?</p>
          <div className="service-card-grid">
            {CRYPTO_KEY_CONTROL.map((o) => (
              <label key={o.value} className="service-card">
                <input
                  type="radio"
                  name="cw-key"
                  checked={str(values[K.keyControl]) === o.value}
                  onChange={() => onChange(K.keyControl, o.value)}
                />
                <span className="service-card-title">{o.label}</span>
              </label>
            ))}
          </div>
          <FieldError id="err" errors={{ err: fieldErrors?.[K.keyControl] ?? "" }} />
          <label className="service-card mt-3">
            <input
              type="checkbox"
              checked={values[K.segregated] === true}
              onChange={(e) => onChange(K.segregated, e.target.checked)}
            />
            <span className="service-card-title">Segregated custody</span>
          </label>
          {values[K.segregated] === true && (
            <select
              className="input mt-2"
              value={str(values[K.segregatedLevel])}
              onChange={(e) => onChange(K.segregatedLevel, e.target.value)}
            >
              <option value="">Priority…</option>
              {CRYPTO_LEVELS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <div>
        <p className="field-label">Whose funds will the wallet hold or transfer?</p>
        <div className="service-card-grid">
          {CRYPTO_FUNDS_OWNER.map((o) => (
            <label key={o.value} className="service-card">
              <input
                type="radio"
                name="cw-funds"
                checked={str(values[K.fundsOwner]) === o.value}
                onChange={() => onChange(K.fundsOwner, o.value)}
              />
              <span className="service-card-title">{o.label}</span>
            </label>
          ))}
        </div>
        <FieldError id="err" errors={{ err: fieldErrors?.[K.fundsOwner] ?? "" }} />
        {(str(values[K.fundsOwner]) === "client" || str(values[K.fundsOwner]) === "both") && (
          <textarea
            className="input mt-2"
            rows={3}
            placeholder="Explain client funds use"
            value={str(values[K.clientFundsExplanation])}
            onChange={(e) => onChange(K.clientFundsExplanation, e.target.value)}
          />
        )}
      </div>

      {services.includes("receive") && (
        <div>
          <p className="field-label">Receive crypto</p>
          <label className="service-card">
            <input
              type="checkbox"
              checked={values[K.receiveOwnWallet] === true}
              onChange={(e) => onChange(K.receiveOwnWallet, e.target.checked)}
            />
            <span className="service-card-title">From own self-hosted wallets</span>
          </label>
          <label className="service-card">
            <input
              type="checkbox"
              checked={values[K.receiveThirdParty] === true}
              onChange={(e) => onChange(K.receiveThirdParty, e.target.checked)}
            />
            <span className="service-card-title">From third parties</span>
          </label>
        </div>
      )}
      {services.includes("send") && (
        <div>
          <p className="field-label">Send crypto</p>
          <label className="service-card">
            <input
              type="checkbox"
              checked={values[K.sendOwnWallet] === true}
              onChange={(e) => onChange(K.sendOwnWallet, e.target.checked)}
            />
            <span className="service-card-title">To own self-hosted wallets</span>
          </label>
          <label className="service-card">
            <input
              type="checkbox"
              checked={values[K.sendThirdParty] === true}
              onChange={(e) => onChange(K.sendThirdParty, e.target.checked)}
            />
            <span className="service-card-title">To third parties</span>
          </label>
        </div>
      )}
      {(values[K.receiveThirdParty] === true || values[K.sendThirdParty] === true) && (
        <textarea
          className="input"
          rows={2}
          placeholder="Purpose of third-party transfers"
          value={str(values[K.thirdPartyPurpose])}
          onChange={(e) => onChange(K.thirdPartyPurpose, e.target.value)}
        />
      )}

      {ops.length > 0 && (
        <div>
          <p className="field-label">Fiat currencies by operation</p>
          {ops.map((op) => {
            const codes = parseJsonList<string>(values[fiatCurrenciesKey(op)]);
            return (
              <div key={op} className="mb-4">
                <p className="hint">{CRYPTO_FIAT_OPERATIONS.find((o) => o.id === op)?.label ?? op}</p>
                <div className="flex flex-wrap gap-2">
                  {CRYPTO_MAIN_FIAT.map((c) => (
                    <label key={c} className="service-card">
                      <input
                        type="checkbox"
                        checked={codes.includes(c)}
                        onChange={(e) => {
                          const next = e.target.checked ? [...codes, c] : codes.filter((x) => x !== c);
                          onChange(fiatCurrenciesKey(op), JSON.stringify(next));
                        }}
                      />
                      <span className="service-card-title">{c}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AssetsStep({ values, onChange }: Omit<Props, "step" | "pickers" | "onPickerChange">) {
  return (
    <div className="space-y-4">
      <p className="hint">Digital assets and networks are optional. You may continue with none selected.</p>
      {CRYPTO_ASSETS.map((a) => (
        <div key={a.id}>
          <label className="service-card">
            <input
              type="checkbox"
              checked={values[assetKey(a.id)] === true}
              onChange={(e) => onChange(assetKey(a.id), e.target.checked)}
            />
            <span className="service-card-title">{a.label}</span>
          </label>
          {values[assetKey(a.id)] === true && (
            <div className="flex flex-wrap gap-2 mt-2 ml-4">
              {a.networks.map((n) => {
                const list = parseJsonList<string>(values[assetNetworksKey(a.id)]);
                return (
                  <label key={n} className="service-card">
                    <input
                      type="checkbox"
                      checked={list.includes(n)}
                      onChange={(e) => {
                        const next = e.target.checked ? [...list, n] : list.filter((x) => x !== n);
                        onChange(assetNetworksKey(a.id), JSON.stringify(next));
                      }}
                    />
                    <span className="service-card-title">{n}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      ))}
      <label className="service-card">
        <input
          type="checkbox"
          checked={values[CRYPTO_OTHER_ASSET_KEYS.selected] === true}
          onChange={(e) => onChange(CRYPTO_OTHER_ASSET_KEYS.selected, e.target.checked)}
        />
        <span className="service-card-title">Other digital asset</span>
      </label>
      {values[CRYPTO_OTHER_ASSET_KEYS.selected] === true && (
        <div className="grid gap-2">
          <input
            className="input"
            placeholder="Asset name / code"
            value={str(values[CRYPTO_OTHER_ASSET_KEYS.name])}
            onChange={(e) => onChange(CRYPTO_OTHER_ASSET_KEYS.name, e.target.value)}
          />
          <input
            className="input"
            placeholder="Network"
            value={str(values[CRYPTO_OTHER_ASSET_KEYS.network])}
            onChange={(e) => onChange(CRYPTO_OTHER_ASSET_KEYS.network, e.target.value)}
          />
        </div>
      )}
    </div>
  );
}

function FundingStep({ values, onChange, fieldErrors }: Omit<Props, "step" | "pickers" | "onPickerChange">) {
  return (
    <div className="space-y-4">
      <p className="field-label">Funding sources</p>
      <ToggleList
        items={CRYPTO_FUNDING_SOURCES.map((s) => ({ id: s.id, label: s.label }))}
        isOn={(id) => values[fundingKey(id)] === true}
        onToggle={(id, next) => onChange(fundingKey(id), next)}
      />
      <FieldError id="err" errors={{ err: fieldErrors?.["cw-funding"] ?? "" }} />
    </div>
  );
}

function OwnershipStep({ values, onChange, pickers, onPickerChange, fieldErrors }: Omit<Props, "step">) {
  const K = CRYPTO_OWNERSHIP_KEYS;
  return (
    <div className="space-y-4">
      <p className="hint">Structure-specific ownership and control. Provide natural-person UBOs where applicable.</p>
      {/public limited/i.test(str(values["entity-type"])) && (
        <div>
          <p className="field-label">Is the company a listed PLC?</p>
          <div className="service-card-grid">
            {["Yes", "No"].map((v) => (
              <label key={v} className="service-card">
                <input
                  type="radio"
                  name="cw-listed"
                  checked={str(values[K.listed]) === v}
                  onChange={() => onChange(K.listed, v)}
                />
                <span className="service-card-title">{v}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      <div>
        <p className="field-label">Primary UBO full name</p>
        <input className="input" value={str(values["cw-ubo-0-name"])} onChange={(e) => onChange("cw-ubo-0-name", e.target.value)} />
        <FieldError id="err" errors={{ err: fieldErrors?.["cw-ubo-0-name"] ?? "" }} />
      </div>
      <div>
        <p className="field-label">Date of birth</p>
        <input
          className="input"
          type="date"
          value={str(values["cw-ubo-0-dob"])}
          onChange={(e) => onChange("cw-ubo-0-dob", e.target.value)}
        />
      </div>
      <div>
        <p className="field-label">Nationalities</p>
        <CountryMultiSelect
          id="cw-ubo-0-nat"
          label=""
          value={pickers["cw-ubo-0-nat"] ?? []}
          onChange={(list) => onPickerChange("cw-ubo-0-nat", list)}
        />
      </div>
      <div>
        <p className="field-label">Country of residence</p>
        <CountrySearchSelect
          id="cw-ubo-0-res"
          label=""
          value={str(values["cw-ubo-0-residence"])}
          onChange={(v) => onChange("cw-ubo-0-residence", v)}
        />
      </div>
    </div>
  );
}

export function CryptoSteps(props: Props) {
  if (!isCryptoValues(props.values) && props.step !== CRYPTO_STEP.quickCheck) {
    // Still render Quick Check if account-type just set
  }
  switch (props.step) {
    case CRYPTO_STEP.quickCheck:
      return <QuickCheck {...props} />;
    case CRYPTO_STEP.contact:
      return <ContactStep {...props} />;
    case CRYPTO_STEP.entity:
      return <EntityStep {...props} />;
    case CRYPTO_STEP.business:
      return (
        <div className="space-y-4">
          <p className="field-label">Business activity description</p>
          <textarea
            className="input"
            rows={5}
            value={str(props.values["business-description"])}
            onChange={(e) => props.onChange("business-description", e.target.value)}
          />
          <FieldError id="err" errors={{ err: props.fieldErrors?.["business-description"] ?? "" }} />
          <p className="field-label">Industries</p>
          <IndustryMultiSelect
            id={CRYPTO_QC_PICKER.industries}
            value={cryptoIndustryIds(props.values, props.pickers)}
            onChange={(ids) => props.onPickerChange(CRYPTO_QC_PICKER.industries, ids)}
          />
        </div>
      );
    case CRYPTO_STEP.wallet:
      return <WalletStep {...props} />;
    case CRYPTO_STEP.assets:
      return <AssetsStep {...props} />;
    case CRYPTO_STEP.activity:
      return (
        <div className="space-y-4">
          <p className="hint">Expected wallet activity — count and amount bands where known. Unknown is distinct from zero.</p>
          <textarea
            className="input"
            rows={4}
            placeholder="Describe expected monthly wallet activity"
            value={str(props.values["cw-activity-notes"])}
            onChange={(e) => props.onChange("cw-activity-notes", e.target.value)}
          />
        </div>
      );
    case CRYPTO_STEP.funding:
      return <FundingStep {...props} />;
    case CRYPTO_STEP.ownership:
      return <OwnershipStep {...props} />;
    default:
      return null;
  }
}

export function CryptoSummary({
  values,
  pickers,
  onEdit,
}: {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onEdit: (step: number) => void;
}) {
  const services = selectedServices(values)
    .map((id) => CRYPTO_SERVICES.find((s) => s.id === id)?.label ?? id)
    .join(", ");
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-start">
        <div>
          <p className="field-label">Legal name</p>
          <p>{str(values["legal-name"]) || "—"}</p>
        </div>
        <button type="button" className="link-btn" onClick={() => onEdit(CRYPTO_STEP.entity)}>
          Edit
        </button>
      </div>
      <div className="flex justify-between items-start">
        <div>
          <p className="field-label">Industries</p>
          <p>{cryptoIndustryIds(values, pickers).join(", ") || "—"}</p>
        </div>
        <button type="button" className="link-btn" onClick={() => onEdit(CRYPTO_STEP.business)}>
          Edit
        </button>
      </div>
      <div className="flex justify-between items-start">
        <div>
          <p className="field-label">Wallet services</p>
          <p>{services || "—"}</p>
        </div>
        <button type="button" className="link-btn" onClick={() => onEdit(CRYPTO_STEP.wallet)}>
          Edit
        </button>
      </div>
      <div>
        <p className="field-label">Institution exclusions (optional)</p>
        <p className="hint">Add any financial institutions you do not want included in your matching results.</p>
        <input
          className="input"
          placeholder="Institution name or website"
          value={str(values["cw-exclusions"])}
          readOnly
        />
      </div>
    </div>
  );
}
