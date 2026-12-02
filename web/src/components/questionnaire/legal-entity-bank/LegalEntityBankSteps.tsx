"use client";

import { CountryMultiSelect } from "@/components/questionnaire/CountryMultiSelect";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import {
  LE_BANK_REL_COUNT,
  LE_EMPLOYEE_BANDS,
  LE_EXPECTED_COUNT_BANDS,
  LE_FLOW_STATES,
  LE_HOLDING_OPTIONS,
  LE_INCORPORATION_DATE_KEY,
  LE_LANGUAGES,
  LE_LICENCE_ANSWERS,
  LE_MAX_ROWS,
  LE_OFFICE_MODES,
  LE_PARTNER_ROUTES,
  LE_REMOTE_KEY,
  LE_REMOTE_OPTIONS,
  LE_SERVICES,
  LE_STEP,
  LE_STRUCTURES,
  LE_CF_SUGGESTIONS,
  accountLabel,
  amountBandsFor,
  clientFundsEligible,
  clientQuestion,
  controlMode,
  euAgentApplicable,
  flowPurposes,
  flowState,
  groupRequestApplies,
  isDescriptionOnlyRole,
  isPublicCompany,
  isTrust,
  leAmountKey,
  leBankRelKey,
  leClientDescKey,
  leCorpJurKey,
  leCorpPctKey,
  leCountKey,
  leCountriesId,
  leCountriesUnknownKey,
  leCounterpartyKey,
  leFlowPurposeKey,
  leFlowPurposeOtherKey,
  leNoteKey,
  leStateKey,
  leSvcKey,
  leSvcLevelKey,
  licenceActive,
  licenceImmediate,
  lePersonCountKey,
  lePersonKey,
  lePersonNatId,
  lePurposesGroupId,
  listedPlc,
  ownershipGroup,
  personPrefix,
  rolesFor,
  rowCount,
  selectedAccounts,
  selectedCurrencies,
  structureId,
  uboPersonalRequestApplies,
  type LeDirection,
  type LePersonField,
} from "@/lib/questionnaire/legal-entity-bank-config";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { AccountChoice, CbCurrencyBlock, ClientFundsStructure, PurposeBlock, UnderlyingFacilities } from "./AccountBlocks";
import {
  BandSelect,
  FieldError,
  Hint,
  LevelToggle,
  RadioList,
  SelectField,
  TextField,
  YesNo,
  type Errors,
} from "./fields";
import { LegalEntityBankAuthority } from "./LegalEntityBankAuthority";
import { LegalEntityBankQuickCheck } from "./LegalEntityBankQuickCheck";
import { IndustriesField, WebsiteSection } from "./WebsiteSection";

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

/* ─── Step 28 · Entity details (CB01) ────────────────────────────────────── */

function EntityStep({ values, pickers, onChange, onPickerChange, fieldErrors }: Props) {
  const trust = isTrust(values);
  const type = String(values["entity-type"] ?? "");
  const notIssued = values["registration-notissued"] === true;

  return (
    <>
      <p className="lead mt-6">
        Check the details we prefilled from Quick Check and correct anything that is wrong. Your contact details are not asked
        again.
      </p>
      <SelectField
        id="entity-type"
        label="Legal structure"
        value={type}
        options={LE_STRUCTURES.map((s) => s.label)}
        onChange={(v) => {
          onChange("entity-type", v);
          if (v !== "Other") {
            onChange("entity-type-other", "");
            onChange("entity-type-clarification", "");
          }
          if (v !== "Trust") onChange("trust-governing-law", "");
        }}
        errors={fieldErrors}
      />
      {type === "Other" && (
        <>
          <TextField
            id="entity-type-other"
            label="Please specify the legal structure"
            value={values["entity-type-other"]}
            onChange={(v) => onChange("entity-type-other", v)}
            errors={fieldErrors}
          />
          <TextField
            id="entity-type-clarification"
            label="How is this structure owned and controlled?"
            value={values["entity-type-clarification"]}
            onChange={(v) => onChange("entity-type-clarification", v)}
            errors={fieldErrors}
            multiline
            hint="SOPHIMA uses this to classify the structure; it may follow up for clarification."
          />
        </>
      )}
      <TextField
        id="company-name"
        label={trust ? "Trust name" : "Registered entity name"}
        value={values["company-name"]}
        onChange={(v) => onChange("company-name", v)}
        errors={fieldErrors}
      />
      <div data-field="incorporation">
        <CountrySearchSelect
          id="incorporation"
          label={trust ? "Country where the trust is established" : "Country / jurisdiction of incorporation"}
          required
          value={String(values.incorporation ?? "")}
          onChange={(v) => onChange("incorporation", v)}
        />
        <FieldError id="incorporation" errors={fieldErrors} />
      </div>
      {trust && (
        <>
          <div data-field="trust-governing-law">
            <CountrySearchSelect
              id="trust-governing-law"
              label="Governing-law jurisdiction"
              required
              value={String(values["trust-governing-law"] ?? "")}
              onChange={(v) => onChange("trust-governing-law", v)}
            />
            <FieldError id="trust-governing-law" errors={fieldErrors} />
          </div>
          <CountryMultiSelect
            id="le-trust-admin"
            label="Administration or trustee jurisdictions"
            value={pickers["le-trust-admin"] ?? []}
            onChange={(next) => onPickerChange("le-trust-admin", next)}
          />
        </>
      )}
      {!notIssued && (
        <TextField
          id="registration"
          label={trust ? "Trust registration / reference number, if applicable" : "Registration number or official identifier"}
          value={values.registration}
          onChange={(v) => onChange("registration", v)}
          errors={fieldErrors}
        />
      )}
      <label className="checkline">
        <input
          type="checkbox"
          checked={notIssued}
          onChange={(e) => {
            onChange("registration-notissued", e.target.checked);
            if (e.target.checked) onChange("registration", "");
          }}
        />
        <span>{trust ? "No registration or reference number is issued." : "No official identifier is issued for this entity"}</span>
      </label>
      {notIssued && !trust && (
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
        id={LE_INCORPORATION_DATE_KEY}
        label={trust ? "Date the trust was established" : "Incorporation date"}
        type="date"
        value={values[LE_INCORPORATION_DATE_KEY]}
        onChange={(v) => onChange(LE_INCORPORATION_DATE_KEY, v)}
        errors={fieldErrors}
      />
    </>
  );
}

/* ─── Step 2 · Business activity (CB02) ──────────────────────────────────── */

function ActivityStep({ values, onChange, onPickerChange, pickers, fieldErrors }: Props) {
  const trust = isTrust(values);
  const industries = (values["le-industries"] as string[] | undefined) ?? [];
  const immediate = licenceImmediate(values);
  const licenceFields = licenceActive(values);
  const licenceStatus = String(values["licence-status"] ?? "");
  const authorised = licenceStatus === "" || licenceStatus === "Authorised";
  const offices = String(values.offices ?? "");
  const hasIndustry = industries.length > 0 || String(values.industry ?? "") !== "";

  return (
    <>
      <WebsiteSection values={values} onChange={onChange} fieldErrors={fieldErrors} />
      <IndustriesField values={values} onChange={onChange} fieldErrors={fieldErrors} />

      {hasIndustry && (
        <section className="panel">
          <h2 className="mt-0">Licensing and authorisation</h2>
          {!immediate && (
            <YesNo
              id="licence"
              label="Does your activity require a licence or authorisation?"
              value={values.licence}
              onChange={(v) => onChange("licence", v)}
              errors={fieldErrors}
              options={LE_LICENCE_ANSWERS}
            />
          )}
          {immediate && (
            <>
              <p className="text-sm text-[var(--muted)] mb-3">
                At least one selected activity is normally licensed or regulated. Please give the authorisation status and details.
                A licence you type here is not proof of verified authorisation; SOPHIMA verifies the permitted scope independently.
              </p>
              <SelectField
                id="licence-status"
                label="Authorisation status"
                value={licenceStatus}
                options={["Authorised", "Application in progress", "Not yet authorised", "Not yet confirmed"]}
                onChange={(v) => onChange("licence-status", v)}
                errors={fieldErrors}
              />
            </>
          )}
          {licenceFields && authorised && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <TextField
                id="licence-name"
                label="Licence name / type"
                value={values["licence-name"]}
                onChange={(v) => onChange("licence-name", v)}
                errors={fieldErrors}
              />
              <TextField
                id="licence-reference"
                label="Licence reference"
                value={values["licence-reference"]}
                onChange={(v) => onChange("licence-reference", v)}
                errors={fieldErrors}
              />
              <TextField
                id="licence-authority"
                label="Issuing authority"
                value={values["licence-authority"]}
                onChange={(v) => onChange("licence-authority", v)}
                errors={fieldErrors}
              />
              <div data-field="licence-jurisdiction">
                <CountrySearchSelect
                  id="licence-jurisdiction"
                  label="Licensing jurisdiction"
                  required
                  value={String(values["licence-jurisdiction"] ?? "")}
                  onChange={(v) => onChange("licence-jurisdiction", v)}
                />
                <FieldError id="licence-jurisdiction" errors={fieldErrors} />
              </div>
              <TextField
                id="licence-holder"
                label="Actual licence holder (if different from the applicant)"
                value={values["licence-holder"]}
                onChange={(v) => onChange("licence-holder", v)}
                errors={fieldErrors}
              />
            </div>
          )}
          {licenceFields && !authorised && (
            <TextField
              id="licence-clarification"
              label="Explain the current licensing position"
              value={values["licence-clarification"]}
              onChange={(v) => onChange("licence-clarification", v)}
              errors={fieldErrors}
              multiline
            />
          )}
          {euAgentApplicable(values) && (
            <>
              <YesNo
                id="agent"
                label="Will an EU payment agent be used for this activity?"
                value={values.agent}
                onChange={(v) => onChange("agent", v)}
                errors={fieldErrors}
                options={["Yes", "No", "Not yet confirmed"]}
              />
              <Hint>
                Asked only for gambling / betting and forex / CFD activities where both incorporation and licensing are outside the
                EU.
              </Hint>
            </>
          )}
        </section>
      )}

      <section className="panel">
        <h2 className="mt-0">Offices and staff</h2>
        <RadioList
          id="offices"
          legend={trust ? "Where is the trust administered or operated?" : "Where does the entity have physical offices?"}
          name="offices"
          value={offices}
          options={LE_OFFICE_MODES.map((m) => ({ value: m.value, label: trust ? m.trustLabel : m.label }))}
          onChange={(v) => {
            onChange("offices", v);
            if (v !== "other") onPickerChange("offices-countries", []);
          }}
          errors={fieldErrors}
        />
        {offices === "other" && (
          <div data-field="offices-countries">
            <CountryMultiSelect
              id="offices-countries"
              label={trust ? "Countries where the trust is administered or operated" : "Other operating countries with a physical office"}
              required
              value={pickers["offices-countries"] ?? []}
              onChange={(next) => onPickerChange("offices-countries", next)}
            />
            <FieldError id="offices-countries" errors={fieldErrors} />
          </div>
        )}
        <RadioList
          id="employees"
          legend={trust ? "How many people are employed to administer or operate the trust?" : "How many people does the entity employ?"}
          name="employees"
          value={values.employees}
          options={LE_EMPLOYEE_BANDS.map((b) => ({ value: b, label: b }))}
          onChange={(v) => onChange("employees", v)}
          errors={fieldErrors}
        />
      </section>
    </>
  );
}

/* ─── Step 3 · Account and flows (CB03) ──────────────────────────────────── */

function FlowSchedule({
  dir,
  account,
  code,
  values,
  pickers,
  onChange,
  onPickerChange,
  fieldErrors,
}: {
  dir: LeDirection;
  account: string;
  code: string;
} & Pick<Props, "values" | "pickers" | "onChange" | "onPickerChange" | "fieldErrors">) {
  const word = dir === "in" ? "Incoming" : "Outgoing";
  const lower = word.toLowerCase();
  const state = flowState(values, dir, account, code);
  const stateKey = leStateKey(dir, account, code);
  const countriesId = leCountriesId(dir, account, code);
  const unknownKey = leCountriesUnknownKey(dir, account, code);
  const unknown = values[unknownKey] === true;
  const purposesId = lePurposesGroupId(dir, account, code);
  const otherKey = leFlowPurposeOtherKey(dir, account, code);
  const client = account === "client_funds";
  const descKey = leClientDescKey(dir, account, code);

  function setState(next: string) {
    onChange(stateKey, next);
    if (next === "none" || next === "unknown") {
      onChange(leCountKey(dir, account, code), next);
      onChange(leAmountKey(dir, account, code), next);
    } else {
      const c = String(values[leCountKey(dir, account, code)] ?? "");
      const a = String(values[leAmountKey(dir, account, code)] ?? "");
      if (c === "none" || c === "unknown") onChange(leCountKey(dir, account, code), "");
      if (a === "none" || a === "unknown") onChange(leAmountKey(dir, account, code), "");
    }
  }

  return (
    <div className="check-block" data-field={`le-${dir}:${account}:${code}`}>
      <h4 className="font-semibold mt-3">
        {word} {code} payments
      </h4>
      <RadioList
        id={stateKey}
        legend={`${word} ${code} activity`}
        name={stateKey}
        value={state}
        options={LE_FLOW_STATES}
        onChange={setState}
        errors={fieldErrors}
      />
      {state === "expected" && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <BandSelect
              id={leCountKey(dir, account, code)}
              label={`${word} transactions per month (${code})`}
              value={values[leCountKey(dir, account, code)]}
              bands={LE_EXPECTED_COUNT_BANDS}
              onChange={(v) => onChange(leCountKey(dir, account, code), v)}
              errors={fieldErrors}
            />
            <BandSelect
              id={leAmountKey(dir, account, code)}
              label={`${word} total amount per month (${code})`}
              value={values[leAmountKey(dir, account, code)]}
              bands={amountBandsFor(code).filter((b) => b.id !== "none")}
              onChange={(v) => onChange(leAmountKey(dir, account, code), v)}
              errors={fieldErrors}
            />
          </div>
          <div data-field={countriesId}>
            {!unknown && (
              <CountryMultiSelect
                id={countriesId}
                label={`Main countries ${dir === "in" ? "payments are received from" : "payments are sent to"} (${code})`}
                required
                value={pickers[countriesId] ?? []}
                onChange={(next) => onPickerChange(countriesId, next)}
              />
            )}
            <label className="checkline">
              <input
                type="checkbox"
                checked={unknown}
                onChange={(e) => {
                  onChange(unknownKey, e.target.checked);
                  if (e.target.checked) onPickerChange(countriesId, []);
                }}
              />
              <span>Countries not yet known</span>
            </label>
            <FieldError id={countriesId} errors={fieldErrors} />
          </div>
          {client ? (
            <>
              <TextField
                id={descKey}
                label={clientQuestion(dir)}
                value={values[descKey]}
                onChange={(v) => onChange(descKey, v)}
                errors={fieldErrors}
                multiline
              />
              <div className="flex flex-wrap gap-2 mb-2">
                {LE_CF_SUGGESTIONS[dir].map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="chip"
                    onClick={() => {
                      const cur = String(values[descKey] ?? "").trim();
                      onChange(descKey, cur ? `${cur}; ${s}` : s);
                    }}
                  >
                    + {s}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="field-label mt-3">
                Purpose of {lower} {code} payments
              </p>
              <div className="checks-grid" data-field={purposesId}>
                {flowPurposes(dir, account).map((p) => (
                  <label key={p.id} className="checkline">
                    <input
                      type="checkbox"
                      checked={values[leFlowPurposeKey(dir, account, p.id, code)] === true}
                      onChange={(e) => onChange(leFlowPurposeKey(dir, account, p.id, code), e.target.checked)}
                    />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
              <FieldError id={purposesId} errors={fieldErrors} />
              {values[leFlowPurposeKey(dir, account, "other", code)] === true && (
                <TextField
                  id={otherKey}
                  label="Please specify"
                  value={values[otherKey]}
                  onChange={(v) => onChange(otherKey, v)}
                  errors={fieldErrors}
                />
              )}
            </>
          )}
          <TextField
            id={leCounterpartyKey(dir, account, code)}
            label={`Main ${lower === "incoming" ? "incoming" : "outgoing"} counterparties (optional)`}
            value={values[leCounterpartyKey(dir, account, code)]}
            onChange={(v) => onChange(leCounterpartyKey(dir, account, code), v)}
            errors={fieldErrors}
            hint="Company or individual names, if known. Applies to this account, currency and direction only."
          />
          <TextField
            id={leNoteKey(dir, account, code)}
            label="Explanation (optional)"
            value={values[leNoteKey(dir, account, code)]}
            onChange={(v) => onChange(leNoteKey(dir, account, code), v)}
            errors={fieldErrors}
            multiline
          />
        </>
      )}
    </div>
  );
}

function AccountsStep(props: Props) {
  const { values, pickers, onChange, onPickerChange, fieldErrors } = props;
  const accounts = selectedAccounts(values);
  const currencies = selectedCurrencies(values);
  const both = accounts.length > 1;

  return (
    <>
      <p className="lead mt-6">What kind of account do you need, and how will it be used?</p>

      <AccountChoice values={values} onChange={onChange} fieldErrors={fieldErrors} />
      {!clientFundsEligible(values) && (
        <Hint>The company operating account is always included. A client-funds account is only offered for client-funds industries.</Hint>
      )}
      <PurposeBlock values={values} onChange={onChange} fieldErrors={fieldErrors} />

      <p className="field-label mt-6">Additional services</p>
      <div className="service-card-grid">
        {LE_SERVICES.map((s) => {
          const on = values[leSvcKey(s.id)] === true;
          return (
            <div key={s.id} className={`service-card ${on ? "service-card-on" : ""}`}>
              <label className="checkline">
                <input type="checkbox" checked={on} onChange={(e) => onChange(leSvcKey(s.id), e.target.checked)} />
                <span>{s.label}</span>
              </label>
              {on && (
                <LevelToggle
                  name={`le-svc-${s.id}`}
                  value={String(values[leSvcLevelKey(s.id)] ?? "preferred")}
                  onChange={(v) => onChange(leSvcLevelKey(s.id), v)}
                />
              )}
            </div>
          );
        })}
      </div>

      <p className="field-label mt-6">Which currencies do you need?</p>
      <p className="text-sm text-[var(--muted)] mb-3">
        {both ? "Currencies and payment methods apply to all requested accounts as labelled. " : ""}Select at least one actual
        currency.
      </p>
      <CbCurrencyBlock values={values} onChange={onChange} fieldErrors={fieldErrors} both={both} />

      {both && (
        <section className="panel">
          <h3 className="mt-0">Client-funds account</h3>
          <ClientFundsStructure values={values} onChange={onChange} fieldErrors={fieldErrors} />
        </section>
      )}
      <UnderlyingFacilities values={values} onChange={onChange} fieldErrors={fieldErrors} />

      <h2 className="text-lg font-semibold mt-6">Expected monthly activity</h2>
      {both && (
        <p className="text-sm text-[var(--muted)]">
          Separate schedules are collected for each account, currency and direction. Estimate each on its own.
        </p>
      )}
      {!currencies.length && <p className="text-sm text-[var(--muted)]">Select at least one currency above to enter monthly estimates.</p>}
      {currencies.length > 0 &&
        accounts.map((account) => (
          <section key={account} className="panel" data-field={`le-schedule:${account}`}>
            <h3 className="mt-0">{accountLabel(account)}</h3>
            {currencies.map((code) => (
              <div key={`${account}-${code}`}>
                <h4 className="font-semibold">{code}</h4>
                {(["in", "out"] as const).map((dir) => (
                  <FlowSchedule
                    key={`${account}-${code}-${dir}`}
                    dir={dir}
                    account={account}
                    code={code}
                    values={values}
                    pickers={pickers}
                    onChange={onChange}
                    onPickerChange={onPickerChange}
                    fieldErrors={fieldErrors}
                  />
                ))}
              </div>
            ))}
          </section>
        ))}
    </>
  );
}

/* ─── Step 39 · Current banking relationships (CB04) ─────────────────────── */

function CurrentBankingStep({ values, onChange, fieldErrors }: Props) {
  const count = rowCount(values, LE_BANK_REL_COUNT);

  function removeRow(i: number) {
    for (let j = i; j < count - 1; j += 1) {
      onChange(leBankRelKey("name", j), String(values[leBankRelKey("name", j + 1)] ?? ""));
      onChange(leBankRelKey("country", j), String(values[leBankRelKey("country", j + 1)] ?? ""));
    }
    onChange(leBankRelKey("name", count - 1), "");
    onChange(leBankRelKey("country", count - 1), "");
    onChange(LE_BANK_REL_COUNT, String(count - 1));
  }

  return (
    <>
      <p className="lead mt-6">Current banking relationships (optional)</p>
      <Hint>
        You can skip this page. Leaving it blank means &quot;Not provided&quot; — it is not a statement that the entity has no bank
        account. Current relationships are never turned into exclusions automatically.
      </Hint>
      <div data-field={LE_BANK_REL_COUNT}>
        {Array.from({ length: count }, (_, i) => (
          <section key={`bank-${i}`} className="panel">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <TextField
                id={leBankRelKey("name", i)}
                label="Institution name"
                value={values[leBankRelKey("name", i)]}
                onChange={(v) => onChange(leBankRelKey("name", i), v)}
                errors={fieldErrors}
              />
              <div data-field={leBankRelKey("country", i)}>
                <CountrySearchSelect
                  id={leBankRelKey("country", i)}
                  label="Country"
                  value={String(values[leBankRelKey("country", i)] ?? "")}
                  onChange={(v) => onChange(leBankRelKey("country", i), v)}
                />
              </div>
            </div>
            <button type="button" className="btn" onClick={() => removeRow(i)}>
              Remove
            </button>
          </section>
        ))}
        <button
          type="button"
          className="btn"
          disabled={count >= LE_MAX_ROWS}
          onClick={() => onChange(LE_BANK_REL_COUNT, String(count + 1))}
        >
          Add institution
        </button>
      </div>
    </>
  );
}

/* ─── Step 4 · Ownership and control (CB05 / CB06) ───────────────────────── */

const PERSON_FIELDS: LePersonField[] = ["role", "pct", "res", "desc", "name", "dob", "hold", "via", "basis", "holder", "ejur", "ename", "link"];

function PersonRows({
  prefix,
  values,
  pickers,
  onChange,
  onPickerChange,
  fieldErrors,
  percent,
  holding,
  control,
  entityRows,
  roles,
  pctLabel,
  noun,
}: {
  prefix: "bo" | "partner" | "role" | "trust";
  percent: boolean;
  holding?: boolean;
  control?: boolean;
  entityRows?: boolean;
  roles?: ReadonlyArray<string>;
  pctLabel?: string;
  noun: string;
} & Pick<Props, "values" | "pickers" | "onChange" | "onPickerChange" | "fieldErrors">) {
  const countKey = lePersonCountKey(prefix);
  const count = rowCount(values, countKey);
  const entityNumbers = Array.from({ length: count }, (_, i) => i)
    .filter((i) => String(values[lePersonKey(prefix, "holder", i)] ?? "") === "entity")
    .map((i) => String(i + 1));

  function add() {
    if (count >= LE_MAX_ROWS) return;
    onChange(countKey, String(count + 1));
  }

  function removeLast() {
    if (count < 1) return;
    const i = count - 1;
    for (const f of PERSON_FIELDS) onChange(lePersonKey(prefix, f, i), "");
    onPickerChange(lePersonNatId(prefix, i), []);
    onChange(countKey, String(i));
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div data-field={countKey}>
      {Array.from({ length: count }, (_, i) => {
        const role = String(values[lePersonKey(prefix, "role", i)] ?? "");
        const nats = pickers[lePersonNatId(prefix, i)] ?? [];
        const residence = String(values[lePersonKey(prefix, "res", i)] ?? "");
        const singleNat = nats.length === 1 ? nats[0] : "";
        const descOnly = isDescriptionOnlyRole(role);
        const holder = entityRows ? String(values[lePersonKey(prefix, "holder", i)] ?? "individual") || "individual" : "individual";
        const isEntity = holder === "entity" && !descOnly;
        const hold = String(values[lePersonKey(prefix, "hold", i)] ?? "");
        return (
          <section key={`${prefix}-${i}`} className="panel">
            <h4 className="font-semibold mt-0">
              {noun} {i + 1}
            </h4>
            {roles && (
              <SelectField
                id={lePersonKey(prefix, "role", i)}
                label="Role"
                value={role}
                options={roles}
                onChange={(v) => onChange(lePersonKey(prefix, "role", i), v)}
                errors={fieldErrors}
              />
            )}
            {descOnly && (
              <TextField
                id={lePersonKey(prefix, "desc", i)}
                label={role === "Other control" ? "Describe the control arrangement" : "Describe the class of beneficiaries"}
                value={values[lePersonKey(prefix, "desc", i)]}
                onChange={(v) => onChange(lePersonKey(prefix, "desc", i), v)}
                errors={fieldErrors}
                multiline
                hint={role === "Other control" ? undefined : "Describe the class meaningfully; do not invent an individual."}
              />
            )}
            {!descOnly && entityRows && (
              <RadioList
                id={lePersonKey(prefix, "holder", i)}
                legend="Held by"
                name={lePersonKey(prefix, "holder", i)}
                value={holder}
                options={[
                  { value: "individual", label: "An individual" },
                  { value: "entity", label: "An entity (for example a corporate trustee)" },
                ]}
                onChange={(v) => onChange(lePersonKey(prefix, "holder", i), v)}
                errors={fieldErrors}
              />
            )}
            {isEntity && (
              <>
                <TextField
                  id={lePersonKey(prefix, "ename", i)}
                  label="Entity name (optional)"
                  value={values[lePersonKey(prefix, "ename", i)]}
                  onChange={(v) => onChange(lePersonKey(prefix, "ename", i), v)}
                  errors={fieldErrors}
                />
                <div data-field={lePersonKey(prefix, "ejur", i)}>
                  <CountrySearchSelect
                    id={lePersonKey(prefix, "ejur", i)}
                    label="Entity jurisdiction"
                    required
                    value={String(values[lePersonKey(prefix, "ejur", i)] ?? "")}
                    onChange={(v) => onChange(lePersonKey(prefix, "ejur", i), v)}
                  />
                  <FieldError id={lePersonKey(prefix, "ejur", i)} errors={fieldErrors} />
                </div>
                <Hint>
                  An entity is not the ultimate natural person. Add the relevant individuals as separate rows and link them to this
                  entity (row {i + 1}); otherwise explain below.
                </Hint>
                <TextField
                  id={lePersonKey(prefix, "desc", i)}
                  label="Clarification if the individuals are not yet identified (optional when individuals are linked)"
                  value={values[lePersonKey(prefix, "desc", i)]}
                  onChange={(v) => onChange(lePersonKey(prefix, "desc", i), v)}
                  errors={fieldErrors}
                  multiline
                />
              </>
            )}
            {!descOnly && !isEntity && (
              <>
                <TextField
                  id={lePersonKey(prefix, "name", i)}
                  label="Full name"
                  value={values[lePersonKey(prefix, "name", i)]}
                  onChange={(v) => onChange(lePersonKey(prefix, "name", i), v)}
                  errors={fieldErrors}
                />
                <TextField
                  id={lePersonKey(prefix, "dob", i)}
                  label="Date of birth"
                  type="date"
                  max={today}
                  value={values[lePersonKey(prefix, "dob", i)]}
                  onChange={(v) => onChange(lePersonKey(prefix, "dob", i), v)}
                  errors={fieldErrors}
                />
                <div data-field={lePersonNatId(prefix, i)}>
                  <CountryMultiSelect
                    id={lePersonNatId(prefix, i)}
                    label="Nationality / nationalities"
                    required
                    value={nats}
                    onChange={(next) => onPickerChange(lePersonNatId(prefix, i), next)}
                  />
                  <FieldError id={lePersonNatId(prefix, i)} errors={fieldErrors} />
                </div>
                {singleNat && (
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={residence === singleNat}
                      onChange={(e) => onChange(lePersonKey(prefix, "res", i), e.target.checked ? singleNat : "")}
                    />
                    <span>Also resident in {singleNat}.</span>
                  </label>
                )}
                <div data-field={lePersonKey(prefix, "res", i)}>
                  <CountrySearchSelect
                    id={lePersonKey(prefix, "res", i)}
                    label="Country of residence"
                    required
                    value={residence}
                    onChange={(v) => onChange(lePersonKey(prefix, "res", i), v)}
                  />
                  <FieldError id={lePersonKey(prefix, "res", i)} errors={fieldErrors} />
                </div>
                {percent && (
                  <label className="field" data-field={lePersonKey(prefix, "pct", i)}>
                    <span>{pctLabel ?? "Beneficial ownership of the applicant company (%)"}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={String(values[lePersonKey(prefix, "pct", i)] ?? "")}
                      onChange={(e) => onChange(lePersonKey(prefix, "pct", i), e.target.value)}
                    />
                    <FieldError id={lePersonKey(prefix, "pct", i)} errors={fieldErrors} />
                  </label>
                )}
                {holding && (
                  <>
                    <RadioList
                      id={lePersonKey(prefix, "hold", i)}
                      legend="How is the interest held?"
                      name={lePersonKey(prefix, "hold", i)}
                      value={hold}
                      options={LE_HOLDING_OPTIONS.map((o) => ({ value: o, label: o }))}
                      onChange={(v) => {
                        onChange(lePersonKey(prefix, "hold", i), v);
                        if (v !== "Indirectly") onChange(lePersonKey(prefix, "via", i), "");
                      }}
                      errors={fieldErrors}
                    />
                    {hold === "Indirectly" && (
                      <TextField
                        id={lePersonKey(prefix, "via", i)}
                        label="Intermediary entity, nominee or trustee (optional)"
                        value={values[lePersonKey(prefix, "via", i)]}
                        onChange={(v) => onChange(lePersonKey(prefix, "via", i), v)}
                        errors={fieldErrors}
                      />
                    )}
                  </>
                )}
                {control && (
                  <TextField
                    id={lePersonKey(prefix, "basis", i)}
                    label="Decision-making basis"
                    value={values[lePersonKey(prefix, "basis", i)]}
                    onChange={(v) => onChange(lePersonKey(prefix, "basis", i), v)}
                    errors={fieldErrors}
                    multiline
                  />
                )}
                {entityRows && entityNumbers.length > 0 && (
                  <SelectField
                    id={lePersonKey(prefix, "link", i)}
                    label="Acts for or holds through entity row (optional)"
                    value={values[lePersonKey(prefix, "link", i)]}
                    options={entityNumbers.map((n) => ({ value: n, label: `Entity row ${n}` }))}
                    onChange={(v) => onChange(lePersonKey(prefix, "link", i), v)}
                    errors={fieldErrors}
                  />
                )}
              </>
            )}
          </section>
        );
      })}
      <div className="flex flex-wrap gap-3 items-center mb-2">
        <button type="button" className="btn" onClick={add} disabled={count >= LE_MAX_ROWS}>
          Add {noun.toLowerCase()}
        </button>
        {count > 0 && (
          <button type="button" className="btn" onClick={removeLast}>
            Remove last
          </button>
        )}
      </div>
      <FieldError id={countKey} errors={fieldErrors} />
    </div>
  );
}

function CoverageNote({ prefix, values, fieldErrors, noun }: { prefix: string; values: QuestionnaireValues; fieldErrors: Errors; noun: string }) {
  const count = rowCount(values, lePersonCountKey(prefix));
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    const n = Number(values[lePersonKey(prefix, "pct", i)]);
    if (Number.isFinite(n) && n > 0) total += n;
  }
  return (
    <div data-field={`le-${prefix}-coverage`}>
      <p className="text-sm text-[var(--muted)]">
        {noun} declared so far: {Math.round(total * 100) / 100}% — aim for at least 75% effective ownership, counting each person once
        and not double counting intermediate entities. Up to 100%.
      </p>
      <FieldError id={`le-${prefix}-coverage`} errors={fieldErrors} />
    </div>
  );
}

function EntityOwners({
  values,
  onChange,
  fieldErrors,
  noun,
}: Pick<Props, "values" | "onChange" | "fieldErrors"> & { noun: string }) {
  const count = rowCount(values, "le-corp-count");
  return (
    <>
      <YesNo
        id="corporate"
        label={`Are any ${noun}s legal entities?`}
        value={values.corporate}
        onChange={(v) => {
          onChange("corporate", v);
          if (v !== "Yes") onChange("le-corp-count", "");
        }}
        errors={fieldErrors}
      />
      {values.corporate === "Yes" && (
        <div data-field="le-corp-count">
          {Array.from({ length: count }, (_, i) => (
            <section key={`corp-${i}`} className="panel">
              <h4 className="font-semibold mt-0">Entity {noun} {i + 1}</h4>
              <div data-field={leCorpJurKey(i)}>
                <CountrySearchSelect
                  id={leCorpJurKey(i)}
                  label="Jurisdiction of incorporation"
                  required
                  value={String(values[leCorpJurKey(i)] ?? "")}
                  onChange={(v) => onChange(leCorpJurKey(i), v)}
                />
                <FieldError id={leCorpJurKey(i)} errors={fieldErrors} />
              </div>
              <label className="field" data-field={leCorpPctKey(i)}>
                <span>Interest %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={String(values[leCorpPctKey(i)] ?? "")}
                  onChange={(e) => onChange(leCorpPctKey(i), e.target.value)}
                />
                <FieldError id={leCorpPctKey(i)} errors={fieldErrors} />
              </label>
            </section>
          ))}
          <div className="flex flex-wrap gap-3 items-center mb-2">
            <button type="button" className="btn" disabled={count >= LE_MAX_ROWS} onClick={() => onChange("le-corp-count", String(count + 1))}>
              Add entity {noun}
            </button>
            {count > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const i = count - 1;
                  onChange(leCorpJurKey(i), "");
                  onChange(leCorpPctKey(i), "");
                  onChange("le-corp-count", String(i));
                }}
              >
                Remove last
              </button>
            )}
          </div>
          <Hint>An entity is not the ultimate beneficial owner — list the natural persons behind it below.</Hint>
          <FieldError id="le-corp-count" errors={fieldErrors} />
        </div>
      )}
    </>
  );
}

function OwnershipStep(props: Props) {
  const { values, onChange, fieldErrors } = props;
  const group = ownershipGroup(values);
  const prefix = personPrefix(group);
  const listed = listedPlc(values);
  const control = controlMode(values);
  const sid = structureId(values);

  return (
    <>
      {!group && <p className="notice">Choose your legal structure on the Entity details step to see the right ownership questions.</p>}

      {group === "company" && (
        <>
          <p className="lead mt-6">Ownership — beneficial owners.</p>
          {isPublicCompany(values) && (
            <>
              <YesNo
                id="plc-listed"
                label="Is the company listed on a stock exchange?"
                value={values["plc-listed"]}
                onChange={(v) => onChange("plc-listed", v)}
                errors={fieldErrors}
              />
              {listed && (
                <section className="panel" data-field="plc-listing">
                  <TextField
                    id="plc-exchange"
                    label="Stock exchange"
                    value={values["plc-exchange"]}
                    onChange={(v) => onChange("plc-exchange", v)}
                    errors={fieldErrors}
                  />
                  <TextField
                    id="plc-ticker"
                    label="Ticker / listing reference"
                    value={values["plc-ticker"]}
                    onChange={(v) => onChange("plc-ticker", v)}
                    errors={fieldErrors}
                  />
                  <TextField
                    id="plc-listing-url"
                    label="Official listing webpage (optional)"
                    type="url"
                    value={values["plc-listing-url"]}
                    onChange={(v) => onChange("plc-listing-url", v)}
                    errors={fieldErrors}
                  />
                  <Hint>
                    SOPHIMA verifies the listing and disclosure requirements and may ask for further ownership information.
                    Shareholder and beneficial-owner questions are not needed for a listed company.
                  </Hint>
                </section>
              )}
            </>
          )}
          {!listed && (
            <>
              <EntityOwners values={values} onChange={onChange} fieldErrors={fieldErrors} noun="shareholder" />
              <h3 className="font-semibold mt-6">Beneficial owners (natural persons)</h3>
              <label className="checkline">
                <input
                  type="checkbox"
                  checked={control}
                  onChange={(e) => onChange("le-owner-control", e.target.checked)}
                />
                <span>Percentages are not suitable — describe control or another arrangement instead.</span>
              </label>
              {control ? (
                <>
                  <Hint>Add each person with decision-making control. Percentages are not invented.</Hint>
                  <PersonRows {...props} prefix="bo" percent={false} control noun="Person with control" />
                </>
              ) : (
                <>
                  <Hint>Declare natural persons whose effective ownership adds up to at least 75% and no more than 100%.</Hint>
                  <PersonRows {...props} prefix="bo" percent holding pctLabel="Beneficial ownership of the applicant company (%)" noun="Beneficial owner" />
                  <CoverageNote prefix="bo" values={values} fieldErrors={fieldErrors} noun="Beneficial ownership" />
                </>
              )}
              <TextField
                id="ownership-clarification"
                label="Ownership or control clarification (optional)"
                value={values["ownership-clarification"]}
                onChange={(v) => onChange("ownership-clarification", v)}
                errors={fieldErrors}
                multiline
              />
            </>
          )}
        </>
      )}

      {group === "partnership" && (
        <>
          <p className="lead mt-6">Ownership — partners and interests.</p>
          <RadioList
            id="le-partner-route"
            legend="How would you like to describe the partners?"
            name="le-partner-route"
            value={values["le-partner-route"]}
            options={LE_PARTNER_ROUTES}
            onChange={(v) => onChange("le-partner-route", v)}
            errors={fieldErrors}
          />
          {values["le-partner-route"] && (
            <>
              <EntityOwners values={values} onChange={onChange} fieldErrors={fieldErrors} noun="partner" />
              {control ? (
                <PersonRows {...props} prefix="partner" percent={false} control noun="Person with control" />
              ) : (
                <>
                  <PersonRows {...props} prefix="partner" percent holding pctLabel="Partner interest in the applicant (%)" noun="Partner" />
                  <CoverageNote prefix="partner" values={values} fieldErrors={fieldErrors} noun="Partner interests" />
                </>
              )}
            </>
          )}
        </>
      )}

      {group === "nonshare" && (
        <>
          <p className="lead mt-6">Control — {sid === "association" ? "governance" : sid === "other" ? "owners and control" : "roles and governance"}.</p>
          {sid === "foundation" || sid === "association" ? (
            <Hint>This structure has no corporate share percentages, so no ownership percentage or 75% target is collected.</Hint>
          ) : (
            <Hint>Describe who owns or controls this structure. Percentages are not required.</Hint>
          )}
          <PersonRows {...props} prefix="role" percent={false} entityRows roles={rolesFor(values)} noun="Role holder" />
          <TextField
            id="nonshare-structure"
            label="Who controls or governs this entity?"
            value={values["nonshare-structure"]}
            onChange={(v) => onChange("nonshare-structure", v)}
            errors={fieldErrors}
            multiline
          />
        </>
      )}

      {group === "trust" && (
        <>
          <p className="lead mt-6">Control — settlor, trustees and beneficiaries.</p>
          <Hint>
            No share percentages are collected for trusts. Add a Settlor, a Trustee and a Beneficiary or class. A corporate trustee is
            entered as an entity row and looked through to its individuals.
          </Hint>
          <PersonRows {...props} prefix={prefix} percent={false} entityRows roles={rolesFor(values)} noun="Trust party" />
          <YesNo
            id="le-trust-protector"
            label="Does the trust have a protector?"
            value={values["le-trust-protector"]}
            onChange={(v) => onChange("le-trust-protector", v)}
            errors={fieldErrors}
          />
        </>
      )}

      <section className="panel">
        <h2 className="mt-0">Group membership</h2>
        <YesNo
          id="group"
          label="Is the entity part of a group?"
          value={values.group}
          onChange={(v) => {
            onChange("group", v);
            if (v !== "Yes") {
              onChange("group-name", "");
              onChange("group-same-institution", "");
              onChange("group-same-institution-level", "");
            }
          }}
          errors={fieldErrors}
        />
        {groupRequestApplies(values) && (
          <>
            <TextField
              id="group-name"
              label="Group name (optional)"
              value={values["group-name"]}
              onChange={(v) => onChange("group-name", v)}
              errors={fieldErrors}
            />
            <YesNo
              id="group-same-institution"
              label="Would you like other group companies to bank with the same institution? (optional)"
              value={values["group-same-institution"]}
              onChange={(v) => onChange("group-same-institution", v)}
              errors={fieldErrors}
            />
            {values["group-same-institution"] === "Yes" && (
              <LevelToggle
                name="group-same-institution"
                value={String(values["group-same-institution-level"] ?? "preferred")}
                onChange={(v) => onChange("group-same-institution-level", v)}
              />
            )}
          </>
        )}
      </section>

      {uboPersonalRequestApplies(values) && (
        <section className="panel">
          <h2 className="mt-0">Personal accounts for owners (optional)</h2>
          <YesNo
            id="le-ubo-personal"
            label="Would the beneficial owners also like a personal account with the same institution?"
            value={values["le-ubo-personal"]}
            onChange={(v) => onChange("le-ubo-personal", v)}
            errors={fieldErrors}
          />
          {values["le-ubo-personal"] === "Yes" && (
            <LevelToggle
              name="le-ubo-personal"
              value={String(values["le-ubo-personal-level"] ?? "preferred")}
              onChange={(v) => onChange("le-ubo-personal-level", v)}
            />
          )}
          <Hint>This is a separate related request and does not change the corporate account assessment.</Hint>
        </section>
      )}
    </>
  );
}

/* ─── Step 5 · Onboarding preferences (CB07) ─────────────────────────────── */

function OnboardingStep({ values, onChange, fieldErrors }: Props) {
  return (
    <>
      <p className="lead mt-6">How would you like to be onboarded?</p>
      <p className="hint">
        Main contact on record: {String(values["contact-name"] ?? "—")} ({String(values["contact-email"] ?? "—")}). We do not ask for it
        again.
      </p>
      <RadioList
        id={LE_REMOTE_KEY}
        legend="Remote onboarding"
        name={LE_REMOTE_KEY}
        value={values[LE_REMOTE_KEY]}
        options={LE_REMOTE_OPTIONS}
        onChange={(v) => onChange(LE_REMOTE_KEY, v)}
        errors={fieldErrors}
      />
      <Hint>
        Must-have requires a confirmed route that can be completed remotely. Preferred keeps in-person providers and only affects
        ranking.
      </Hint>
      <label className="field" data-field="relationship-manager-language">
        <span>Preferred onboarding language (optional)</span>
        <select
          value={String(values["relationship-manager-language"] ?? "No preference")}
          onChange={(e) => onChange("relationship-manager-language", e.target.value)}
        >
          {LE_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {String(values["relationship-manager-language"]) === "Other" && (
        <TextField
          id="relationship-manager-language-other"
          label="Please specify the language"
          value={values["relationship-manager-language-other"]}
          onChange={(v) => onChange("relationship-manager-language-other", v)}
          errors={fieldErrors}
        />
      )}
      {values["relationship-manager-language"] && values["relationship-manager-language"] !== "No preference" && (
        <LevelToggle
          name="relationship-manager-language-level"
          value={String(values["relationship-manager-language-level"] ?? "preferred")}
          onChange={(v) => onChange("relationship-manager-language-level", v)}
        />
      )}
    </>
  );
}

export function LegalEntityBankSteps(props: Props) {
  switch (props.step) {
    case LE_STEP.QUICK:
      return (
        <LegalEntityBankQuickCheck
          values={props.values}
          pickers={props.pickers}
          onChange={props.onChange}
          onPickerChange={props.onPickerChange}
          fieldErrors={props.fieldErrors}
          guidedMode={props.guidedMode}
          onFieldErrors={props.onFieldErrors}
        />
      );
    case LE_STEP.AUTHORITY:
      return (
        <LegalEntityBankAuthority
          applicationId={props.applicationId ?? null}
          values={props.values}
          onChange={props.onChange}
          fieldErrors={props.fieldErrors}
        />
      );
    case LE_STEP.ENTITY:
      return <EntityStep {...props} />;
    case 2:
      return <ActivityStep {...props} />;
    case 3:
      return <AccountsStep {...props} />;
    case 39:
      return <CurrentBankingStep {...props} />;
    case 4:
      return <OwnershipStep {...props} />;
    case 5:
      return <OnboardingStep {...props} />;
    default:
      return null;
  }
}

