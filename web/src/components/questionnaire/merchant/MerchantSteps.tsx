"use client";

import { useState } from "react";
import { CountryMultiSelect } from "@/components/questionnaire/CountryMultiSelect";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { ChannelsStep } from "@/components/questionnaire/merchant/ChannelsStep";
import { HistoryStep } from "@/components/questionnaire/merchant/HistoryStep";
import { MarketSchedule } from "@/components/questionnaire/merchant/MarketSchedule";
import { SettlementStep } from "@/components/questionnaire/merchant/SettlementStep";
import { MerchantContactStep } from "@/components/questionnaire/merchant/MerchantContactStep";
import { MerchantEntityStep } from "@/components/questionnaire/merchant/MerchantEntityStep";
import { MerchantQuickCheck } from "@/components/questionnaire/merchant/MerchantQuickCheck";
import { IndustryMultiSelect } from "@/components/questionnaire/merchant/IndustryMultiSelect";
import { FieldError } from "@/components/questionnaire/private-banking/shared";
import { EU } from "@/lib/provider-apply/config";
import {
  MERCHANT_EU_AGENT_INCLUDE_LABEL,
  MERCHANT_EU_AGENT_KEYS as EA,
  MERCHANT_EU_AGENT_NOTICE,
  MERCHANT_EU_AGENT_QUESTION,
  MERCHANT_LICENCE_ANSWERS,
  MERCHANT_OFFICE_STATUS,
  MERCHANT_QC_KEYS,
  MERCHANT_QC_PICKER,
  MERCHANT_STEP,
  MERCHANT_UBO_DIRECT_OPTIONS,
  MERCHANT_UBO_KEYS,
  MERCHANT_WEBSITE_STATUS,
} from "@/lib/questionnaire/merchant-config";
import {
  euAgentState,
  isValidUrl,
  licenceState,
  merchantIndustryIds,
  str,
} from "@/lib/questionnaire/merchant-helpers";
import { UBO_COVERAGE_TARGET, uboCoverage, isMerchantRoute } from "@/lib/questionnaire/validate-merchant";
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

function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseJsonList<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as T[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function isAssociation(entityType: string): boolean {
  return /^association$/i.test(entityType.trim());
}

/* ─── MC03 Business activity ────────────────────────────────────────────── */

type ReviewResponse = {
  review?: { status: string; sourceUrl: string; retrievedAt: string; summary: string; warnings: string[] };
  error?: string;
};

function BusinessActivityStep({ values, pickers, onChange, onPickerChange, fieldErrors }: Omit<Props, "step">) {
  const websiteStatus = str(values["website-status"] || values["merchant-website-status"]);
  const offices = str(values.offices || values["office-status"] || values["merchant-office-status"]);
  const ids = merchantIndustryIds(values, pickers);
  const lic = licenceState(values, ids);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [offered, setOffered] = useState("");

  async function reviewWebsite() {
    const url = str(values.website);
    if (!isValidUrl(url)) {
      setNote("Enter the company website first (starting with https://).");
      return;
    }
    setBusy(true);
    setNote("");
    setOffered("");
    try {
      const res = await fetch("/api/public/website-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await res.json()) as ReviewResponse;
      const r = data.review;
      if (!res.ok || !r) {
        setNote(data.error ?? "The website could not be reviewed. Please write the description yourself.");
        return;
      }
      // Source, time and status stay internal; nothing is shown as a second description.
      onChange(
        MERCHANT_QC_KEYS.extractMeta,
        JSON.stringify({ url: r.sourceUrl, retrievedAt: r.retrievedAt, status: r.status, source: "website_extracted", summary: r.summary })
      );
      onChange(MERCHANT_QC_KEYS.websiteReviewed, true);
      if (r.status !== "retrieved" || !r.summary) {
        setNote(
          "The website did not give enough reliable information. Please write a meaningful description of the business yourself."
        );
        return;
      }
      let previous = "";
      try {
        previous = (JSON.parse(str(values[MERCHANT_QC_KEYS.extractMeta]) || "{}") as { summary?: string }).summary ?? "";
      } catch {
        previous = "";
      }
      if (!str(values.activity) || str(values.activity) === previous) {
        onChange("activity", r.summary);
        setNote("The description was filled from the website. Please check, amend or expand it.");
      } else {
        setOffered(r.summary);
        setNote("Your edited description was kept.");
      }
    } catch {
      setNote("The website could not be reviewed. Please write the description yourself.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="lead">Business activity</p>

      <fieldset className="field" data-field="website-status">
        <legend className="field-label">Company website</legend>
        {MERCHANT_WEBSITE_STATUS.map((s) => (
          <label key={s.value} className="checkline" style={{ marginBottom: "0.5rem" }}>
            <input
              type="radio"
              name="website-status"
              checked={websiteStatus === s.value}
              onChange={() => {
                onChange("website-status", s.value);
                onChange("merchant-website-status", s.value);
                if (s.value !== "available") {
                  // Never reuse a hidden old URL after the website status changes.
                  onChange("checkout-same-as-website", false);
                  onChange(MERCHANT_QC_KEYS.websiteReviewed, false);
                } else {
                  onChange("website-reason", "");
                }
              }}
            />
            <span>{s.label}</span>
          </label>
        ))}
      </fieldset>
      <FieldError id="website-status" errors={fieldErrors} />

      {websiteStatus === "available" && (
        <>
          <label className="field" data-field="website">
            <span>Website URL</span>
            <input
              type="url"
              value={str(values.website)}
              onChange={(e) => {
                onChange("website", e.target.value);
                onChange("checkout-same-as-website", false);
                onChange(MERCHANT_QC_KEYS.websiteReviewed, false);
              }}
              placeholder="https://"
            />
          </label>
          <FieldError id="website" errors={fieldErrors} />
          <button type="button" className="btn mb-3" disabled={busy} onClick={() => void reviewWebsite()}>
            {busy ? "Reviewing…" : "Review website information"}
          </button>
        </>
      )}

      {(websiteStatus === "under_development" || websiteStatus === "not_applicable") && (
        <>
          <label className="field" data-field="website-reason">
            <span>Brief reason</span>
            <textarea
              rows={2}
              value={str(values["website-reason"] || values["website-unavailable-reason"])}
              onChange={(e) => {
                onChange("website-reason", e.target.value);
                onChange("website-unavailable-reason", e.target.value);
              }}
            />
          </label>
          <FieldError id="website-reason" errors={fieldErrors} />
        </>
      )}

      <IndustryMultiSelect
        id={MERCHANT_QC_PICKER.industries}
        label="Industries"
        hint="Select every activity that applies."
        value={ids}
        onChange={(next) => onPickerChange(MERCHANT_QC_PICKER.industries, next)}
        error={fieldErrors?.[MERCHANT_QC_PICKER.industries]}
      />

      {/* One editable description: the only visible business description (MC03.2). */}
      <label className="field" data-field="activity">
        <span>Business activity description</span>
        <textarea
          rows={5}
          value={str(values.activity)}
          onChange={(e) => onChange("activity", e.target.value)}
          placeholder="Products or services, customers, how revenue is earned and how the business operates."
        />
        <small className="hint">A short factual summary of 2–5 sentences. You can amend or expand it.</small>
      </label>
      <FieldError id="activity" errors={fieldErrors} />
      {note && <p className="hint">{note}</p>}
      {offered && (
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            onChange("activity", offered);
            setOffered("");
          }}
        >
          Replace my text with the website summary
        </button>
      )}

      {lic.asksRequirement && (
        <fieldset className="field" data-field="licence">
          <legend className="field-label">Is a licence or authorisation required for this activity?</legend>
          {MERCHANT_LICENCE_ANSWERS.map((a) => (
            <label key={a.value} className="checkline" style={{ marginBottom: "0.5rem" }}>
              <input type="radio" name="licence" checked={str(values.licence) === a.value} onChange={() => onChange("licence", a.value)} />
              <span>{a.label}</span>
            </label>
          ))}
          <FieldError id="licence" errors={fieldErrors} />
        </fieldset>
      )}
      {(lic.needsDetails || (lic.mode === "required" && lic.clarification)) && (
        <div className="panel">
          <h3 className="mt-0">Licence or authorisation details</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {lic.needsDetails && (
              <>
                <label className="field" data-field="licence-name">
                  <span>Licence / authorisation name</span>
                  <input value={str(values["licence-name"])} onChange={(e) => onChange("licence-name", e.target.value)} />
                  <FieldError id="licence-name" errors={fieldErrors} />
                </label>
                <label className="field" data-field="licence-number">
                  <span>Licence number / reference</span>
                  <input value={str(values["licence-number"])} onChange={(e) => onChange("licence-number", e.target.value)} />
                  <FieldError id="licence-number" errors={fieldErrors} />
                </label>
                <label className="field" data-field="licence-authority">
                  <span>Regulator</span>
                  <input value={str(values["licence-authority"])} onChange={(e) => onChange("licence-authority", e.target.value)} />
                  <FieldError id="licence-authority" errors={fieldErrors} />
                </label>
                <label className="field" data-field="licence-jurisdiction">
                  <span>Licence jurisdiction</span>
                  <input
                    value={str(values["licence-jurisdiction"])}
                    onChange={(e) => onChange("licence-jurisdiction", e.target.value)}
                  />
                  <FieldError id="licence-jurisdiction" errors={fieldErrors} />
                </label>
              </>
            )}
          </div>
          {lic.needsDetails && (
            <>
              <label className="checkline">
                <input
                  type="checkbox"
                  checked={values["licence-holder-different"] === true}
                  onChange={(e) => onChange("licence-holder-different", e.target.checked)}
                />
                <span>The licence is held by a different legal entity</span>
              </label>
              {values["licence-holder-different"] === true && (
                <label className="field" data-field="licence-holder">
                  <span>Actual licence holder (legal name)</span>
                  <input value={str(values["licence-holder"])} onChange={(e) => onChange("licence-holder", e.target.value)} />
                  <FieldError id="licence-holder" errors={fieldErrors} />
                </label>
              )}
            </>
          )}
          {lic.mode === "required" && (
            <label className="checkline">
              <input
                type="checkbox"
                checked={values["licence-unresolved"] === true}
                onChange={(e) => onChange("licence-unresolved", e.target.checked)}
              />
              <span>The licence details are not yet available (goes to clarification)</span>
            </label>
          )}
          <p className="hint">Permissions are verified separately; a statement here or on a website is not treated as verified.</p>
        </div>
      )}

      <fieldset className="field" data-field="offices">
        <legend className="field-label">Offices</legend>
        {MERCHANT_OFFICE_STATUS.map((o) => (
          <label key={o.value} className="checkline" style={{ marginBottom: "0.5rem" }}>
            <input
              type="radio"
              name="offices"
              checked={offices === o.value}
              onChange={() => {
                onChange("offices", o.value);
                onChange("office-status", o.value);
                onChange("merchant-office-status", o.value);
              }}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </fieldset>
      <FieldError id="offices" errors={fieldErrors} />

      {offices === "other_countries" && (
        <div data-field="operating-countries">
          <CountryMultiSelect
            id="operating-countries"
            label="Other operating countries"
            required
            value={pickers["operating-countries"] ?? pickers["office-countries"] ?? []}
            onChange={(next) => {
              onPickerChange("operating-countries", next);
              onPickerChange("office-countries", next);
            }}
          />
          <FieldError id="operating-countries" errors={fieldErrors} />
        </div>
      )}

      <label className="field" data-field="employees">
        <span>Number of employees</span>
        <input
          value={str(values.employees)}
          onChange={(e) => onChange("employees", e.target.value)}
          placeholder="e.g. 12 or 1–5"
        />
      </label>
      <FieldError id="employees" errors={fieldErrors} />
    </>
  );
}

/* ─── MC09 / MC10 Ownership, group, EU payment agent ───────────────────── */

type CorpRow = { id: string; legalName?: string; jurisdiction: string; shareholding: string };
type UboRow = {
  id: string;
  fullName?: string;
  dob?: string;
  ownership: string;
  holding?: string;
  chain?: string;
  nationalities?: string[];
  residence?: string;
};
type RoleRow = {
  id: string;
  role?: string;
  fullName?: string;
  dob?: string;
  nationalities?: string[];
  residence?: string;
};

function OwnershipStep({ values, pickers, onChange, onPickerChange, fieldErrors }: Omit<Props, "step">) {
  const entityType = str(values["entity-type"]);
  const association = isAssociation(entityType);
  const privateCo = !association && Boolean(entityType);
  const corp = str(values.corporate);
  const group = str(values.group);
  const ids = merchantIndustryIds(values, pickers);
  const agent = euAgentState(values, ids);
  const agentAnswer = str(values[EA.question]);

  const corps = parseJsonList<CorpRow>(values[MERCHANT_UBO_KEYS.corporateShareholders] || values["co-corporate-shareholders"]);
  const ubos = parseJsonList<UboRow>(values[MERCHANT_UBO_KEYS.ubos] || values["co-ubos"]);
  const roles = parseJsonList<RoleRow>(values[MERCHANT_UBO_KEYS.roles]);

  const saveCorps = (next: CorpRow[]) => onChange(MERCHANT_UBO_KEYS.corporateShareholders, JSON.stringify(next));
  const saveUbos = (next: UboRow[]) => onChange(MERCHANT_UBO_KEYS.ubos, JSON.stringify(next));
  const saveRoles = (next: RoleRow[]) => onChange(MERCHANT_UBO_KEYS.roles, JSON.stringify(next));
  const coverage = uboCoverage(ubos);

  return (
    <>
      <p className="lead">Ownership and control</p>

      {/* Group information first (MC09.1) */}
      <section className="panel" data-field="group">
        <h2 className="mt-0">Group information</h2>
        <label className="field">
          <span>Is the entity part of a group?</span>
          <select
            value={group}
            onChange={(e) => {
              onChange("group", e.target.value);
              if (e.target.value !== "Yes") {
                onChange("group-name", "");
                onChange("group-same-institution", "");
              }
            }}
          >
            <option value="">Select…</option>
            <option value="Yes">Yes</option>
            <option value="No">No</option>
          </select>
        </label>
        <FieldError id="group" errors={fieldErrors} />
        {group === "Yes" && (
          <>
            <label className="field" data-field="group-name">
              <span>
                Group name <span className="optional">Optional</span>
              </span>
              <input value={str(values["group-name"])} onChange={(e) => onChange("group-name", e.target.value)} />
            </label>
            <label className="field" data-field="group-same-institution">
              <span>
                Would you like the same provider to serve other group companies?{" "}
                <span className="optional">Optional</span>
              </span>
              <select
                value={str(values["group-same-institution"])}
                onChange={(e) => onChange("group-same-institution", e.target.value)}
              >
                <option value="">No preference</option>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </label>
          </>
        )}

        {agent.applicable && (
          <fieldset className="field" data-field={EA.question}>
            <legend className="field-label">EU payment agent (subsidiary)</legend>
            <p className="hint mb-2">{MERCHANT_EU_AGENT_QUESTION}</p>
            {agent.needsLicenceClarification && (
              <p className="hint">The licence status is not yet confirmed; it needs clarification before a subsidiary option is assessed.</p>
            )}
            {(["No", "Yes"] as const).map((a) => (
              <label key={a} className="checkline">
                <input
                  type="radio"
                  name={EA.question}
                  checked={agentAnswer === a}
                  onChange={() => {
                    onChange(EA.question, a);
                    if (a === "No") {
                      // Changing to No clears the inclusion request and the subsidiary details.
                      onChange(EA.include, false);
                      onChange(EA.name, "");
                      onChange(EA.country, "");
                    }
                  }}
                />
                <span>{a}</span>
              </label>
            ))}
            <FieldError id={EA.question} errors={fieldErrors} />
            {agentAnswer === "Yes" && (
              <>
                <label className="field" data-field={EA.name}>
                  <span>EU subsidiary legal name</span>
                  <input value={str(values[EA.name])} onChange={(e) => onChange(EA.name, e.target.value)} />
                  <FieldError id={EA.name} errors={fieldErrors} />
                </label>
                <label className="field" data-field={EA.country}>
                  <span>EU subsidiary country</span>
                  <select value={str(values[EA.country])} onChange={(e) => onChange(EA.country, e.target.value)}>
                    <option value="">Select…</option>
                    {EU.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <FieldError id={EA.country} errors={fieldErrors} />
                </label>
                <p className="hint">{MERCHANT_EU_AGENT_NOTICE}</p>
                <label className="checkline">
                  <input
                    type="checkbox"
                    checked={values[EA.include] === true}
                    onChange={(e) => onChange(EA.include, e.target.checked)}
                  />
                  <span>{MERCHANT_EU_AGENT_INCLUDE_LABEL}</span>
                </label>
              </>
            )}
          </fieldset>
        )}
      </section>

      {privateCo && (
        <>
          <section className="panel">
            <h2 className="mt-0">Shareholders</h2>
            <label className="field" data-field="corporate">
              <span>Are any shareholders legal entities?</span>
              <select
                value={corp}
                onChange={(e) => {
                  onChange("corporate", e.target.value);
                  if (e.target.value !== "Yes") saveCorps([]);
                }}
              >
                <option value="">Select…</option>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </label>
            <FieldError id="corporate" errors={fieldErrors} />
            {corp === "Yes" && (
              <div data-field={MERCHANT_UBO_KEYS.corporateShareholders}>
                <p className="hint">An entity shareholder is not itself the natural-person beneficial owner.</p>
                {corps.map((row, idx) => (
                  <div key={row.id} className="panel nested-panel mb-3">
                    <div className="flex justify-between items-center gap-3 mb-2">
                      <h3 className="mt-0 mb-0">Shareholder entity {idx + 1}</h3>
                      <button type="button" className="mini" onClick={() => saveCorps(corps.filter((r) => r.id !== row.id))}>
                        Remove
                      </button>
                    </div>
                    <label className="field" data-field={`merchant-corp-${row.id}-name`}>
                      <span>Legal name</span>
                      <input
                        value={row.legalName ?? ""}
                        onChange={(e) => saveCorps(corps.map((r) => (r.id === row.id ? { ...r, legalName: e.target.value } : r)))}
                      />
                      <FieldError id={`merchant-corp-${row.id}-name`} errors={fieldErrors} />
                    </label>
                    <div data-field={`merchant-corp-${row.id}-jurisdiction`}>
                      <CountrySearchSelect
                        id={`merchant-corp-j-${row.id}`}
                        label="Incorporation country"
                        required
                        value={row.jurisdiction}
                        onChange={(v) => saveCorps(corps.map((r) => (r.id === row.id ? { ...r, jurisdiction: v } : r)))}
                      />
                      <FieldError id={`merchant-corp-${row.id}-jurisdiction`} errors={fieldErrors} />
                    </div>
                    <label className="field" data-field={`merchant-corp-${row.id}-pct`}>
                      <span>Shareholding in the applicant company (%)</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.01}
                        value={row.shareholding}
                        onChange={(e) => saveCorps(corps.map((r) => (r.id === row.id ? { ...r, shareholding: e.target.value } : r)))}
                      />
                      <FieldError id={`merchant-corp-${row.id}-pct`} errors={fieldErrors} />
                    </label>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn mb-2"
                  onClick={() => saveCorps([...corps, { id: newId("corp"), legalName: "", jurisdiction: "", shareholding: "" }])}
                >
                  Add shareholder entity
                </button>
                <FieldError id={MERCHANT_UBO_KEYS.corporateShareholders} errors={fieldErrors} />
              </div>
            )}
          </section>

          <section className="panel">
            <h2 className="mt-0">Beneficial owners</h2>
            <p className="hint mb-3">
              Natural persons who ultimately own or control the applicant. Initial assessment coverage of{" "}
              {UBO_COVERAGE_TARGET}%–100% is expected, without counting intermediary shareholdings twice.
            </p>
            {ubos.map((ubo, idx) => {
              const natKey = `merchant-ubo-nat-${ubo.id}`;
              const nats = pickers[natKey] ?? ubo.nationalities ?? [];
              return (
                <div key={ubo.id} className="panel nested-panel mb-3">
                  <div className="flex justify-between items-center gap-3 mb-2">
                    <h3 className="mt-0 mb-0">Beneficial owner {idx + 1}</h3>
                    <button type="button" className="mini" onClick={() => saveUbos(ubos.filter((u) => u.id !== ubo.id))}>
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <label className="field" data-field={`merchant-ubo-${ubo.id}-name`}>
                      <span>Full name</span>
                      <input
                        value={ubo.fullName ?? ""}
                        onChange={(e) => saveUbos(ubos.map((u) => (u.id === ubo.id ? { ...u, fullName: e.target.value } : u)))}
                      />
                      <FieldError id={`merchant-ubo-${ubo.id}-name`} errors={fieldErrors} />
                    </label>
                    <label className="field" data-field={`merchant-ubo-${ubo.id}-dob`}>
                      <span>Date of birth</span>
                      <input
                        type="date"
                        value={ubo.dob ?? ""}
                        onChange={(e) => saveUbos(ubos.map((u) => (u.id === ubo.id ? { ...u, dob: e.target.value } : u)))}
                      />
                      <FieldError id={`merchant-ubo-${ubo.id}-dob`} errors={fieldErrors} />
                    </label>
                    <label className="field" data-field={`merchant-ubo-${ubo.id}-pct`}>
                      <span>Effective beneficial ownership of the applicant (%)</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.01}
                        value={ubo.ownership}
                        onChange={(e) => saveUbos(ubos.map((u) => (u.id === ubo.id ? { ...u, ownership: e.target.value } : u)))}
                      />
                      <FieldError id={`merchant-ubo-${ubo.id}-pct`} errors={fieldErrors} />
                    </label>
                    <fieldset className="field" data-field={`merchant-ubo-${ubo.id}-holding`}>
                      <legend className="field-label">Held</legend>
                      <div className="flex gap-4">
                        {MERCHANT_UBO_DIRECT_OPTIONS.map((o) => (
                          <label key={o} className="checkline">
                            <input
                              type="radio"
                              name={`holding-${ubo.id}`}
                              checked={ubo.holding === o}
                              onChange={() =>
                                saveUbos(ubos.map((u) => (u.id === ubo.id ? { ...u, holding: o, chain: o === "Directly" ? "" : u.chain } : u)))
                              }
                            />
                            <span>{o}</span>
                          </label>
                        ))}
                      </div>
                      <FieldError id={`merchant-ubo-${ubo.id}-holding`} errors={fieldErrors} />
                    </fieldset>
                  </div>
                  {ubo.holding === "Indirectly" && (
                    <label className="field">
                      <span>
                        Chain details <span className="optional">Optional</span>
                      </span>
                      <textarea
                        rows={2}
                        value={ubo.chain ?? ""}
                        onChange={(e) => saveUbos(ubos.map((u) => (u.id === ubo.id ? { ...u, chain: e.target.value } : u)))}
                      />
                    </label>
                  )}
                  <div data-field={`merchant-ubo-${ubo.id}-nat`}>
                    <CountryMultiSelect
                      id={natKey}
                      label="Nationality or nationalities"
                      required
                      value={nats}
                      onChange={(next) => {
                        onPickerChange(natKey, next);
                        saveUbos(ubos.map((u) => (u.id === ubo.id ? { ...u, nationalities: next } : u)));
                      }}
                    />
                    <FieldError id={`merchant-ubo-${ubo.id}-nat`} errors={fieldErrors} />
                  </div>
                  <div data-field={`merchant-ubo-${ubo.id}-res`}>
                    <CountrySearchSelect
                      id={`merchant-ubo-res-${ubo.id}`}
                      label="Country of residence"
                      required
                      value={ubo.residence || str(values[`merchant-ubo-res-${ubo.id}`])}
                      onChange={(v) => {
                        onChange(`merchant-ubo-res-${ubo.id}`, v);
                        saveUbos(ubos.map((u) => (u.id === ubo.id ? { ...u, residence: v } : u)));
                      }}
                    />
                    {nats.length === 1 && (
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => {
                          onChange(`merchant-ubo-res-${ubo.id}`, nats[0]);
                          saveUbos(ubos.map((u) => (u.id === ubo.id ? { ...u, residence: nats[0] } : u)));
                        }}
                      >
                        Same as nationality ({nats[0]})
                      </button>
                    )}
                    <FieldError id={`merchant-ubo-${ubo.id}-res`} errors={fieldErrors} />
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
                  { id: newId("ubo"), fullName: "", dob: "", ownership: "", holding: "", chain: "", nationalities: [], residence: "" },
                ])
              }
            >
              Add beneficial owner
            </button>
            <p className="hint mb-3">
              Current coverage toward {UBO_COVERAGE_TARGET}%: {coverage.toFixed(2)}%
            </p>
            <FieldError id={MERCHANT_UBO_KEYS.ubos} errors={fieldErrors} />
            {coverage < UBO_COVERAGE_TARGET && (
              <>
                <label className="field" data-field="ownership-clarification">
                  <span>Unconfirmed ownership or control structure (for SOPHIMA review)</span>
                  <textarea
                    rows={3}
                    value={str(values["ownership-clarification"])}
                    onChange={(e) => onChange("ownership-clarification", e.target.value)}
                    placeholder="Describe the structure instead of estimating percentages"
                  />
                </label>
                <FieldError id="ownership-clarification" errors={fieldErrors} />
              </>
            )}
          </section>
        </>
      )}

      {association && (
        <section className="panel" data-field={MERCHANT_UBO_KEYS.roles}>
          <h2 className="mt-0">Persons with ultimate control</h2>
          <p className="hint mb-3">Natural persons with ultimate control and their roles. No percentage target applies.</p>
          {roles.map((role, idx) => {
            const natKey = `merchant-role-nat-${role.id}`;
            return (
              <div key={role.id} className="panel nested-panel mb-3">
                <div className="flex justify-between items-center gap-3 mb-2">
                  <h3 className="mt-0 mb-0">Person {idx + 1}</h3>
                  <button type="button" className="mini" onClick={() => saveRoles(roles.filter((r) => r.id !== role.id))}>
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <label className="field" data-field={`merchant-role-${role.id}-role`}>
                    <span>Role</span>
                    <input
                      value={role.role ?? ""}
                      onChange={(e) => saveRoles(roles.map((r) => (r.id === role.id ? { ...r, role: e.target.value } : r)))}
                      placeholder="e.g. Chair, Treasurer"
                    />
                    <FieldError id={`merchant-role-${role.id}-role`} errors={fieldErrors} />
                  </label>
                  <label className="field" data-field={`merchant-role-${role.id}-name`}>
                    <span>Full name</span>
                    <input
                      value={role.fullName ?? ""}
                      onChange={(e) => saveRoles(roles.map((r) => (r.id === role.id ? { ...r, fullName: e.target.value } : r)))}
                    />
                    <FieldError id={`merchant-role-${role.id}-name`} errors={fieldErrors} />
                  </label>
                  <label className="field" data-field={`merchant-role-${role.id}-dob`}>
                    <span>Date of birth</span>
                    <input
                      type="date"
                      value={role.dob ?? ""}
                      onChange={(e) => saveRoles(roles.map((r) => (r.id === role.id ? { ...r, dob: e.target.value } : r)))}
                    />
                    <FieldError id={`merchant-role-${role.id}-dob`} errors={fieldErrors} />
                  </label>
                </div>
                <div data-field={`merchant-role-${role.id}-nat`}>
                  <CountryMultiSelect
                    id={natKey}
                    label="Nationality or nationalities"
                    required
                    value={pickers[natKey] ?? role.nationalities ?? []}
                    onChange={(next) => {
                      onPickerChange(natKey, next);
                      saveRoles(roles.map((r) => (r.id === role.id ? { ...r, nationalities: next } : r)));
                    }}
                  />
                  <FieldError id={`merchant-role-${role.id}-nat`} errors={fieldErrors} />
                </div>
                <div data-field={`merchant-role-${role.id}-res`}>
                  <CountrySearchSelect
                    id={`merchant-role-res-${role.id}`}
                    label="Country of residence"
                    required
                    value={role.residence || str(values[`merchant-role-res-${role.id}`])}
                    onChange={(v) => {
                      onChange(`merchant-role-res-${role.id}`, v);
                      saveRoles(roles.map((r) => (r.id === role.id ? { ...r, residence: v } : r)));
                    }}
                  />
                  <FieldError id={`merchant-role-${role.id}-res`} errors={fieldErrors} />
                </div>
              </div>
            );
          })}
          <button
            type="button"
            className="btn mb-2"
            onClick={() =>
              saveRoles([...roles, { id: newId("role"), role: "", fullName: "", dob: "", nationalities: [], residence: "" }])
            }
          >
            Add person
          </button>
          <FieldError id={MERCHANT_UBO_KEYS.roles} errors={fieldErrors} />
        </section>
      )}
    </>
  );
}

export function MerchantSteps({
  step,
  values,
  pickers,
  onChange,
  onPickerChange,
  fieldErrors,
  applicationId = null,
  guidedMode,
  onFieldErrors,
}: Props) {
  if (!isMerchantRoute(values)) return null;

  if (step === MERCHANT_STEP.quickCheck) {
    return (
      <MerchantQuickCheck
        values={values}
        pickers={pickers}
        onChange={onChange}
        onPickerChange={onPickerChange}
        fieldErrors={fieldErrors}
        onFieldErrors={onFieldErrors}
        guidedMode={guidedMode}
        applicationId={applicationId}
      />
    );
  }
  if (step === MERCHANT_STEP.contact) {
    return <MerchantContactStep applicationId={applicationId} values={values} onChange={onChange} fieldErrors={fieldErrors} />;
  }
  if (step === MERCHANT_STEP.entity) {
    return <MerchantEntityStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
  }
  if (step === MERCHANT_STEP.business) {
    return (
      <BusinessActivityStep
        values={values}
        pickers={pickers}
        onChange={onChange}
        onPickerChange={onPickerChange}
        fieldErrors={fieldErrors}
      />
    );
  }
  if (step === MERCHANT_STEP.ownership) {
    return (
      <OwnershipStep
        values={values}
        pickers={pickers}
        onChange={onChange}
        onPickerChange={onPickerChange}
        fieldErrors={fieldErrors}
      />
    );
  }
  if (step === MERCHANT_STEP.channels) {
    return (
      <ChannelsStep
        values={values}
        pickers={pickers}
        onChange={onChange}
        onPickerChange={onPickerChange}
        fieldErrors={fieldErrors}
      />
    );
  }
  if (step === MERCHANT_STEP.markets) {
    return <MarketSchedule values={values} onChange={onChange} fieldErrors={fieldErrors} />;
  }
  if (step === MERCHANT_STEP.history) {
    return <HistoryStep values={values} onChange={onChange} fieldErrors={fieldErrors} />;
  }
  if (step === MERCHANT_STEP.settlement) {
    return (
      <SettlementStep
        values={values}
        pickers={pickers}
        onChange={onChange}
        onPickerChange={onPickerChange}
        fieldErrors={fieldErrors}
      />
    );
  }
  return null;
}
