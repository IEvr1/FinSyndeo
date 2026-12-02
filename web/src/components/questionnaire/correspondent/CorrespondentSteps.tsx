"use client";

import { useEffect } from "react";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { FieldError, IndustryPicker, SelectField, TextField } from "@/components/questionnaire/legal-entity-bank/fields";
import {
  CO_AMLRO_CHOICES,
  CO_CLIENT_TYPES,
  CO_CRYPTO_SERVICES,
  CO_INSTITUTION_CATEGORIES,
  CO_MLRO_SHORTCUT_FOR_KEY,
  CO_MLRO_SHORTCUT_KEY,
  CO_OPERATOR_EXPLAINER,
  CO_OPERATOR_KEY,
  CO_OPERATOR_OPTIONS,
  CO_QC_KEYS,
  CO_REGISTRY_NOTE,
  CO_RELATIONSHIP_STATUS,
  CO_REGULATORY_STATUS,
  CO_STEP,
  coClientTypeKey,
  coCryptoServiceKey,
  directAccessState,
  institutionCategoryLabel,
  newId,
  parseJsonList,
  websiteUnavailableKey,
  type CoExistingProvider,
} from "@/lib/questionnaire/correspondent-config";
import { activeCorrespondentBranch } from "@/lib/questionnaire/validate-correspondent";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { OwnershipStep } from "./OwnershipStep";
import { ServicesFlowsStep } from "./ServicesFlowsStep";
import { RegionMultiSelect } from "./shared";

type Props = {
  step: number;
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
};

type Base = Pick<Props, "values" | "onChange" | "fieldErrors">;

function auditYears(): number[] {
  const y = new Date().getFullYear();
  return [y, y - 1, y - 2, y - 3, y - 4, y - 5];
}

function Area({
  id,
  label,
  value,
  onChange,
  errors,
  rows = 2,
  hint,
}: {
  id: string;
  label: string;
  value: unknown;
  onChange: (v: string) => void;
  errors?: Record<string, string>;
  rows?: number;
  hint?: string;
}) {
  return (
    <label className="field" data-field={id}>
      <span>{label}</span>
      <textarea rows={rows} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      {hint && <p className="hint">{hint}</p>}
      <FieldError id={id} errors={errors} />
    </label>
  );
}

function YesNoSelect({
  id,
  label,
  value,
  onChange,
  errors,
  options = ["Yes", "No"],
}: {
  id: string;
  label: string;
  value: unknown;
  onChange: (v: string) => void;
  errors?: Record<string, string>;
  options?: string[];
}) {
  return <SelectField id={id} label={label} value={value} options={options} onChange={onChange} errors={errors} />;
}

/* ─── CR01 Institution details (page 72) ─────────────────────────────────── */

function DetailsStep({ values, onChange, fieldErrors }: Base) {
  const unavailable = values[websiteUnavailableKey()] === true;
  return (
    <>
      <p className="hint mb-3">
        Carried forward from Quick Check. Correct anything that is wrong. {CO_REGISTRY_NOTE}
      </p>
      <SelectField
        id="co-institution-category"
        label="Institution category"
        value={values["co-institution-category"]}
        options={CO_INSTITUTION_CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
        onChange={(v) => onChange("co-institution-category", v)}
        errors={fieldErrors}
      />
      <p className="hint">
        Select the category that matches your actual authorisation. Cyprus investment firms use Investment firm / forex broker with their
        actual jurisdiction. The category alone does not establish any permission.
      </p>
      <TextField
        id="company-name"
        label="Registered legal name"
        value={values["company-name"]}
        onChange={(v) => onChange("company-name", v)}
        errors={fieldErrors}
      />
      <div data-field="incorporation">
        <CountrySearchSelect
          id="incorporation"
          label="Country of incorporation"
          required
          value={String(values.incorporation ?? "")}
          onChange={(v) => onChange("incorporation", v)}
        />
        <FieldError id="incorporation" errors={fieldErrors} />
      </div>
      {values["registration-notissued"] !== true && (
        <TextField
          id="registration"
          label="Registration number or reference"
          value={values.registration}
          onChange={(v) => onChange("registration", v)}
          errors={fieldErrors}
        />
      )}
      <label className="checkline">
        <input
          type="checkbox"
          checked={values["registration-notissued"] === true}
          onChange={(e) => {
            onChange("registration-notissued", e.target.checked);
            if (e.target.checked) onChange("registration", "");
          }}
        />
        <span>No official identifier is issued for this entity</span>
      </label>
      {values["registration-notissued"] === true && (
        <TextField
          id="registration-exception-reason"
          label="Explain the identifier exception"
          value={values["registration-exception-reason"]}
          onChange={(v) => onChange("registration-exception-reason", v)}
          errors={fieldErrors}
          multiline
        />
      )}
      <TextField
        id="fi-website"
        label="Institution website"
        type="url"
        placeholder="https://"
        value={values["fi-website"]}
        onChange={(v) => onChange("fi-website", v)}
        errors={fieldErrors}
      />
      <label className="checkline">
        <input
          type="checkbox"
          checked={unavailable}
          onChange={(e) => {
            onChange(websiteUnavailableKey(), e.target.checked);
            if (e.target.checked) onChange("fi-website", "");
          }}
        />
        <span>Website unavailable or under development</span>
      </label>
      {unavailable && (
        <Area
          id="co-website-reason"
          label="Explain why the website is unavailable or under development"
          value={values["co-website-reason"]}
          onChange={(v) => onChange("co-website-reason", v)}
          errors={fieldErrors}
        />
      )}
      <FieldError id="entity-type" errors={fieldErrors} />
    </>
  );
}

/* ─── CR01 Institution profile (page 30) ─────────────────────────────────── */

function ProfileStep({ values, onChange, fieldErrors }: Base) {
  const b = activeCorrespondentBranch(values);
  const catLabel = institutionCategoryLabel(b.category);
  const incorporation = String(values.incorporation ?? "");
  const authSame = values[CO_QC_KEYS.authSame] !== false;
  const status = String(values["fi-status"] ?? "");

  return (
    <>
      <p className="text-sm text-[var(--muted)] mb-4">
        Institution category: <strong>{catLabel || "Not selected"}</strong>
        {incorporation ? ` · Incorporated in ${incorporation}` : ""}. Regulatory questions follow this category. Identity and the actual
        permission holder are separate: an application, registration or website is never treated as proof of permission.
      </p>

      <SelectField id="fi-status" label="Regulatory status" value={status} options={CO_REGULATORY_STATUS} onChange={(v) => onChange("fi-status", v)} errors={fieldErrors} />
      <label className="checkline" data-field={CO_QC_KEYS.authSame}>
        <input
          type="checkbox"
          checked={authSame}
          onChange={(e) => {
            onChange(CO_QC_KEYS.authSame, e.target.checked);
            if (e.target.checked) onChange(CO_QC_KEYS.authCountry, "");
          }}
        />
        <span>Authorisation jurisdiction is the same as incorporation</span>
      </label>
      {!authSame && (
        <div data-field={CO_QC_KEYS.authCountry}>
          <CountrySearchSelect
            id={CO_QC_KEYS.authCountry}
            label="Licence / authorisation jurisdiction"
            required
            value={String(values[CO_QC_KEYS.authCountry] ?? "")}
            onChange={(v) => onChange(CO_QC_KEYS.authCountry, v)}
          />
          <FieldError id={CO_QC_KEYS.authCountry} errors={fieldErrors} />
        </div>
      )}
      <Area id="fi-regulatory" label="Regulator or issuing authority" value={values["fi-regulatory"]} onChange={(v) => onChange("fi-regulatory", v)} errors={fieldErrors} />
      <TextField
        id="fi-reference"
        label="Licence, registration or notification reference"
        value={values["fi-reference"]}
        onChange={(v) => onChange("fi-reference", v)}
        errors={fieldErrors}
        hint={status === "Pending authorisation" ? "A pending application may have no reference yet." : undefined}
      />
      <TextField
        id="fi-register-link"
        label="Public register URL (optional)"
        type="url"
        placeholder="https://"
        value={values["fi-register-link"]}
        onChange={(v) => onChange("fi-register-link", v)}
        errors={fieldErrors}
      />
      <Area id="fi-permitted" label="Permitted activities (optional)" value={values["fi-permitted"]} onChange={(v) => onChange("fi-permitted", v)} errors={fieldErrors} />
      <Area id="fi-activities" label="Operating model (optional)" value={values["fi-activities"]} onChange={(v) => onChange("fi-activities", v)} errors={fieldErrors} rows={3} />

      {b.isMsbCanada && (
        <div className="panel nested-panel mt-4">
          <h3 className="mt-0">Canadian MSB</h3>
          <p className="text-sm text-[var(--muted)]">
            Shown only for Money services businesses incorporated in Canada. Staffed office, director in Canada and Bank of Canada PSP
            registration are three separate declarations.
          </p>
          <SelectField
            id="msb-office"
            label="Do you have a staffed operating office in Canada?"
            value={values["msb-office"]}
            options={["Yes — dedicated office", "Yes — staffed shared office", "Registered / mailing address only", "No"]}
            onChange={(v) => onChange("msb-office", v)}
            errors={fieldErrors}
          />
          <SelectField
            id="msb-director"
            label="Is at least one director based in Canada?"
            value={values["msb-director"]}
            options={["Yes", "No", "Not applicable — no directors"]}
            onChange={(v) => onChange("msb-director", v)}
            errors={fieldErrors}
          />
          <SelectField
            id="msb-boc"
            label="Bank of Canada PSP registration status"
            value={values["msb-boc"]}
            options={["Registered", "Application submitted / listed as applicant", "Not applied", "Not in scope — subject to review"]}
            onChange={(v) => onChange("msb-boc", v)}
            errors={fieldErrors}
          />
          <TextField
            id="msb-boc-reference"
            label="Bank of Canada reference or register link (optional)"
            value={values["msb-boc-reference"]}
            onChange={(v) => onChange("msb-boc-reference", v)}
            errors={fieldErrors}
          />
        </div>
      )}

      {b.isCrypto && (
        <div className="panel nested-panel mt-4">
          <h3 className="mt-0">{b.isVasp ? "Virtual asset service provider" : "Crypto-asset service provider"}</h3>
          <p className="text-sm text-[var(--muted)]">
            Details follow your stated crypto activities and territorial scope. MiCA questions appear only when you state EU crypto
            activity.
          </p>
          <fieldset className="field" data-field="casp-services">
            <legend className="field-label">Crypto services you provide</legend>
            <div className="checks spaced-checks">
              {CO_CRYPTO_SERVICES.map((c) => (
                <label key={c.id} className="checkline">
                  <input
                    type="checkbox"
                    checked={values[coCryptoServiceKey(c.id)] === true}
                    onChange={(e) => onChange(coCryptoServiceKey(c.id), e.target.checked)}
                  />
                  <span>{c.label}</span>
                </label>
              ))}
            </div>
            <FieldError id="casp-services" errors={fieldErrors} />
          </fieldset>
          <Area id="casp-assets" label="Crypto-assets and networks supported" value={values["casp-assets"]} onChange={(v) => onChange("casp-assets", v)} errors={fieldErrors} />
          <YesNoSelect id="casp-eu" label="Do you provide crypto-asset services to clients in the EU?" value={values["casp-eu"]} onChange={(v) => onChange("casp-eu", v)} errors={fieldErrors} />
          {b.micaApplies && (
            <>
              <SelectField
                id="casp-mica"
                label="MiCA status"
                value={values["casp-mica"]}
                options={[
                  "Authorised under MiCA",
                  "Eligible financial entity — Article 60 notification",
                  "Application pending",
                  "No MiCA authorisation",
                ]}
                onChange={(v) => onChange("casp-mica", v)}
                errors={fieldErrors}
              />
              <TextField id="casp-authority" label="MiCA competent authority (if applicable)" value={values["casp-authority"]} onChange={(v) => onChange("casp-authority", v)} errors={fieldErrors} />
              <TextField id="casp-reference" label="Authorisation / notification reference (if applicable)" value={values["casp-reference"]} onChange={(v) => onChange("casp-reference", v)} errors={fieldErrors} />
            </>
          )}
          <SelectField
            id="casp-wallets"
            label="Do you support transfers to or from self-hosted wallets?"
            value={values["casp-wallets"]}
            options={["Yes", "No", "Not applicable"]}
            onChange={(v) => onChange("casp-wallets", v)}
            errors={fieldErrors}
          />
          <SelectField
            id="casp-travel"
            label="Travel Rule arrangements"
            value={values["casp-travel"]}
            options={["Implemented", "In development", "Not applicable — subject to review"]}
            onChange={(v) => onChange("casp-travel", v)}
            errors={fieldErrors}
          />
          <SelectField
            id="casp-chain"
            label="Blockchain transaction screening"
            value={values["casp-chain"]}
            options={["Implemented", "In development", "Not implemented"]}
            onChange={(v) => onChange("casp-chain", v)}
            errors={fieldErrors}
          />
        </div>
      )}
    </>
  );
}

/* ─── CR02 Underlying clients (page 31) ──────────────────────────────────── */

function ClientsStep({ values, onChange, fieldErrors }: Base) {
  const nested = String(values["fi-downstream"] ?? "");
  const access = directAccessState(values);
  const industries = Array.isArray(values["co-underlying-industries"]) ? (values["co-underlying-industries"] as string[]) : [];
  return (
    <>
      <fieldset className="field" data-field="co-clients">
        <legend className="field-label">Underlying client types</legend>
        <div className="checks spaced-checks">
          {CO_CLIENT_TYPES.map((t) => (
            <label key={t.id} className="checkline">
              <input type="checkbox" checked={values[coClientTypeKey(t.id)] === true} onChange={(e) => onChange(coClientTypeKey(t.id), e.target.checked)} />
              <span>{t.label}</span>
            </label>
          ))}
        </div>
        <FieldError id="co-clients" errors={fieldErrors} />
      </fieldset>

      <Area
        id="fi-client-profile"
        label="Main client industries and business activities"
        value={values["fi-client-profile"]}
        onChange={(v) => onChange("fi-client-profile", v)}
        errors={fieldErrors}
        rows={3}
      />
      <IndustryPicker
        id="co-underlying-industries"
        label="Material underlying client industries (optional, helps matching)"
        value={industries}
        onChange={(next) => onChange("co-underlying-industries", next)}
        errors={fieldErrors}
      />
      <RegionMultiSelect values={values} onChange={onChange} errors={fieldErrors} />

      <YesNoSelect
        id="fi-downstream"
        label="Will you process payments for other financial institutions and their customers?"
        value={nested}
        onChange={(v) => {
          onChange("fi-downstream", v);
          if (v !== "Yes") onChange("fi-downstream-text", "");
        }}
        errors={fieldErrors}
        options={["Yes", "No", "Not yet determined"]}
      />
      {nested === "Yes" && (
        <Area
          id="fi-downstream-text"
          label="Describe those institutions, their countries and the customers they serve"
          value={values["fi-downstream-text"]}
          onChange={(v) => onChange("fi-downstream-text", v)}
          errors={fieldErrors}
          rows={3}
        />
      )}

      <fieldset className="field" data-field={CO_OPERATOR_KEY}>
        <legend className="field-label">Who will operate the requested account?</legend>
        {CO_OPERATOR_OPTIONS.map((o) => (
          <label key={o.id} className="checkline">
            <input
              type="radio"
              name={CO_OPERATOR_KEY}
              checked={String(values[CO_OPERATOR_KEY] ?? "") === o.id}
              onChange={() => {
                onChange(CO_OPERATOR_KEY, o.id);
                if (o.id !== "clients_direct") onChange("co-operator-text", "");
              }}
            />
            <span>{o.label}</span>
          </label>
        ))}
        <p className="hint">{CO_OPERATOR_EXPLAINER}</p>
        <FieldError id={CO_OPERATOR_KEY} errors={fieldErrors} />
      </fieldset>
      {access === "yes" && (
        <Area
          id="co-operator-text"
          label="Explain how clients would give instructions through the provider, and the controls in place"
          value={values["co-operator-text"]}
          onChange={(v) => onChange("co-operator-text", v)}
          errors={fieldErrors}
          rows={3}
        />
      )}
      {access === "undetermined" && (
        <p className="hint">An unresolved answer is clarified before a provider is shown as a confirmed fit.</p>
      )}
    </>
  );
}

/* ─── CR05 Compliance (page 33) ──────────────────────────────────────────── */

function ComplianceStep({ values, onChange, fieldErrors }: Base) {
  const audit = String(values["fi-audit"] ?? "");
  const incorporation = String(values.incorporation ?? "");
  const shortcut = values[CO_MLRO_SHORTCUT_KEY] === true;
  const shortcutFor = String(values[CO_MLRO_SHORTCUT_FOR_KEY] ?? "");

  // If incorporation changes, the shortcut is cleared and must be reconfirmed. The earlier other-country answer is kept
  // only as an editable draft value.
  useEffect(() => {
    if (shortcut && shortcutFor !== incorporation) {
      onChange(CO_MLRO_SHORTCUT_KEY, false);
      onChange(CO_MLRO_SHORTCUT_FOR_KEY, "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incorporation]);

  return (
    <>
      <SelectField
        id="fi-mlro"
        label="MLRO"
        value={values["fi-mlro"]}
        options={CO_AMLRO_CHOICES}
        onChange={(v) => onChange("fi-mlro", v)}
        errors={fieldErrors}
      />
      <label className="checkline" data-field={CO_MLRO_SHORTCUT_KEY}>
        <input
          type="checkbox"
          checked={shortcut}
          disabled={!incorporation}
          onChange={(e) => {
            onChange(CO_MLRO_SHORTCUT_KEY, e.target.checked);
            onChange(CO_MLRO_SHORTCUT_FOR_KEY, e.target.checked ? incorporation : "");
          }}
        />
        <span>MLRO is based in {incorporation || "[country of incorporation]"}</span>
      </label>
      <FieldError id={CO_MLRO_SHORTCUT_KEY} errors={fieldErrors} />
      {!shortcut && (
        <div data-field="fi-mlro-country">
          <CountrySearchSelect
            id="fi-mlro-country"
            label="Country where the MLRO is based"
            required
            value={String(values["fi-mlro-country"] ?? "")}
            onChange={(v) => onChange("fi-mlro-country", v)}
          />
          <FieldError id="fi-mlro-country" errors={fieldErrors} />
        </div>
      )}

      <SelectField
        id="fi-aml"
        label="Do you have documented AML/KYC, sanctions-screening and transaction-monitoring controls?"
        value={values["fi-aml"]}
        options={["Yes", "Partly / in development", "No"]}
        onChange={(v) => onChange("fi-aml", v)}
        errors={fieldErrors}
      />
      <p className="text-sm text-[var(--muted)]">An answer is not verification of control effectiveness.</p>

      <SelectField
        id="fi-audit"
        label="Is a recent independent AML review or audit available?"
        value={audit}
        options={["Yes", "No"]}
        onChange={(v) => {
          onChange("fi-audit", v);
          // No deactivates the year (kept only as an inactive draft value).
        }}
        errors={fieldErrors}
      />
      {audit === "Yes" && (
        <SelectField
          id="fi-audit-year"
          label="Year of the review"
          value={values["fi-audit-year"]}
          options={auditYears().map(String)}
          onChange={(v) => onChange("fi-audit-year", v)}
          errors={fieldErrors}
        />
      )}
    </>
  );
}

/* ─── Existing relationships (page 39) ───────────────────────────────────── */

function RelationshipsStep({ values, onChange, fieldErrors }: Base) {
  const rows = parseJsonList<CoExistingProvider>(values["co-existing-providers"]);
  function save(next: CoExistingProvider[]) {
    onChange("co-existing-providers", JSON.stringify(next));
  }
  return (
    <>
      <p className="lead">Existing correspondent and payment relationships</p>
      <p className="text-sm text-[var(--muted)] mb-4">
        Optional. Add provider name and country when known; disclosure is not mandatory. Do not enter account numbers.
      </p>
      {rows.map((row, idx) => (
        <div key={row.id} className="panel nested-panel mb-3" data-field={`co-existing-${row.id}`}>
          <div className="flex justify-between items-center gap-3 mb-2">
            <h3 className="mt-0 mb-0">Provider {idx + 1}</h3>
            <button type="button" className="mini" onClick={() => save(rows.filter((r) => r.id !== row.id))}>
              Remove
            </button>
          </div>
          <TextField
            id={`co-existing-name-${row.id}`}
            label="Provider name"
            value={row.name}
            onChange={(v) => save(rows.map((r) => (r.id === row.id ? { ...r, name: v } : r)))}
            errors={fieldErrors}
          />
          <CountrySearchSelect
            id={`co-existing-country-${row.id}`}
            label="Country"
            value={row.country}
            onChange={(v) => save(rows.map((r) => (r.id === row.id ? { ...r, country: v } : r)))}
          />
          <SelectField
            id={`co-existing-status-${row.id}`}
            label="Relationship status (optional)"
            value={row.status}
            options={CO_RELATIONSHIP_STATUS}
            onChange={(v) => save(rows.map((r) => (r.id === row.id ? { ...r, status: v } : r)))}
            errors={fieldErrors}
          />
        </div>
      ))}
      <button type="button" className="btn mb-4" onClick={() => save([...rows, { id: newId("prov"), name: "", country: "", status: "" }])}>
        Add existing provider
      </button>
      <Area
        id="fi-reason"
        label="Why are you seeking this relationship?"
        value={values["fi-reason"]}
        onChange={(v) => onChange("fi-reason", v)}
        errors={fieldErrors}
        rows={3}
      />
    </>
  );
}

export function CorrespondentSteps({ step, values, pickers, onChange, onPickerChange, fieldErrors }: Props) {
  if (step === CO_STEP.details) return <DetailsStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
  if (step === CO_STEP.profile) return <ProfileStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
  if (step === CO_STEP.clients) return <ClientsStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
  if (step === CO_STEP.services) {
    return (
      <ServicesFlowsStep values={values} pickers={pickers} onChange={onChange} onPickerChange={onPickerChange} fieldErrors={fieldErrors} />
    );
  }
  if (step === CO_STEP.compliance) return <ComplianceStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
  if (step === CO_STEP.existing) return <RelationshipsStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
  if (step === CO_STEP.ownership) {
    return <OwnershipStep values={values} pickers={pickers} onChange={onChange} onPickerChange={onPickerChange} fieldErrors={fieldErrors} />;
  }
  return null;
}