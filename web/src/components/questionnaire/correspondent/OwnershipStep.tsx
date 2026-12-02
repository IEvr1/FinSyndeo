"use client";

import { CountryMultiSelect } from "@/components/questionnaire/CountryMultiSelect";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { FieldError, SelectField, TextField } from "@/components/questionnaire/legal-entity-bank/fields";
import {
  CO_NON_SHARE_ROLES,
  CO_OWNERSHIP_MODELS,
  CO_OWNERSHIP_MODEL_KEY,
  CO_UBO_COVERAGE_TARGET,
  newId,
  ownershipModel,
  parseJsonList,
  percentageBranch,
  type CoCorporateShareholder,
  type CoUbo,
} from "@/lib/questionnaire/correspondent-config";
import { uboCoveragePct } from "@/lib/questionnaire/validate-correspondent";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
};

const PREFERENCE_OPTIONS = ["No", "Must-have", "Good to have"];

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * CR06 — Ownership & control. Corporate shareholders look through to natural-person UBOs (company percentages are never
 * added to natural-person coverage). Direct UBOs need no intermediary field. Listed PLCs use exchange + ticker;
 * partnerships use partner-interest wording; associations, foundations, trusts and other non-share forms use actual
 * control roles. The 75% convention applies only on the percentage branches and never forces invented owners.
 */
export function OwnershipStep({ values, onChange, fieldErrors }: Props) {
  const model = ownershipModel(values);
  const pct = percentageBranch(values);
  const corp = String(values.corporate ?? "");
  const group = String(values.group ?? "");
  const corps = parseJsonList<CoCorporateShareholder>(values["co-corporate-shareholders"]);
  const ubos = parseJsonList<CoUbo>(values["co-ubos"]);
  const total = uboCoveragePct(ubos);
  const partner = model === "partnership";

  function saveCorps(next: CoCorporateShareholder[]) {
    onChange("co-corporate-shareholders", JSON.stringify(next));
  }
  function saveUbos(next: CoUbo[]) {
    onChange("co-ubos", JSON.stringify(next));
  }
  function patchUbo(id: string, patch: Partial<CoUbo>) {
    saveUbos(ubos.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  }

  return (
    <>
      <SelectField
        id={CO_OWNERSHIP_MODEL_KEY}
        label="How is the applicant owned and controlled?"
        value={values[CO_OWNERSHIP_MODEL_KEY]}
        options={CO_OWNERSHIP_MODELS.map((m) => ({ value: m.id, label: m.label }))}
        onChange={(v) => onChange(CO_OWNERSHIP_MODEL_KEY, v)}
        errors={fieldErrors}
      />

      {model === "listed" && (
        <div className="panel nested-panel mt-3">
          <h3 className="mt-0">Listing</h3>
          <p className="text-sm text-[var(--muted)]">
            A listed company uses verified listing identity for the initial intake; further control evidence is requested where necessary.
          </p>
          <TextField id="co-listing-exchange" label="Stock exchange" value={values["co-listing-exchange"]} onChange={(v) => onChange("co-listing-exchange", v)} errors={fieldErrors} />
          <TextField id="co-listing-ticker" label="Ticker or listing reference" value={values["co-listing-ticker"]} onChange={(v) => onChange("co-listing-ticker", v)} errors={fieldErrors} />
          <TextField id="co-listing-url" label="Listing page URL (optional)" type="url" placeholder="https://" value={values["co-listing-url"]} onChange={(v) => onChange("co-listing-url", v)} errors={fieldErrors} />
        </div>
      )}

      {pct && (
        <>
          <SelectField
            id="corporate"
            label="Are any shareholders legal entities?"
            value={corp}
            options={["Yes", "No"]}
            onChange={(v) => {
              onChange("corporate", v);
              // No deactivates the rows (kept only as inactive history, never validated or exported).
            }}
            errors={fieldErrors}
          />
          {corp === "Yes" && (
            <div data-field="co-corporate-shareholders">
              <p className="text-sm text-[var(--muted)] mb-2">
                Add each corporate shareholder. We look through to natural-person owners below; company percentages are not added to
                natural-person coverage.
              </p>
              {corps.map((row, idx) => (
                <div key={row.id} className="panel nested-panel mb-3">
                  <div className="flex justify-between items-center gap-3 mb-2">
                    <h3 className="mt-0 mb-0">Corporate shareholder {idx + 1}</h3>
                    <button type="button" className="mini" onClick={() => saveCorps(corps.filter((r) => r.id !== row.id))}>
                      Remove
                    </button>
                  </div>
                  <TextField
                    id={`co-corp-${row.id}-name`}
                    label="Shareholder legal name"
                    value={row.name}
                    onChange={(v) => saveCorps(corps.map((r) => (r.id === row.id ? { ...r, name: v } : r)))}
                    errors={fieldErrors}
                  />
                  <div data-field={`co-corp-${row.id}-jurisdiction`}>
                    <CountrySearchSelect
                      id={`co-corp-j-${row.id}`}
                      label="Country of incorporation"
                      required
                      value={row.jurisdiction}
                      onChange={(v) => saveCorps(corps.map((r) => (r.id === row.id ? { ...r, jurisdiction: v } : r)))}
                    />
                    <FieldError id={`co-corp-${row.id}-jurisdiction`} errors={fieldErrors} />
                  </div>
                  <label className="field" data-field={`co-corp-${row.id}-pct`}>
                    <span>Shareholding in the applicant company (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.01}
                      value={row.shareholding}
                      onChange={(e) => saveCorps(corps.map((r) => (r.id === row.id ? { ...r, shareholding: e.target.value } : r)))}
                    />
                    <FieldError id={`co-corp-${row.id}-pct`} errors={fieldErrors} />
                  </label>
                </div>
              ))}
              <button
                type="button"
                className="btn mb-2"
                onClick={() => saveCorps([...corps, { id: newId("corp"), name: "", jurisdiction: "", shareholding: "" }])}
              >
                Add corporate shareholder
              </button>
              <FieldError id="co-corporate-shareholders" errors={fieldErrors} />
            </div>
          )}
        </>
      )}

      {model !== "listed" && (
        <>
          <h3>{model === "non_share" ? "People with ultimate control" : partner ? "Partners and ultimate beneficial owners" : "Ultimate beneficial owners"}</h3>
          <p className="text-sm text-[var(--muted)] mb-3">
            {model === "non_share"
              ? "Use the actual governance, trustee or other control roles and the natural persons who hold them. Percentages are not used."
              : partner
                ? "A UBO is a natural person. Use the partner-interest wording: enter each partner’s beneficial interest in the applicant."
                : `A UBO is a natural person, not a shareholder company. Aim for at least ${CO_UBO_COVERAGE_TARGET}% coverage; this is a questionnaire target, not a statutory KYC threshold.`}{" "}
            Names and dates of birth are stored securely and used for the manual review.
          </p>
          {ubos.map((ubo, idx) => {
            const id = `co-ubo-${ubo.id}`;
            const nats = ubo.nationalities ?? [];
            const singleNat = nats.length === 1 ? nats[0] : "";
            return (
              <div key={ubo.id} className="panel nested-panel mb-3" data-field={id}>
                <div className="flex justify-between items-center gap-3 mb-2">
                  <h3 className="mt-0 mb-0">{model === "non_share" ? "Control person" : "Beneficial owner"} {idx + 1}</h3>
                  <button type="button" className="mini" onClick={() => saveUbos(ubos.filter((u) => u.id !== ubo.id))}>
                    Remove
                  </button>
                </div>
                {model === "non_share" && (
                  <SelectField
                    id={`${id}-role`}
                    label="Control role"
                    value={ubo.role}
                    options={CO_NON_SHARE_ROLES}
                    onChange={(v) => patchUbo(ubo.id, { role: v })}
                    errors={fieldErrors}
                  />
                )}
                <TextField id={`${id}-name`} label="Full name" value={ubo.fullName} onChange={(v) => patchUbo(ubo.id, { fullName: v })} errors={fieldErrors} />
                <TextField
                  id={`${id}-dob`}
                  label="Date of birth"
                  type="date"
                  max={today()}
                  value={ubo.dob}
                  onChange={(v) => patchUbo(ubo.id, { dob: v })}
                  errors={fieldErrors}
                />
                {model !== "non_share" && (
                  <>
                    <label className="field" data-field={`${id}-pct`}>
                      <span>{partner ? "Beneficial interest in the applicant (%)" : "Beneficial ownership of the applicant company (%)"}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.01}
                        value={ubo.ownership}
                        onChange={(e) => patchUbo(ubo.id, { ownership: e.target.value })}
                      />
                      <FieldError id={`${id}-pct`} errors={fieldErrors} />
                    </label>
                    <fieldset className="field" data-field={`${id}-mode`}>
                      <legend className="field-label">How is this ownership held?</legend>
                      <div className="flex gap-4">
                        {(["Directly", "Indirectly"] as const).map((m) => (
                          <label key={m} className="checkline">
                            <input type="radio" name={`${id}-mode`} checked={ubo.mode === m} onChange={() => patchUbo(ubo.id, { mode: m })} />
                            <span>{m}</span>
                          </label>
                        ))}
                      </div>
                      <FieldError id={`${id}-mode`} errors={fieldErrors} />
                    </fieldset>
                    {ubo.mode === "Indirectly" && (
                      <label className="field" data-field={`${id}-intermediary`}>
                        <span>Intermediary company, nominee or trustee details (optional)</span>
                        <textarea rows={2} value={ubo.intermediary ?? ""} onChange={(e) => patchUbo(ubo.id, { intermediary: e.target.value })} />
                      </label>
                    )}
                  </>
                )}
                <div data-field={`${id}-nat`}>
                  <CountryMultiSelect
                    id={`co-ubo-nat-${ubo.id}`}
                    label="Nationality / nationalities"
                    required
                    value={nats}
                    onChange={(next) =>
                      patchUbo(ubo.id, {
                        nationalities: next,
                        residence: ubo.sameAsNationality && next.length === 1 ? next[0] : ubo.residence,
                      })
                    }
                  />
                  <FieldError id={`${id}-nat`} errors={fieldErrors} />
                </div>
                {singleNat && (
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={ubo.sameAsNationality && ubo.residence === singleNat}
                      onChange={(e) =>
                        patchUbo(ubo.id, { sameAsNationality: e.target.checked, residence: e.target.checked ? singleNat : ubo.residence })
                      }
                    />
                    <span>Country of residence is the same as nationality</span>
                  </label>
                )}
                <div data-field={`${id}-res`}>
                  <CountrySearchSelect
                    id={`co-ubo-res-${ubo.id}`}
                    label="Country of residence"
                    required
                    value={ubo.residence}
                    onChange={(v) => patchUbo(ubo.id, { residence: v, sameAsNationality: singleNat !== "" && v === singleNat })}
                  />
                  <FieldError id={`${id}-res`} errors={fieldErrors} />
                </div>
              </div>
            );
          })}
          <button
            type="button"
            className="btn mb-2"
            onClick={() =>
              saveUbos([
                ...ubos,
                { id: newId("ubo"), fullName: "", dob: "", ownership: "", mode: "", intermediary: "", nationalities: [], residence: "", sameAsNationality: false, role: "" },
              ])
            }
          >
            Add beneficial owner
          </button>
          {model !== "non_share" && <p className="text-sm text-[var(--muted)] mb-3">Current natural-person coverage: {total.toFixed(2)}%</p>}
          <FieldError id="co-ubos" errors={fieldErrors} />
        </>
      )}

      {(model !== "listed" && (model === "non_share" || total < CO_UBO_COVERAGE_TARGET)) && (
        <label className="field" data-field="ownership-clarification">
          <span>
            {model === "non_share"
              ? "Ownership or control description (required if no control persons are listed)"
              : `Ownership or control clarification (required if coverage is below ${CO_UBO_COVERAGE_TARGET}%)`}
          </span>
          <textarea
            rows={3}
            value={String(values["ownership-clarification"] ?? "")}
            onChange={(e) => onChange("ownership-clarification", e.target.value)}
            placeholder="Explain remaining ownership, control without ownership, or why the target cannot be met"
          />
          <FieldError id="ownership-clarification" errors={fieldErrors} />
        </label>
      )}

      <SelectField
        id="group"
        label="Is your company part of a group?"
        value={group}
        options={["Yes", "No"]}
        onChange={(v) => onChange("group", v)}
        errors={fieldErrors}
      />
      {group === "Yes" && (
        <>
          <TextField id="group-name" label="Group name (optional)" value={values["group-name"]} onChange={(v) => onChange("group-name", v)} errors={fieldErrors} />
          <SelectField
            id="group-same-institution"
            label="Do you want the same institution to serve other group companies? (optional)"
            value={values["group-same-institution"]}
            options={PREFERENCE_OPTIONS}
            onChange={(v) => onChange("group-same-institution", v)}
            errors={fieldErrors}
          />
          {pct && (
            <SelectField
              id="group-ubo-personal"
              label="Do you want the same institution to offer a personal account to a beneficial owner? (optional)"
              value={values["group-ubo-personal"]}
              options={PREFERENCE_OPTIONS}
              onChange={(v) => onChange("group-ubo-personal", v)}
              errors={fieldErrors}
            />
          )}
          <p className="hint">A separate account request is not treated as a verified additional match.</p>
        </>
      )}
    </>
  );
}
