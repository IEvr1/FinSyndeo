"use client";

import { CountryMultiSelect } from "@/components/questionnaire/CountryMultiSelect";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { FieldError, RadioChoice, YES_NO, type FieldProps } from "@/components/questionnaire/financing/fields";
import {
  FINANCE_COVERAGE_TARGET,
  FINANCE_HOLDING_OPTIONS,
  FINANCE_OWNERSHIP_KEYS as O,
  isPartnershipForm,
} from "@/lib/questionnaire/financing-config";
import {
  entityHolders,
  financePersons,
  ownershipCoverage,
  percentagesApply,
  personNationalities,
  str,
  type FinanceEntityHolder,
  type FinancePerson,
} from "@/lib/questionnaire/financing-helpers";
import type { CountryPickers } from "@/lib/questionnaire/types";

type Props = FieldProps & { pickers: CountryPickers; onPickerChange: (id: string, list: string[]) => void };

function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * FN11–FN12: ownership adapted to the financing entity. Private companies use effective beneficial ownership (%);
 * partnerships and LLPs use partner/member interest wording, with fixed percentages only when interests are fixed and
 * otherwise a basis of control (no invented percentages). Only Is the entity part of a group? (with an optional group
 * name) survives from the old group questions: the same-institution and personal-account preferences are removed.
 */
export function FinancingOwnership({ values, pickers, onChange, onPickerChange, fieldErrors }: Props) {
  const entityType = str(values["entity-type"]);
  const partnership = isPartnershipForm(entityType);
  const pct = percentagesApply(values);
  const group = str(values.group);
  const corporate = str(values.corporate);
  const fixed = str(values[O.fixedInterests]);
  const holders = entityHolders(values);
  const persons = financePersons(values);
  const coverage = ownershipCoverage(persons);
  const holderNoun = partnership ? "partners or members" : "shareholders";

  const saveHolders = (next: FinanceEntityHolder[]) => onChange(O.entityHolders, JSON.stringify(next));
  const savePersons = (next: FinancePerson[]) => onChange(O.persons, JSON.stringify(next));
  const patchPerson = (id: string, patch: Partial<FinancePerson>) =>
    savePersons(persons.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  return (
    <>
      <p className="hint mb-4">
        {partnership
          ? "For partnerships and LLPs, name the natural persons who hold or control the entity. Use percentages only where fixed interests describe the structure; otherwise describe the basis of control."
          : "Record the natural persons who ultimately own or control the applicant. An entity shareholder is not itself the natural-person owner. No identity documents are requested at this stage."}
      </p>

      <section className="panel" data-field="group">
        <h2 className="mt-0">Group information</h2>
        <RadioChoice
          name="group"
          legend="Is the entity part of a group?"
          value={group}
          options={YES_NO}
          error={fieldErrors?.group}
          onChange={(v) => {
            onChange("group", v);
            if (v !== "Yes") onChange("group-name", "");
          }}
        />
        {group === "Yes" && (
          <label className="field" data-field="group-name">
            <span>Group name (optional)</span>
            <input value={str(values["group-name"])} onChange={(e) => onChange("group-name", e.target.value)} />
          </label>
        )}
      </section>

      {partnership && (
        <section className="panel" data-field={O.fixedInterests}>
          <RadioChoice
            name={O.fixedInterests}
            legend="Do partners or members hold fixed interests (for example fixed percentages)?"
            value={fixed}
            options={YES_NO}
            error={fieldErrors?.[O.fixedInterests]}
            onChange={(v) => onChange(O.fixedInterests, v)}
            helper="If interests are not fixed, describe each person's basis of control instead of percentages."
          />
        </section>
      )}

      <section className="panel">
        <h2 className="mt-0">{partnership ? "Partners and members" : "Shareholders"}</h2>
        <RadioChoice
          name="corporate"
          legend={`Are any ${holderNoun} legal entities?`}
          value={corporate}
          options={YES_NO}
          error={fieldErrors?.corporate}
          onChange={(v) => onChange("corporate", v)}
        />
        {corporate === "Yes" && (
          <div data-field={O.entityHolders}>
            <p className="hint">Identify the natural persons behind each entity holding in the section below.</p>
            {holders.map((row, idx) => (
              <div key={row.id} className="panel nested-panel mb-3">
                <div className="flex justify-between items-center gap-3 mb-2">
                  <h3 className="mt-0 mb-0">Entity {idx + 1}</h3>
                  <button type="button" className="mini" onClick={() => saveHolders(holders.filter((r) => r.id !== row.id))}>
                    Remove
                  </button>
                </div>
                <label className="field" data-field={`finance-holder-${row.id}-name`}>
                  <span>Legal name</span>
                  <input
                    value={row.legalName ?? ""}
                    onChange={(e) => saveHolders(holders.map((r) => (r.id === row.id ? { ...r, legalName: e.target.value } : r)))}
                  />
                  <FieldError id={`finance-holder-${row.id}-name`} errors={fieldErrors} />
                </label>
                <div data-field={`finance-holder-${row.id}-jurisdiction`}>
                  <CountrySearchSelect
                    id={`finance-holder-j-${row.id}`}
                    label="Incorporation country"
                    required
                    value={row.jurisdiction ?? ""}
                    onChange={(v) => saveHolders(holders.map((r) => (r.id === row.id ? { ...r, jurisdiction: v } : r)))}
                  />
                  <FieldError id={`finance-holder-${row.id}-jurisdiction`} errors={fieldErrors} />
                </div>
                {pct && (
                  <label className="field" data-field={`finance-holder-${row.id}-interest`}>
                    <span>{partnership ? "Partner / member interest (%)" : "Shareholding in the applicant company (%)"}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.01}
                      value={row.interest ?? ""}
                      onChange={(e) => saveHolders(holders.map((r) => (r.id === row.id ? { ...r, interest: e.target.value } : r)))}
                    />
                    <FieldError id={`finance-holder-${row.id}-interest`} errors={fieldErrors} />
                  </label>
                )}
              </div>
            ))}
            <button
              type="button"
              className="btn mb-2"
              onClick={() => saveHolders([...holders, { id: newId("holder"), legalName: "", jurisdiction: "", interest: "" }])}
            >
              Add legal entity
            </button>
            <FieldError id={O.entityHolders} errors={fieldErrors} />
          </div>
        )}
      </section>

      <section className="panel" data-field={O.persons}>
        <h2 className="mt-0">{pct ? (partnership ? "Partners and members (natural persons)" : "Beneficial owners") : "Persons with control"}</h2>
        {pct && !partnership && (
          <p className="hint mb-3">
            Initial assessment coverage of {FINANCE_COVERAGE_TARGET}%–100% is expected, without counting intermediary
            shareholdings twice.
          </p>
        )}
        {persons.map((p, idx) => {
          const natKey = `finance-person-nat-${p.id}`;
          const nats = personNationalities(p, pickers);
          return (
            <div key={p.id} className="panel nested-panel mb-3">
              <div className="flex justify-between items-center gap-3 mb-2">
                <h3 className="mt-0 mb-0">Person {idx + 1}</h3>
                <button type="button" className="mini" onClick={() => savePersons(persons.filter((x) => x.id !== p.id))}>
                  Remove
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="field" data-field={`finance-person-${p.id}-name`}>
                  <span>Full name</span>
                  <input value={p.fullName ?? ""} onChange={(e) => patchPerson(p.id, { fullName: e.target.value })} />
                  <FieldError id={`finance-person-${p.id}-name`} errors={fieldErrors} />
                </label>
                <label className="field" data-field={`finance-person-${p.id}-dob`}>
                  <span>Date of birth</span>
                  <input type="date" value={p.dob ?? ""} onChange={(e) => patchPerson(p.id, { dob: e.target.value })} />
                  <FieldError id={`finance-person-${p.id}-dob`} errors={fieldErrors} />
                </label>
                {pct ? (
                  <label className="field" data-field={`finance-person-${p.id}-pct`}>
                    <span>
                      {partnership
                        ? "Effective partner / member interest (%)"
                        : "Effective beneficial ownership of the applicant (%)"}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.01}
                      value={p.ownership ?? ""}
                      onChange={(e) => patchPerson(p.id, { ownership: e.target.value })}
                    />
                    <FieldError id={`finance-person-${p.id}-pct`} errors={fieldErrors} />
                  </label>
                ) : (
                  <label className="field" data-field={`finance-person-${p.id}-basis`}>
                    <span>Basis of control</span>
                    <input
                      value={p.basis ?? ""}
                      placeholder="e.g. managing partner, decision-maker"
                      onChange={(e) => patchPerson(p.id, { basis: e.target.value })}
                    />
                    <FieldError id={`finance-person-${p.id}-basis`} errors={fieldErrors} />
                  </label>
                )}
                <fieldset className="field" data-field={`finance-person-${p.id}-holding`}>
                  <legend className="field-label">Held</legend>
                  <div className="flex gap-5">
                    {FINANCE_HOLDING_OPTIONS.map((o) => (
                      <label key={o} className="checkline">
                        <input
                          type="radio"
                          name={`holding-${p.id}`}
                          checked={p.holding === o}
                          onChange={() => patchPerson(p.id, { holding: o, chain: o === "Directly" ? "" : p.chain })}
                        />
                        <span>{o}</span>
                      </label>
                    ))}
                  </div>
                  <FieldError id={`finance-person-${p.id}-holding`} errors={fieldErrors} />
                </fieldset>
              </div>
              {p.holding === "Indirectly" && (
                <label className="field">
                  <span>Intermediary, nominee or trustee details (optional)</span>
                  <textarea rows={2} value={p.chain ?? ""} onChange={(e) => patchPerson(p.id, { chain: e.target.value })} />
                </label>
              )}
              <div data-field={`finance-person-${p.id}-nat`}>
                <CountryMultiSelect
                  id={natKey}
                  label="Nationality or nationalities"
                  required
                  value={nats}
                  onChange={(next) => {
                    onPickerChange(natKey, next);
                    patchPerson(p.id, { nationalities: next });
                  }}
                />
                <FieldError id={`finance-person-${p.id}-nat`} errors={fieldErrors} />
              </div>
              <div data-field={`finance-person-${p.id}-res`}>
                <CountrySearchSelect
                  id={`finance-person-res-${p.id}`}
                  label="Country of residence"
                  required
                  value={p.residence ?? ""}
                  onChange={(v) => patchPerson(p.id, { residence: v })}
                />
                {nats.length === 1 && (
                  <button type="button" className="link-btn" onClick={() => patchPerson(p.id, { residence: nats[0] })}>
                    Same as nationality ({nats[0]})
                  </button>
                )}
                <FieldError id={`finance-person-${p.id}-res`} errors={fieldErrors} />
              </div>
            </div>
          );
        })}
        <button
          type="button"
          className="btn mb-2"
          onClick={() =>
            savePersons([
              ...persons,
              { id: newId("person"), fullName: "", dob: "", ownership: "", holding: "", chain: "", basis: "", nationalities: [], residence: "" },
            ])
          }
        >
          Add person
        </button>
        {pct && (
          <p className="hint mb-3">
            Current coverage toward {FINANCE_COVERAGE_TARGET}%: {coverage.toFixed(2)}%
          </p>
        )}
        <FieldError id={O.persons} errors={fieldErrors} />
        {pct && persons.length > 0 && coverage < FINANCE_COVERAGE_TARGET && (
          <label className="field" data-field="ownership-clarification">
            <span>Unconfirmed ownership or control structure (for SOPHIMA review)</span>
            <textarea
              rows={3}
              value={str(values["ownership-clarification"])}
              onChange={(e) => onChange("ownership-clarification", e.target.value)}
              placeholder="Describe the structure instead of estimating percentages"
            />
            <FieldError id="ownership-clarification" errors={fieldErrors} />
          </label>
        )}
      </section>
    </>
  );
}
