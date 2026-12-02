"use client";

import Link from "next/link";
import { useEffect } from "react";
import { CountryMultiSelect } from "@/components/questionnaire/CountryMultiSelect";
import {
  PB_AMOUNT_BANDS,
  PB_BANK_OWNERSHIP,
  PB_COUNT_BANDS,
  PB_CRYPTO_CONVERSIONS,
  PB_CRYPTO_DESTINATIONS,
  PB_CRYPTO_ORIGINS,
  PB_CRYPTO_REASONS,
  PB_FUND_METHODS,
  PB_FX_REASONS,
  PB_INCOMING_PURPOSES,
  PB_LANGUAGES,
  PB_MIN_PLACEMENT_EUR,
  PB_OCCUPATION,
  PB_OUTGOING_PURPOSES,
  PB_REP_CAPACITIES,
  PB_SERVICES,
  PB_THIRD_PARTY_RELATIONSHIPS,
  PB_WEALTH_SOURCES,
  PB_ACTIVITY_STATES,
  amountBandLabel,
  cxReasonKey,
  fxReasonKey,
  inAmountKey,
  inCountKey,
  inPurposeKey,
  inStateKey,
  outAmountKey,
  outCountKey,
  outPurposeKey,
  outStateKey,
  placementBandById,
  svcKey,
  svcLevelKey,
  wealthKey,
} from "@/lib/questionnaire/private-banking-config";
import {
  emptyFxRow,
  parseFxRows,
  pbFxApplies,
  pbIsMulticurrency,
  pbSelectedCurrencies,
  serializeFxRows,
} from "@/lib/questionnaire/pb-helpers";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { PbCountryBlock } from "./PbCountryBlock";
import { RepresentativeAuthorityPanel } from "./RepresentativeAuthorityPanel";
import {
  ChoiceGroup,
  FieldError,
  LevelToggle,
  NameListInput,
  PbCurrencyBlock,
  YES_NO_UNKNOWN,
} from "./shared";

type Props = {
  step: number;
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
  applicationId?: string | null;
};

function ServiceCards({
  values,
  onChange,
  fieldErrors,
}: Pick<Props, "values" | "onChange" | "fieldErrors">) {
  return (
    <>
      <p className="field-label">What other services would you like from the institution?</p>
      <p className="text-sm text-[var(--muted)] mb-3">
        Your private-banking account is included. Must-have services determine eligibility; Good to have services
        improve the match.
      </p>
      <div className="service-card-grid">
        {PB_SERVICES.map((s) => {
          const on = values[svcKey(s.id)] === true;
          return (
            <div key={s.id} className={`service-card ${on ? "service-card-on" : ""}`}>
              <label className="checkline">
                <input type="checkbox" checked={on} onChange={(e) => onChange(svcKey(s.id), e.target.checked)} />
                <span>{s.label}</span>
              </label>
              {on && (
                <LevelToggle
                  name={`level-${s.id}`}
                  value={String(values[svcLevelKey(s.id)] ?? "preferred")}
                  onChange={(v) => onChange(svcLevelKey(s.id), v)}
                />
              )}
            </div>
          );
        })}
      </div>
      <FieldError id="pb-services" errors={fieldErrors} />
    </>
  );
}

function BandSelect({
  id,
  label,
  value,
  onChange,
  options,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ id: string; label: string }>;
  error?: string;
}) {
  return (
    <label className="field" data-field={id}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Select…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </label>
  );
}

export function PrivateBankingSteps({
  step,
  values,
  pickers,
  onChange,
  onPickerChange,
  fieldErrors,
  applicationId,
}: Props) {
  const who = String(values["pb-who"] ?? "");
  const contactName = String(values["pb-contact-name"] ?? "");
  const contactEmail = String(values["pb-contact-email"] ?? "");

  // PB03 — reuse main-contact details when the applicant is the main contact (representative email stays separate).
  useEffect(() => {
    if (step !== 20 || who !== "self") return;
    if (!String(values["pb-email"] ?? "").trim() && contactEmail) onChange("pb-email", contactEmail);
    if (!String(values["pb-name"] ?? "").trim() && !String(values["pb-surname"] ?? "").trim() && contactName.trim()) {
      const parts = contactName.trim().split(/\s+/);
      if (parts.length > 1) {
        onChange("pb-name", parts[0]);
        onChange("pb-surname", parts.slice(1).join(" "));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, who]);

  // PB02 — main contact and authority.
  if (step === 24) {
    const rep = who === "representative";
    return (
      <>
        <p className="lead">Who is completing this assessment?</p>
        <ChoiceGroup
          name="pb-who"
          value={who}
          options={[
            { id: "self", label: "For myself" },
            { id: "representative", label: "On behalf of a client" },
          ]}
          onChange={(id) => onChange("pb-who", id)}
          error={fieldErrors?.["pb-who"]}
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="field" data-field="pb-contact-name">
            <span>Main contact name</span>
            <input value={contactName} onChange={(e) => onChange("pb-contact-name", e.target.value)} required />
            <FieldError id="pb-contact-name" errors={fieldErrors} />
          </label>
          <label className="field" data-field="pb-contact-email">
            <span>Main contact email</span>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => onChange("pb-contact-email", e.target.value)}
              required
            />
            <FieldError id="pb-contact-email" errors={fieldErrors} />
          </label>
        </div>
        {rep && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="field" data-field="pb-rep-capacity">
                <span>Your capacity</span>
                <select
                  value={String(values["pb-rep-capacity"] ?? "")}
                  onChange={(e) => onChange("pb-rep-capacity", e.target.value)}
                >
                  <option value="">Select…</option>
                  {PB_REP_CAPACITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <FieldError id="pb-rep-capacity" errors={fieldErrors} />
              </label>
              <label className="field" data-field="pb-rep-firm">
                <span>
                  Firm <small>(optional)</small>
                </span>
                <input
                  value={String(values["pb-rep-firm"] ?? "")}
                  onChange={(e) => onChange("pb-rep-firm", e.target.value)}
                />
              </label>
            </div>
            {values["pb-rep-capacity"] === "Other" && (
              <label className="field" data-field="pb-rep-capacity-other">
                <span>Please describe your capacity</span>
                <input
                  value={String(values["pb-rep-capacity-other"] ?? "")}
                  onChange={(e) => onChange("pb-rep-capacity-other", e.target.value)}
                />
                <FieldError id="pb-rep-capacity-other" errors={fieldErrors} />
              </label>
            )}
            <section className="panel">
              <h2 className="mt-0">The client (applicant)</h2>
              <p className="text-sm text-[var(--muted)]">
                The applicant&apos;s identity and email are kept separate from your contact details.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="field" data-field="pb-client-name">
                  <span>Client full name</span>
                  <input
                    value={String(values["pb-client-name"] ?? "")}
                    onChange={(e) => onChange("pb-client-name", e.target.value)}
                  />
                  <FieldError id="pb-client-name" errors={fieldErrors} />
                </label>
                <label className="field" data-field="pb-client-email">
                  <span>Client email</span>
                  <input
                    type="email"
                    value={String(values["pb-client-email"] ?? "")}
                    onChange={(e) => onChange("pb-client-email", e.target.value)}
                  />
                  <FieldError id="pb-client-email" errors={fieldErrors} />
                </label>
              </div>
            </section>
            <RepresentativeAuthorityPanel
              applicationId={applicationId ?? null}
              values={values}
              onChange={onChange}
              fieldErrors={fieldErrors}
            />
          </>
        )}
        <label className="checkline" data-field="pb-privacy-ack">
          <input
            type="checkbox"
            checked={values["pb-privacy-ack"] === true}
            onChange={(e) => onChange("pb-privacy-ack", e.target.checked)}
          />
          <span>
            I acknowledge the{" "}
            <Link href="/legal/privacy" target="_blank" rel="noopener noreferrer">
              Privacy Notice
            </Link>
            .
          </span>
        </label>
        <FieldError id="pb-privacy-ack" errors={fieldErrors} />
      </>
    );
  }

  // PB03 — personal details.
  if (step === 20) {
    return (
      <>
        <p className="lead">Tell us about yourself.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="field" data-field="pb-name">
            <span>Name</span>
            <input
              autoComplete="given-name"
              value={String(values["pb-name"] ?? "")}
              onChange={(e) => onChange("pb-name", e.target.value)}
              required
            />
            <FieldError id="pb-name" errors={fieldErrors} />
          </label>
          <label className="field" data-field="pb-surname">
            <span>Surname</span>
            <input
              autoComplete="family-name"
              value={String(values["pb-surname"] ?? "")}
              onChange={(e) => onChange("pb-surname", e.target.value)}
              required
            />
            <FieldError id="pb-surname" errors={fieldErrors} />
          </label>
        </div>
        <label className="field" data-field="pb-dob">
          <span>Date of birth</span>
          <input
            type="date"
            max={new Date().toISOString().slice(0, 10)}
            value={String(values["pb-dob"] ?? "")}
            onChange={(e) => onChange("pb-dob", e.target.value)}
            required
          />
          <FieldError id="pb-dob" errors={fieldErrors} />
        </label>
        <label className="field" data-field="pb-email">
          <span>Email (applicant record)</span>
          <input
            type="email"
            value={String(values["pb-email"] ?? "")}
            onChange={(e) => onChange("pb-email", e.target.value)}
            required
          />
          <p className="text-sm text-[var(--muted)]">
            {who === "representative"
              ? "This is the applicant's own email. Your representative email is kept separately."
              : "Contact is by email. Changing this does not change your sign-in email."}
          </p>
          <FieldError id="pb-email" errors={fieldErrors} />
        </label>
        <PbCountryBlock
          values={values}
          pickers={pickers}
          onChange={onChange}
          onPickerChange={onPickerChange}
          fieldErrors={fieldErrors}
        />
      </>
    );
  }

  // PB04 — banking needs and existing relationships.
  if (step === 21) {
    const lang = String(values["pb-language"] ?? "");
    const band = placementBandById(String(values["pb-placement-band"] ?? ""));
    const relationships = pickers["pb-current-banks"] ?? [];
    return (
      <>
        <ServiceCards values={values} onChange={onChange} fieldErrors={fieldErrors} />
        {values[svcKey("other")] === true && (
          <label className="field" data-field="pb-needs-text">
            <span>Describe the other additional service</span>
            <textarea
              value={String(values["pb-needs-text"] ?? "")}
              onChange={(e) => onChange("pb-needs-text", e.target.value)}
            />
            <FieldError id="pb-needs-text" errors={fieldErrors} />
          </label>
        )}
        <label className="field">
          <span>
            Any extra needs <small>(optional)</small>
          </span>
          <textarea
            value={String(values["pb-needs-extra"] ?? "")}
            onChange={(e) => onChange("pb-needs-extra", e.target.value)}
          />
        </label>

        <label className="field" data-field="pb-transfer">
          <span>Amount you expect to place — EUR equivalent (minimum €50,000)</span>
          <input
            type="number"
            min={PB_MIN_PLACEMENT_EUR}
            step="0.01"
            value={String(values["pb-transfer"] ?? "")}
            onChange={(e) => onChange("pb-transfer", e.target.value)}
          />
          {band && band.min !== null && (
            <p className="text-sm text-[var(--muted)]">
              Quick Check band: {band.label}. Please confirm the precise amount.
            </p>
          )}
          <FieldError id="pb-transfer" errors={fieldErrors} />
        </label>
        <label className="field" data-field="pb-investment">
          <span>
            Amount you intend to invest — EUR equivalent <small>(optional)</small>
          </span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={String(values["pb-investment"] ?? "")}
            onChange={(e) => onChange("pb-investment", e.target.value)}
          />
          <FieldError id="pb-investment" errors={fieldErrors} />
        </label>

        <p className="field-label mt-6">Which account currencies do you need?</p>
        <PbCurrencyBlock
          values={values}
          pickers={pickers}
          onChange={onChange}
          onPickerChange={onPickerChange}
          fieldErrors={fieldErrors}
        />

        <NameListInput
          id="pb-current-banks"
          label="Current banking relationships (optional)"
          placeholder="Institution name(s)"
          value={relationships}
          onChange={(next) => onPickerChange("pb-current-banks", next)}
          hint="Add as many names as you like. Use the exclusions field on the review page for institutions you want left out of results."
        />

        <label className="field" data-field="pb-language">
          <span>
            Preferred relationship language <small>(optional)</small>
          </span>
          <select value={lang} onChange={(e) => onChange("pb-language", e.target.value)}>
            <option value="">Select…</option>
            {PB_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {lang && lang !== "No preference" && (
          <LevelToggle
            name="pb-language-level"
            value={String(values["pb-language-level"] ?? "preferred")}
            onChange={(v) => onChange("pb-language-level", v)}
          />
        )}
        {lang === "Other" && (
          <label className="field" data-field="pb-language-other">
            <span>Other language</span>
            <input
              value={String(values["pb-language-other"] ?? "")}
              onChange={(e) => onChange("pb-language-other", e.target.value)}
            />
            <FieldError id="pb-language-other" errors={fieldErrors} />
          </label>
        )}
      </>
    );
  }

  // PB05 (background).
  if (step === 22) {
    return (
      <>
        <label className="field" data-field="pb-occupation">
          <span>Current professional status</span>
          <select
            value={String(values["pb-occupation"] ?? "")}
            onChange={(e) => onChange("pb-occupation", e.target.value)}
          >
            <option value="">Select…</option>
            {PB_OCCUPATION.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <FieldError id="pb-occupation" errors={fieldErrors} />
        </label>
        {values["pb-occupation"] === "Other" && (
          <label className="field" data-field="pb-occupation-other">
            <span>Please specify</span>
            <input
              value={String(values["pb-occupation-other"] ?? "")}
              onChange={(e) => onChange("pb-occupation-other", e.target.value)}
            />
            <FieldError id="pb-occupation-other" errors={fieldErrors} />
          </label>
        )}
        <label className="field">
          <span>
            LinkedIn profile URL <small>(optional)</small>
          </span>
          <input
            type="url"
            value={String(values["pb-linkedin"] ?? "")}
            onChange={(e) => onChange("pb-linkedin", e.target.value)}
          />
        </label>
        <label className="field">
          <span>Occupation / business activity</span>
          <textarea
            value={String(values["pb-career"] ?? "")}
            onChange={(e) => onChange("pb-career", e.target.value)}
          />
        </label>
        <p className="field-label mt-4">How was your wealth accumulated?</p>
        <div className="checks-grid" data-field="pb-wealth">
          {PB_WEALTH_SOURCES.map((s) => (
            <label key={s.id} className="checkline service-card">
              <input
                type="checkbox"
                checked={values[wealthKey(s.id)] === true}
                onChange={(e) => onChange(wealthKey(s.id), e.target.checked)}
              />
              <span>{s.label}</span>
            </label>
          ))}
        </div>
        <FieldError id="pb-wealth" errors={fieldErrors} />
        {values[wealthKey("other")] === true && (
          <label className="field" data-field="pb-wealth-other-text">
            <span>Please specify</span>
            <textarea
              value={String(values["pb-wealth-other-text"] ?? "")}
              onChange={(e) => onChange("pb-wealth-other-text", e.target.value)}
            />
            <FieldError id="pb-wealth-other-text" errors={fieldErrors} />
          </label>
        )}
        <label className="field">
          <span>
            Additional background <small>(optional)</small>
          </span>
          <textarea
            value={String(values["pb-background-extra"] ?? "")}
            onChange={(e) => onChange("pb-background-extra", e.target.value)}
          />
        </label>
        <p className="text-sm text-[var(--muted)] mt-4">
          The institution may request supporting documents during its application process.
        </p>
      </>
    );
  }

  // PB05 — initial funding and transfers.
  if (step === 23) {
    const method = String(values["pb-fund-method"] ?? "");
    const own = String(values["pb-own-funds"] ?? "");
    const origin = String(values["pb-crypto-origin"] ?? "");
    const conv = String(values["pb-crypto-conversion"] ?? "");
    const codes = pbSelectedCurrencies(values, pickers);
    const anyIn = codes.some((c) => values[inStateKey(c)] === "expected");
    const anyOut = codes.some((c) => values[outStateKey(c)] === "expected");

    return (
      <>
        <h2 className="text-lg font-semibold mt-0">Initial funding</h2>
        <ChoiceGroup
          name="pb-fund-method"
          legend="How will you fund the account?"
          value={method}
          options={PB_FUND_METHODS}
          onChange={(id) => onChange("pb-fund-method", id)}
          error={fieldErrors?.["pb-fund-method"]}
        />

        {method === "bank_transfer" && (
          <>
            <ChoiceGroup
              name="pb-own-funds"
              legend="Whose account will the transfer come from?"
              value={own}
              options={PB_BANK_OWNERSHIP.map((o) => ({ id: o.value, label: o.label }))}
              onChange={(id) => onChange("pb-own-funds", id)}
              error={fieldErrors?.["pb-own-funds"]}
            />
            {own === "No" && (
              <>
                <label className="field" data-field="pb-third-party-name">
                  <span>
                    Sender&apos;s name <small>(optional)</small>
                  </span>
                  <input
                    value={String(values["pb-third-party-name"] ?? "")}
                    onChange={(e) => onChange("pb-third-party-name", e.target.value)}
                  />
                </label>
                <label className="field" data-field="pb-third-party-relationship">
                  <span>Relationship to you</span>
                  <select
                    value={String(values["pb-third-party-relationship"] ?? "")}
                    onChange={(e) => onChange("pb-third-party-relationship", e.target.value)}
                  >
                    <option value="">Select…</option>
                    {PB_THIRD_PARTY_RELATIONSHIPS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <FieldError id="pb-third-party-relationship" errors={fieldErrors} />
                </label>
                {values["pb-third-party-relationship"] === "Other" && (
                  <label className="field" data-field="pb-third-party-relationship-other">
                    <span>Please describe the relationship</span>
                    <input
                      value={String(values["pb-third-party-relationship-other"] ?? "")}
                      onChange={(e) => onChange("pb-third-party-relationship-other", e.target.value)}
                    />
                    <FieldError id="pb-third-party-relationship-other" errors={fieldErrors} />
                  </label>
                )}
                <label className="field" data-field="pb-third-party-reason">
                  <span>Brief reason for third-party funding</span>
                  <textarea
                    value={String(values["pb-third-party-reason"] ?? "")}
                    onChange={(e) => onChange("pb-third-party-reason", e.target.value)}
                  />
                  <FieldError id="pb-third-party-reason" errors={fieldErrors} />
                </label>
              </>
            )}
          </>
        )}

        {method === "crypto_wallet" && (
          <>
            <ChoiceGroup
              name="pb-crypto-origin"
              legend="Where are the crypto funds held?"
              value={origin}
              options={PB_CRYPTO_ORIGINS}
              onChange={(id) => onChange("pb-crypto-origin", id)}
              error={fieldErrors?.["pb-crypto-origin"]}
            />
            {origin === "exchange" && (
              <label className="field" data-field="pb-crypto-platform">
                <span>Exchange / platform name</span>
                <input
                  value={String(values["pb-crypto-platform"] ?? "")}
                  onChange={(e) => onChange("pb-crypto-platform", e.target.value)}
                />
                <FieldError id="pb-crypto-platform" errors={fieldErrors} />
              </label>
            )}
            <ChoiceGroup
              name="pb-crypto-conversion"
              legend="How will the funds arrive?"
              value={conv}
              options={PB_CRYPTO_CONVERSIONS}
              onChange={(id) => onChange("pb-crypto-conversion", id)}
              error={fieldErrors?.["pb-crypto-conversion"]}
            />
            {conv === "fiat" && (
              <>
                <label className="field" data-field="pb-crypto-fiat-currency">
                  <span>Receiving currency</span>
                  <select
                    value={String(values["pb-crypto-fiat-currency"] ?? "")}
                    onChange={(e) => onChange("pb-crypto-fiat-currency", e.target.value)}
                  >
                    <option value="">Select…</option>
                    {codes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <FieldError id="pb-crypto-fiat-currency" errors={fieldErrors} />
                </label>
                <label className="field">
                  <span>
                    Conversion provider <small>(optional)</small>
                  </span>
                  <input
                    value={String(values["pb-crypto-conversion-provider"] ?? "")}
                    onChange={(e) => onChange("pb-crypto-conversion-provider", e.target.value)}
                  />
                </label>
              </>
            )}
            {conv === "direct" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="field" data-field="pb-crypto-asset">
                  <span>Asset</span>
                  <input
                    value={String(values["pb-crypto-asset"] ?? "")}
                    onChange={(e) => onChange("pb-crypto-asset", e.target.value)}
                  />
                  <FieldError id="pb-crypto-asset" errors={fieldErrors} />
                </label>
                <label className="field" data-field="pb-crypto-network">
                  <span>Network</span>
                  <input
                    value={String(values["pb-crypto-network"] ?? "")}
                    onChange={(e) => onChange("pb-crypto-network", e.target.value)}
                  />
                  <FieldError id="pb-crypto-network" errors={fieldErrors} />
                </label>
              </div>
            )}
          </>
        )}

        <div data-field="pb-origin-country">
          <CountryMultiSelect
            id="pb-origin-country"
            label="Initial origin countries (optional)"
            value={pickers["pb-origin-country"] ?? []}
            onChange={(next) => onPickerChange("pb-origin-country", next)}
          />
        </div>

        <h2 className="text-lg font-semibold">Ongoing account activity</h2>
        <p className="text-sm text-[var(--muted)]">
          For each requested currency, tell us about incoming and outgoing transfers separately. &quot;No activity
          expected&quot; and &quot;Not yet known&quot; are kept as different answers.
        </p>
        {codes.length === 0 && (
          <p className="hint">Choose account currencies on the previous step to describe activity per currency.</p>
        )}
        {codes.map((code) => (
          <section key={code} className="panel">
            <h3>{code}</h3>
            {(["in", "out"] as const).map((dir) => {
              const stateKey = dir === "in" ? inStateKey(code) : outStateKey(code);
              const countKey = dir === "in" ? inCountKey(code) : outCountKey(code);
              const amountKey = dir === "in" ? inAmountKey(code) : outAmountKey(code);
              const state = String(values[stateKey] ?? "");
              return (
                <div key={dir} className="mb-4" data-field={stateKey}>
                  <ChoiceGroup
                    name={stateKey}
                    legend={dir === "in" ? `Incoming ${code}` : `Outgoing ${code}`}
                    value={state}
                    options={PB_ACTIVITY_STATES}
                    onChange={(id) => onChange(stateKey, id)}
                    error={fieldErrors?.[stateKey]}
                  />
                  {state === "expected" && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <BandSelect
                        id={countKey}
                        label="Expected transfers per month"
                        value={String(values[countKey] ?? "")}
                        onChange={(v) => onChange(countKey, v)}
                        options={PB_COUNT_BANDS.map((b) => ({ id: b.id, label: b.label }))}
                        error={fieldErrors?.[countKey]}
                      />
                      <BandSelect
                        id={amountKey}
                        label={`Expected total per month (${code})`}
                        value={String(values[amountKey] ?? "")}
                        onChange={(v) => onChange(amountKey, v)}
                        options={PB_AMOUNT_BANDS.map((b) => ({ id: b.id, label: amountBandLabel(b.id, code) }))}
                        error={fieldErrors?.[amountKey]}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))}

        {anyIn && (
          <section className="panel">
            <h3>Incoming transfers</h3>
            <div data-field="pb-incoming">
              <CountryMultiSelect
                id="pb-incoming"
                label="Main countries funds come from"
                required
                value={pickers["pb-incoming"] ?? []}
                onChange={(next) => onPickerChange("pb-incoming", next)}
              />
              <FieldError id="pb-incoming" errors={fieldErrors} />
            </div>
            <p className="field-label mt-4">Purpose of incoming transfers</p>
            <div className="checks-grid" data-field="pb-in-purposes">
              {PB_INCOMING_PURPOSES.map((p) => (
                <label key={p.id} className="checkline">
                  <input
                    type="checkbox"
                    checked={values[inPurposeKey(p.id)] === true}
                    onChange={(e) => onChange(inPurposeKey(p.id), e.target.checked)}
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <FieldError id="pb-in-purposes" errors={fieldErrors} />
            {values[inPurposeKey("other")] === true && (
              <label className="field" data-field="pb-in-purpose-other">
                <span>Please specify</span>
                <input
                  value={String(values["pb-in-purpose-other"] ?? "")}
                  onChange={(e) => onChange("pb-in-purpose-other", e.target.value)}
                />
                <FieldError id="pb-in-purpose-other" errors={fieldErrors} />
              </label>
            )}
            <label className="field">
              <span>
                Additional explanation <small>(optional)</small>
              </span>
              <textarea
                value={String(values["pb-in-notes"] ?? "")}
                onChange={(e) => onChange("pb-in-notes", e.target.value)}
              />
            </label>
          </section>
        )}

        {anyOut && (
          <section className="panel">
            <h3>Outgoing transfers</h3>
            <div data-field="pb-outgoing">
              <CountryMultiSelect
                id="pb-outgoing"
                label="Main countries funds are sent to"
                required
                value={pickers["pb-outgoing"] ?? []}
                onChange={(next) => onPickerChange("pb-outgoing", next)}
              />
              <FieldError id="pb-outgoing" errors={fieldErrors} />
            </div>
            <p className="field-label mt-4">Purpose of outgoing transfers</p>
            <div className="checks-grid" data-field="pb-out-purposes">
              {PB_OUTGOING_PURPOSES.map((p) => (
                <label key={p.id} className="checkline">
                  <input
                    type="checkbox"
                    checked={values[outPurposeKey(p.id)] === true}
                    onChange={(e) => onChange(outPurposeKey(p.id), e.target.checked)}
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <FieldError id="pb-out-purposes" errors={fieldErrors} />
            {values[outPurposeKey("other")] === true && (
              <label className="field" data-field="pb-out-purpose-other">
                <span>Please specify</span>
                <input
                  value={String(values["pb-out-purpose-other"] ?? "")}
                  onChange={(e) => onChange("pb-out-purpose-other", e.target.value)}
                />
                <FieldError id="pb-out-purpose-other" errors={fieldErrors} />
              </label>
            )}
            <label className="field">
              <span>
                Additional explanation <small>(optional)</small>
              </span>
              <textarea
                value={String(values["pb-out-notes"] ?? "")}
                onChange={(e) => onChange("pb-out-notes", e.target.value)}
              />
            </label>
          </section>
        )}
      </>
    );
  }

  // PB06 — FX and crypto account activity.
  if (step === 25) {
    const codes = pbSelectedCurrencies(values, pickers);
    const fxApplies = pbFxApplies(values, pickers);
    const fx = String(values["pb-fx"] ?? "");
    const rows = parseFxRows(values);
    const cx = String(values["pb-cx"] ?? "");
    const dest = String(values["pb-cx-destination"] ?? "");
    const setRows = (next: ReturnType<typeof parseFxRows>) => onChange("pb-fx-rows", serializeFxRows(next));

    return (
      <>
        {fxApplies && (
          <section className="panel">
            <h2 className="mt-0">Foreign exchange</h2>
            {pbIsMulticurrency(values) && (
              <p className="hint">You requested a Multicurrency account, so we ask about currency exchange.</p>
            )}
            <ChoiceGroup
              name="pb-fx"
              legend="Do you expect to exchange between your selected currencies?"
              value={fx}
              options={YES_NO_UNKNOWN}
              onChange={(id) => onChange("pb-fx", id)}
              error={fieldErrors?.["pb-fx"]}
            />
            {fx === "Yes" && (
              <>
                {rows.map((r, i) => (
                  <div key={i} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-start mt-2">
                    <label className="field" data-field={`pb-fx-source:${i}`}>
                      <span>Source currency</span>
                      <select
                        value={r.source}
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, source: e.target.value } : x)))}
                      >
                        <option value="">Select…</option>
                        {codes.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <FieldError id={`pb-fx-source:${i}`} errors={fieldErrors} />
                    </label>
                    <label className="field" data-field={`pb-fx-target:${i}`}>
                      <span>Target currency</span>
                      <select
                        value={r.target}
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)))}
                      >
                        <option value="">Select…</option>
                        {codes.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <FieldError id={`pb-fx-target:${i}`} errors={fieldErrors} />
                    </label>
                    <label className="field" data-field={`pb-fx-volume:${i}`}>
                      <span>Monthly volume{r.source ? ` (${r.source})` : ""}</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={r.volume}
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, volume: e.target.value } : x)))}
                      />
                      <FieldError id={`pb-fx-volume:${i}`} errors={fieldErrors} />
                    </label>
                    <BandSelect
                      id={`pb-fx-count:${i}`}
                      label="Exchanges per month"
                      value={r.count}
                      onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, count: v } : x)))}
                      options={PB_COUNT_BANDS.map((b) => ({ id: b.id, label: b.label }))}
                      error={fieldErrors?.[`pb-fx-count:${i}`]}
                    />
                    {rows.length > 1 && (
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setRows(rows.filter((_, j) => j !== i))}
                      >
                        Remove pair
                      </button>
                    )}
                  </div>
                ))}
                <button type="button" className="btn btn-secondary mt-2" onClick={() => setRows([...rows, emptyFxRow()])}>
                  Add another currency pair
                </button>
                <p className="field-label mt-4">Reasons for exchanging currencies</p>
                <div className="checks-grid" data-field="pb-fx-reasons">
                  {PB_FX_REASONS.map((r) => (
                    <label key={r.id} className="checkline">
                      <input
                        type="checkbox"
                        checked={values[fxReasonKey(r.id)] === true}
                        onChange={(e) => onChange(fxReasonKey(r.id), e.target.checked)}
                      />
                      <span>{r.label}</span>
                    </label>
                  ))}
                </div>
                <FieldError id="pb-fx-reasons" errors={fieldErrors} />
                {values[fxReasonKey("other")] === true && (
                  <label className="field" data-field="pb-fx-reason-other">
                    <span>Please explain</span>
                    <input
                      value={String(values["pb-fx-reason-other"] ?? "")}
                      onChange={(e) => onChange("pb-fx-reason-other", e.target.value)}
                    />
                    <FieldError id="pb-fx-reason-other" errors={fieldErrors} />
                  </label>
                )}
                <label className="field">
                  <span>
                    Additional explanation <small>(optional)</small>
                  </span>
                  <textarea
                    value={String(values["pb-fx-notes"] ?? "")}
                    onChange={(e) => onChange("pb-fx-notes", e.target.value)}
                  />
                </label>
              </>
            )}
          </section>
        )}

        <section className="panel">
          <h2 className="mt-0">Crypto to your own wallet</h2>
          <p className="text-sm text-[var(--muted)]">
            This is separate from how you fund the account. It stays available even if you only hold one currency.
          </p>
          <ChoiceGroup
            name="pb-cx"
            legend="Do you want to convert funds into crypto and send them to your own wallet?"
            value={cx}
            options={YES_NO_UNKNOWN}
            onChange={(id) => onChange("pb-cx", id)}
            error={fieldErrors?.["pb-cx"]}
          />
          {cx === "Yes" && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="field" data-field="pb-cx-fiat">
                  <span>Fiat currency</span>
                  <select
                    value={String(values["pb-cx-fiat"] ?? "")}
                    onChange={(e) => onChange("pb-cx-fiat", e.target.value)}
                  >
                    <option value="">Select…</option>
                    {codes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <FieldError id="pb-cx-fiat" errors={fieldErrors} />
                </label>
                <label className="field" data-field="pb-cx-asset">
                  <span>Asset</span>
                  <input
                    value={String(values["pb-cx-asset"] ?? "")}
                    onChange={(e) => onChange("pb-cx-asset", e.target.value)}
                  />
                  <FieldError id="pb-cx-asset" errors={fieldErrors} />
                </label>
                <label className="field">
                  <span>
                    Network <small>(if known)</small>
                  </span>
                  <input
                    value={String(values["pb-cx-network"] ?? "")}
                    onChange={(e) => onChange("pb-cx-network", e.target.value)}
                  />
                </label>
                <ChoiceGroup
                  name="pb-cx-destination"
                  legend="Destination"
                  value={dest}
                  options={PB_CRYPTO_DESTINATIONS}
                  onChange={(id) => onChange("pb-cx-destination", id)}
                  error={fieldErrors?.["pb-cx-destination"]}
                />
              </div>
              {dest === "exchange" && (
                <label className="field" data-field="pb-cx-platform">
                  <span>Exchange / platform name</span>
                  <input
                    value={String(values["pb-cx-platform"] ?? "")}
                    onChange={(e) => onChange("pb-cx-platform", e.target.value)}
                  />
                  <FieldError id="pb-cx-platform" errors={fieldErrors} />
                </label>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="field" data-field="pb-cx-amount">
                  <span>Monthly fiat amount{values["pb-cx-fiat"] ? ` (${String(values["pb-cx-fiat"])})` : ""}</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={String(values["pb-cx-amount"] ?? "")}
                    onChange={(e) => onChange("pb-cx-amount", e.target.value)}
                  />
                  <FieldError id="pb-cx-amount" errors={fieldErrors} />
                </label>
                <BandSelect
                  id="pb-cx-count"
                  label="Transfers per month"
                  value={String(values["pb-cx-count"] ?? "")}
                  onChange={(v) => onChange("pb-cx-count", v)}
                  options={PB_COUNT_BANDS.map((b) => ({ id: b.id, label: b.label }))}
                  error={fieldErrors?.["pb-cx-count"]}
                />
              </div>
              <p className="field-label mt-2">Reason</p>
              <div className="checks-grid" data-field="pb-cx-reasons">
                {PB_CRYPTO_REASONS.map((r) => (
                  <label key={r.id} className="checkline">
                    <input
                      type="checkbox"
                      checked={values[cxReasonKey(r.id)] === true}
                      onChange={(e) => onChange(cxReasonKey(r.id), e.target.checked)}
                    />
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
              <FieldError id="pb-cx-reasons" errors={fieldErrors} />
              {values[cxReasonKey("other")] === true && (
                <label className="field" data-field="pb-cx-reason-other">
                  <span>Please explain</span>
                  <input
                    value={String(values["pb-cx-reason-other"] ?? "")}
                    onChange={(e) => onChange("pb-cx-reason-other", e.target.value)}
                  />
                  <FieldError id="pb-cx-reason-other" errors={fieldErrors} />
                </label>
              )}
              <label className="checkline" data-field="pb-cx-own-wallet">
                <input
                  type="checkbox"
                  checked={values["pb-cx-own-wallet"] === true}
                  onChange={(e) => onChange("pb-cx-own-wallet", e.target.checked)}
                />
                <span>I confirm the receiving wallet belongs to me.</span>
              </label>
              <FieldError id="pb-cx-own-wallet" errors={fieldErrors} />
            </>
          )}
        </section>
      </>
    );
  }

  return null;
}
