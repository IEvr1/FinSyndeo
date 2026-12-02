"use client";

import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { MERCHANT_ENTITY_TYPES } from "@/lib/questionnaire/merchant-config";
import { bool, str } from "@/lib/questionnaire/merchant-helpers";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { FieldError } from "@/components/questionnaire/private-banking/shared";

type Props = {
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Record<string, string>;
};

/**
 * MC01: Entity details. Identity facts carried from Quick Check and the contact page are shown for confirmation;
 * the full intake never asks for them twice. Legal forms are limited to Private limited company / Association.
 */
export function MerchantEntityStep({ values, onChange, fieldErrors }: Props) {
  const entityType = str(values["entity-type"]);
  const legacyType = entityType && !(MERCHANT_ENTITY_TYPES as readonly string[]).includes(entityType);
  const notIssued = bool(values["registration-notissued"]);

  return (
    <>
      <p className="lead">Confirm the legal entity details. Anything you already gave is filled in.</p>

      <label className="field" data-field="company-name">
        <span>Registered entity name</span>
        <input value={str(values["company-name"])} onChange={(e) => onChange("company-name", e.target.value)} />
        <FieldError id="company-name" errors={fieldErrors} />
      </label>

      <label className="field" data-field="entity-type">
        <span>Legal entity type</span>
        <select value={entityType} onChange={(e) => onChange("entity-type", e.target.value)}>
          <option value="">Select…</option>
          {MERCHANT_ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
          {legacyType && <option value={entityType}>{entityType} (needs scope review)</option>}
        </select>
        <FieldError id="entity-type" errors={fieldErrors} />
      </label>

      <div data-field="incorporation">
        <CountrySearchSelect
          id="merchant-entity-incorporation"
          label="Country / jurisdiction of incorporation"
          required
          value={str(values.incorporation)}
          onChange={(v) => onChange("incorporation", v)}
        />
        <FieldError id="incorporation" errors={fieldErrors} />
      </div>

      <label className="field" data-field="incorporation-date">
        <span>Incorporation date</span>
        <input
          type="date"
          value={str(values["incorporation-date"])}
          onChange={(e) => onChange("incorporation-date", e.target.value)}
        />
        <small className="hint">Registry lookup is unavailable, so please enter the date from the certificate.</small>
        <FieldError id="incorporation-date" errors={fieldErrors} />
      </label>

      {!notIssued && (
        <label className="field" data-field="registration">
          <span>Registration number or official identifier</span>
          <input value={str(values.registration)} onChange={(e) => onChange("registration", e.target.value)} />
          <FieldError id="registration" errors={fieldErrors} />
        </label>
      )}
      <label className="checkline" data-field="registration-notissued">
        <input
          type="checkbox"
          checked={notIssued}
          onChange={(e) => {
            onChange("registration-notissued", e.target.checked);
            if (e.target.checked) onChange("registration", "");
            else onChange("registration-exception-reason", "");
          }}
        />
        <span>No official identifier is issued for this entity</span>
      </label>
      {notIssued && (
        <label className="field" data-field="registration-exception-reason">
          <span>Explain the identifier exception</span>
          <textarea
            rows={2}
            value={str(values["registration-exception-reason"])}
            onChange={(e) => onChange("registration-exception-reason", e.target.value)}
          />
          <FieldError id="registration-exception-reason" errors={fieldErrors} />
        </label>
      )}
    </>
  );
}
