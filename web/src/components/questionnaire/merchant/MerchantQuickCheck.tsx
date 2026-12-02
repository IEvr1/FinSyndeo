"use client";

import { useMemo, useState } from "react";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { addDaysIso, RENEWAL_DAYS } from "@/lib/commercial/introduction-fees";
import { industryById } from "@/lib/catalogues/industries";
import {
  MERCHANT_ENTITY_TYPES,
  MERCHANT_QC_KEYS,
  MERCHANT_QC_METHODS_NEEDED,
  MERCHANT_QC_NOTICE,
  MERCHANT_QC_PICKER,
  MERCHANT_QC_VOLUME_BANDS,
  MERCHANT_PRELIMINARY_EXPLANATION,
  MERCHANT_LICENCE_ANSWERS,
  channelKey,
  marketsKey,
  newMarketRowId,
  parseMarkets,
  parseMethodRows,
  serializeMarkets,
  serializeMethodRows,
  MERCHANT_METHODS_KEY,
  type MerchantMarketRow,
  type MerchantMethodId,
  type MerchantMethodRow,
} from "@/lib/questionnaire/merchant-config";
import {
  bool,
  isValidUrl,
  licenceState,
  merchantIndustryIds,
  selectableMarketCountries,
  str,
} from "@/lib/questionnaire/merchant-helpers";
import { REGION_CATALOGUE } from "@/lib/catalogues/regions";
import { validateQuickCheck } from "@/lib/questionnaire/validate-merchant";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { FieldError } from "@/components/questionnaire/private-banking/shared";
import { FutureProviderOptIn } from "./FutureProviderOptIn";
import { IndustryMultiSelect } from "./IndustryMultiSelect";
import { IsoCurrencyPicker } from "./IsoCurrencyPicker";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
  onFieldErrors?: (fields: Record<string, string>) => void;
  guidedMode?: boolean;
  applicationId?: string | null;
};

type QcResult = {
  notice: string;
  fees: string;
  noOptions: boolean;
  aggregates: {
    byInstitutionType: Record<string, number | "suppressed">;
    locations: Array<{ country: string; count: number | "suppressed" }>;
    locationsByType?: Record<string, Array<{ country: string; count: number }>>;
  };
};

type ReviewResponse = {
  review?: {
    status: "retrieved" | "insufficient" | "unreachable" | "invalid";
    sourceUrl: string;
    retrievedAt: string;
    summary: string;
    suggestions: {
      legalName?: string;
      legalForm?: string;
      registrationNumber?: string;
      incorporationCountry?: string;
      industries?: string[];
    };
    warnings: string[];
  };
  error?: string;
};

const TYPE_LABELS: Record<string, string> = { bank: "Banks", non_bank: "Non-bank institutions", tools: "Tools / infrastructure" };

function entityTypeFromLegalForm(form: string | undefined): string {
  const t = str(form);
  if (!t) return "";
  if (/association/i.test(t)) return "Association";
  if (/\b(ltd|limited|llc|gmbh|inc|s\.?a\.?|b\.?v\.?|company|plc)\b/i.test(t)) return MERCHANT_ENTITY_TYPES[0];
  return "";
}

function fmtCount(n: number | "suppressed" | undefined): string {
  if (n === undefined) return "0";
  return n === "suppressed" ? "fewer than 3" : String(n);
}

/** Serialises only the Quick Check answers (also used as the change-detection hash). */
export function merchantQuickCheckAnswers(values: QuestionnaireValues, pickers: CountryPickers) {
  const methods = parseMethodRows(values);
  const local = methods.find((m) => m.id === "local_a2a");
  const lic = licenceState(values, merchantIndustryIds(values, pickers));
  return {
    jurisdiction: str(values.incorporation),
    entityType: str(values["entity-type"]),
    industries: merchantIndustryIds(values, pickers),
    licenceStatus: lic.mode === "none" ? "" : lic.mode === "required" ? "Yes" : str(values.licence),
    licenceJurisdiction: lic.mode === "none" ? "" : str(values["licence-jurisdiction"]),
    channels: { online: bool(values[channelKey("online")]), pos: bool(values[channelKey("pos")]) },
    methods: methods.map((m) => m.id),
    localCurrencies: local?.currencies ?? [],
    markets: parseMarkets(values).filter((m) => str(m.name)).map((m) => ({ kind: m.kind, name: m.name })),
    volumeBand: str(values[MERCHANT_QC_KEYS.volume]),
    scopeTypes: pickers[MERCHANT_QC_PICKER.scopeTypes] ?? [],
    scopeCountries: pickers[MERCHANT_QC_PICKER.scopeCountries] ?? [],
  };
}

export function MerchantQuickCheck({
  values,
  pickers,
  onChange,
  onPickerChange,
  fieldErrors,
  onFieldErrors,
  guidedMode,
  applicationId = null,
}: Props) {
  const [result, setResult] = useState<QcResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scopeOpen, setScopeOpen] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMsg, setReviewMsg] = useState("");
  const [marketKind, setMarketKind] = useState<"country" | "region">("country");
  const [marketName, setMarketName] = useState("");

  const ids = merchantIndustryIds(values, pickers);
  const lic = licenceState(values, ids);
  const methods = parseMethodRows(values);
  const markets = parseMarkets(values);
  const local = methods.find((m) => m.id === "local_a2a");
  const countries = useMemo(() => selectableMarketCountries(), []);
  const holding = ids.includes("holding_investment");

  const answers = useMemo(() => merchantQuickCheckAnswers(values, pickers), [values, pickers]);
  const hashAnswers = JSON.stringify({ ...answers, scopeTypes: undefined, scopeCountries: undefined });
  const runAt = str(values[MERCHANT_QC_KEYS.runAt]);
  const savedAt = str(values[MERCHANT_QC_KEYS.savedAt]);
  const lastHash = str(values[MERCHANT_QC_KEYS.hash]);
  const refreshDate = runAt ? addDaysIso(new Date(runAt), RENEWAL_DAYS) : "";
  const changedSinceRun = lastHash !== "" && lastHash !== hashAnswers;
  const refreshLocked = Boolean(runAt && savedAt && !changedSinceRun && new Date(refreshDate) > new Date());
  const website = str(values.website);
  const decision = str(values[MERCHANT_QC_KEYS.websiteDecision]);

  function setMethods(next: MerchantMethodRow[]) {
    onChange(MERCHANT_METHODS_KEY, serializeMethodRows(next));
  }

  function toggleMethod(id: MerchantMethodId, on: boolean) {
    if (on) {
      if (!methods.some((m) => m.id === id)) setMethods([...methods, { id, sharePercent: "", currencies: [] }]);
    } else {
      setMethods(methods.filter((m) => m.id !== id));
    }
  }

  function setMarkets(next: MerchantMarketRow[]) {
    onChange(marketsKey, serializeMarkets(next));
  }

  function addMarket() {
    const name = marketName.trim();
    if (!name) return;
    if (markets.some((m) => m.kind === marketKind && m.name.toLowerCase() === name.toLowerCase())) {
      setMarketName("");
      return;
    }
    // Shares are left for the full form; the Quick Check only needs where customers are.
    setMarkets([...markets, { id: newMarketRowId(), kind: marketKind, name, sharePercent: "" }]);
    setMarketName("");
  }

  async function reviewWebsite() {
    if (!isValidUrl(website)) {
      setReviewMsg("Enter the company website first (starting with https://).");
      return;
    }
    setReviewBusy(true);
    setReviewMsg("");
    try {
      const res = await fetch("/api/public/website-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: website }),
      });
      const data = (await res.json()) as ReviewResponse;
      if (!res.ok || !data.review) {
        setReviewMsg(data.error ?? "The website could not be reviewed. You can complete the details manually.");
        return;
      }
      const r = data.review;
      onChange("website-status", "available");
      onChange("merchant-website-status", "available");
      onChange(MERCHANT_QC_KEYS.websiteDecision, "reviewed");
      onChange(MERCHANT_QC_KEYS.websiteReviewed, true);
      // Source and time stay internal (declared vs website extracted); only suggestions the applicant can correct are shown.
      onChange(
        MERCHANT_QC_KEYS.extractMeta,
        JSON.stringify({ url: r.sourceUrl, retrievedAt: r.retrievedAt, status: r.status, source: "website_extracted", summary: r.summary })
      );
      if (r.status !== "retrieved") {
        setReviewMsg(
          r.status === "insufficient"
            ? "The website gave too little information to suggest details. Please complete them manually."
            : "We could not retrieve the website. Please complete the details manually."
        );
        return;
      }
      const s = r.suggestions;
      if (s.legalName && !str(values["company-name"])) onChange("company-name", s.legalName);
      const et = entityTypeFromLegalForm(s.legalForm);
      if (et && !str(values["entity-type"])) onChange("entity-type", et);
      if (s.registrationNumber && !str(values.registration)) onChange("registration", s.registrationNumber);
      if (s.incorporationCountry && !str(values.incorporation) && countries.includes(s.incorporationCountry)) {
        onChange("incorporation", s.incorporationCountry);
      }
      const suggested = (s.industries ?? []).filter((i) => industryById(i));
      if (suggested.length && !ids.length) onPickerChange(MERCHANT_QC_PICKER.industries, suggested);
      let previous = "";
      try {
        previous = (JSON.parse(str(values[MERCHANT_QC_KEYS.extractMeta]) || "{}") as { summary?: string }).summary ?? "";
      } catch {
        previous = "";
      }
      if (r.summary && (!str(values.activity) || str(values.activity) === previous)) onChange("activity", r.summary);
      setReviewMsg(
        "Suggestions are from the public website and are not verified. Please check and correct every field."
      );
    } catch {
      setReviewMsg("The website could not be reviewed. You can complete the details manually.");
    } finally {
      setReviewBusy(false);
    }
  }

  async function run() {
    const check = validateQuickCheck(values, pickers);
    onFieldErrors?.(check?.fields ?? {});
    if (check) {
      setError(check.message);
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/public/quick-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ route: "merchant", answers }),
      });
      const data = (await res.json()) as QcResult & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Quick Check could not run. Please try again.");
        return;
      }
      setResult(data);
      onChange(MERCHANT_QC_KEYS.runAt, new Date().toISOString());
      onChange(MERCHANT_QC_KEYS.hash, hashAnswers);
      onChange(MERCHANT_QC_KEYS.noOptions, data.noOptions);
    } finally {
      setBusy(false);
    }
  }

  const types = Object.keys(result?.aggregates.byInstitutionType ?? {}).filter(
    (t) => (result?.aggregates.byInstitutionType[t] ?? 0) !== 0
  );
  const selectedTypes = pickers[MERCHANT_QC_PICKER.scopeTypes] ?? [];
  const selectedCountries = pickers[MERCHANT_QC_PICKER.scopeCountries] ?? [];
  const activeTypes = selectedTypes.length ? selectedTypes : types;
  const relevantCountries = Array.from(
    new Set(activeTypes.flatMap((t) => (result?.aggregates.locationsByType?.[t] ?? []).map((l) => l.country)))
  ).sort();

  return (
    <>
      <p className="lead">
        Start with Quick Check.{" "}
        {guidedMode
          ? "Typed guidance: answer in order. The same controls, answers and rules as the manual form are used."
          : "A few preliminary answers show roughly what is available."}{" "}
        Your answers carry into the full questionnaire, so nothing is asked twice.
      </p>

      <div className="level-toggle mb-3" role="group" aria-label="Quick Check mode">
        {(["manual", "guided"] as const).map((m) => (
          <label key={m}>
            <input
              type="radio"
              name="merchant-qc-mode"
              checked={(str(values[MERCHANT_QC_KEYS.mode]) || (guidedMode ? "guided" : "manual")) === m}
              onChange={() => onChange(MERCHANT_QC_KEYS.mode, m)}
            />
            {m === "manual" ? "Manual" : "AI-guided"}
          </label>
        ))}
      </div>

      {/* 1. Website first (MC01.3) */}
      <section className="panel" data-field="website">
        <h2 className="mt-0">Company website</h2>
        <label className="field">
          <span>Website address</span>
          <input
            type="url"
            value={website}
            placeholder="https://"
            onChange={(e) => {
              onChange("website", e.target.value);
              // A new website invalidates the earlier review and any website-based checkout choice.
              onChange(MERCHANT_QC_KEYS.websiteReviewed, false);
              onChange("checkout-same-as-website", false);
              if (decision === "none") onChange(MERCHANT_QC_KEYS.websiteDecision, "");
            }}
          />
        </label>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary" disabled={reviewBusy} onClick={() => void reviewWebsite()}>
            {reviewBusy ? "Reviewing…" : "Review website"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              onChange(MERCHANT_QC_KEYS.websiteDecision, "none");
              onChange("website-status", "not_applicable");
              onChange("merchant-website-status", "not_applicable");
              onChange("website", "");
              onChange("checkout-same-as-website", false);
            }}
          >
            Continue without a website
          </button>
        </div>
        {reviewMsg && <p className="hint mt-2">{reviewMsg}</p>}
        {decision === "none" && <p className="hint mt-2">Continuing without a website. Enter the details below.</p>}
      </section>

      {/* 2. Identity: editable suggestions (MC01.3) */}
      <section className="panel mt-3">
        <h2 className="mt-0">Company details</h2>
        <p className="hint">Confirm or correct each answer. Declared answers are not verified.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="field" data-field="company-name">
            <span>Legal name</span>
            <input value={str(values["company-name"])} onChange={(e) => onChange("company-name", e.target.value)} />
            <FieldError id="company-name" errors={fieldErrors} />
          </label>
          <label className="field" data-field="entity-type">
            <span>Legal form</span>
            <select value={str(values["entity-type"])} onChange={(e) => onChange("entity-type", e.target.value)}>
              <option value="">Select…</option>
              {MERCHANT_ENTITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="field" data-field="registration">
            <span>
              Registration number <span className="optional">Optional here</span>
            </span>
            <input value={str(values.registration)} onChange={(e) => onChange("registration", e.target.value)} />
          </label>
          <div data-field="incorporation">
            <CountrySearchSelect
              id="merchant-qc-incorporation"
              label="Incorporation country"
              required
              value={str(values.incorporation)}
              onChange={(v) => onChange("incorporation", v)}
            />
            <FieldError id="incorporation" errors={fieldErrors} />
          </div>
          <label className="field" data-field="incorporation-date">
            <span>
              Incorporation date <span className="optional">Optional here</span>
            </span>
            <input
              type="date"
              value={str(values["incorporation-date"])}
              onChange={(e) => onChange("incorporation-date", e.target.value)}
            />
            <small className="hint">Registry lookup is unavailable, so please enter the date from your certificate.</small>
          </label>
        </div>
      </section>

      {/* 3. Industries + activity (MC01.3, G08) */}
      <section className="panel mt-3">
        <IndustryMultiSelect
          id={MERCHANT_QC_PICKER.industries}
          label="Industries"
          hint="Select every activity that applies."
          value={ids}
          onChange={(next) => onPickerChange(MERCHANT_QC_PICKER.industries, next)}
          error={fieldErrors?.[MERCHANT_QC_PICKER.industries]}
        />
        <label className="field" data-field="activity">
          <span>Short factual description of the activity</span>
          <textarea rows={3} value={str(values.activity)} onChange={(e) => onChange("activity", e.target.value)} />
          <small className="hint">This is the same description used in the full questionnaire.</small>
        </label>
        {holding && (
          <div>
            <label className="field" data-field="merchant-holding-subsidiaries">
              <span>
                Does the holding company have subsidiaries relevant to this assessment?{" "}
                <span className="optional">Optional</span>
              </span>
              <select
                value={str(values["merchant-holding-subsidiaries"])}
                onChange={(e) => onChange("merchant-holding-subsidiaries", e.target.value)}
              >
                <option value="">Select…</option>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </label>
            {str(values["merchant-holding-subsidiaries"]) === "Yes" && (
              <label className="field" data-field="merchant-group-structure">
                <span>
                  Group structure <span className="optional">Optional</span>
                </span>
                <textarea
                  rows={2}
                  value={str(values["merchant-group-structure"])}
                  onChange={(e) => onChange("merchant-group-structure", e.target.value)}
                />
              </label>
            )}
          </div>
        )}
      </section>

      {/* 4. Compact merchant-specific inputs (MC01.4) */}
      <section className="panel mt-3">
        <h2 className="mt-0">What you need</h2>

        {lic.mode !== "none" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {lic.mode === "conditional" && (
              <label className="field" data-field="licence">
                <span>Is a licence or authorisation required for this activity?</span>
                <select value={str(values.licence)} onChange={(e) => onChange("licence", e.target.value)}>
                  <option value="">Select…</option>
                  {MERCHANT_LICENCE_ANSWERS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
                <FieldError id="licence" errors={fieldErrors} />
              </label>
            )}
            {(lic.mode === "required" || str(values.licence) === "Yes") && (
              <label className="field" data-field="licence-jurisdiction">
                <span>Licence jurisdiction</span>
                <input
                  value={str(values["licence-jurisdiction"])}
                  onChange={(e) => onChange("licence-jurisdiction", e.target.value)}
                />
                <FieldError id="licence-jurisdiction" errors={fieldErrors} />
              </label>
            )}
          </div>
        )}

        <fieldset className="field" data-field={channelKey("online")}>
          <legend className="field-label">How will customers pay?</legend>
          <div className="flex flex-wrap gap-4">
            <label className="checkline">
              <input
                type="checkbox"
                checked={bool(values[channelKey("online")])}
                onChange={(e) => onChange(channelKey("online"), e.target.checked)}
              />
              <span>Online payments</span>
            </label>
            <label className="checkline">
              <input
                type="checkbox"
                checked={bool(values[channelKey("pos")])}
                onChange={(e) => onChange(channelKey("pos"), e.target.checked)}
              />
              <span>In-person POS</span>
            </label>
          </div>
          <FieldError id={channelKey("online")} errors={fieldErrors} />
        </fieldset>

        <fieldset className="field" data-field="merchant-methods">
          <legend className="field-label">Payment methods needed</legend>
          <div className="checks-grid">
            {MERCHANT_QC_METHODS_NEEDED.map((m) => (
              <label key={m.id} className="checkline">
                <input
                  type="checkbox"
                  checked={methods.some((x) => x.id === m.id)}
                  onChange={(e) => toggleMethod(m.id as MerchantMethodId, e.target.checked)}
                />
                <span>{m.label}</span>
              </label>
            ))}
          </div>
          <FieldError id="merchant-methods" errors={fieldErrors} />
        </fieldset>

        {local && (
          <IsoCurrencyPicker
            id={MERCHANT_QC_PICKER.localCurrencies}
            label="Which local currencies do you need for local payments?"
            hideProminent
            hint="Name the actual currencies, for example THB, BRL or MXN."
            value={local.currencies}
            onChange={(next) => setMethods(methods.map((m) => (m.id === "local_a2a" ? { ...m, currencies: next } : m)))}
            error={fieldErrors?.[MERCHANT_QC_PICKER.localCurrencies]}
          />
        )}

        <fieldset className="field" data-field={marketsKey}>
          <legend className="field-label">Main customer markets</legend>
          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={marketKind}
              onChange={(e) => {
                setMarketKind(e.target.value as "country" | "region");
                setMarketName("");
              }}
              aria-label="Market type"
            >
              <option value="country">Country</option>
              <option value="region">Region</option>
            </select>
            <select value={marketName} onChange={(e) => setMarketName(e.target.value)} aria-label="Market">
              <option value="">Select…</option>
              {(marketKind === "country" ? countries : REGION_CATALOGUE.map((r) => r.label)).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-secondary" onClick={addMarket}>
              Add
            </button>
          </div>
          {markets.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {markets.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="btn btn-secondary"
                  aria-label={`Remove ${m.name}`}
                  onClick={() => setMarkets(markets.filter((x) => x.id !== m.id))}
                >
                  {m.name} ×
                </button>
              ))}
            </div>
          )}
          <p className="hint">Percentage shares are asked in the full questionnaire.</p>
          <FieldError id={marketsKey} errors={fieldErrors} />
        </fieldset>

        <label className="field" data-field={MERCHANT_QC_KEYS.volume}>
          <span>Expected monthly processing volume (EUR equivalent, overall estimate)</span>
          <select
            value={str(values[MERCHANT_QC_KEYS.volume])}
            onChange={(e) => onChange(MERCHANT_QC_KEYS.volume, e.target.value)}
          >
            <option value="">Select…</option>
            {MERCHANT_QC_VOLUME_BANDS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
          <small className="hint">
            This is an overall estimate. Card-only volume and count are asked in the full form and are not filled from
            this figure.
          </small>
          <FieldError id={MERCHANT_QC_KEYS.volume} errors={fieldErrors} />
        </label>
      </section>

      <div className="flex flex-wrap gap-3 mt-4">
        <button type="button" className="btn btn-primary" disabled={busy || refreshLocked} onClick={() => void run()}>
          {runAt && !changedSinceRun ? "Refresh results" : "Show preliminary results"}
        </button>
        {refreshLocked && (
          <span className="hint">
            Results can be refreshed after {new Date(refreshDate).toLocaleDateString("en-GB")} unless you change an answer.
          </span>
        )}
      </div>
      {error && (
        <div className="notice notice-error mt-3" role="alert">
          {error}
        </div>
      )}

      {result && (
        <section className="panel mt-4" aria-live="polite">
          <h2 className="mt-0">Preliminary results</h2>
          <p>{MERCHANT_QC_NOTICE}</p>
          <p className="hint">{MERCHANT_PRELIMINARY_EXPLANATION}</p>
          {result.noOptions ? (
            <div className="notice" role="status">
              <p>
                Based on these answers there are no options in the selected scope. You can widen the scope, save this
                Quick Check, or stop here.
              </p>
            </div>
          ) : (
            <>
              <h3>By institution type</h3>
              <ul>
                {Object.entries(result.aggregates.byInstitutionType).map(([t, n]) => (
                  <li key={t}>
                    {TYPE_LABELS[t] ?? t}: {fmtCount(n)}
                  </li>
                ))}
              </ul>
              {result.aggregates.locations.length > 0 && (
                <>
                  <h3>Provider countries (aggregate)</h3>
                  <ul>
                    {result.aggregates.locations.map((l) => (
                      <li key={l.country}>
                        {l.country}: {fmtCount(l.count)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
          <p className="hint">{result.fees}</p>
          <p className="hint">
            Up to three introduction opportunities are available. Introductions become available again 30 days after use.
            Preliminary checks can be refreshed after 30 days.
          </p>
          <div className="flex flex-wrap gap-3 mt-3 items-center">
            <button
              type="button"
              className="btn"
              onClick={() => onChange(MERCHANT_QC_KEYS.savedAt, new Date().toISOString())}
            >
              Save Quick Check
            </button>
            {savedAt && (
              <span className="hint">
                Saved. Next refresh available{" "}
                {new Date(refreshDate || addDaysIso(new Date(), RENEWAL_DAYS)).toLocaleDateString("en-GB")}.
              </span>
            )}
          </div>
          <FutureProviderOptIn
            applicationId={applicationId}
            onSaved={(enabled) => onChange(MERCHANT_QC_KEYS.notify, enabled)}
          />

          {!result.noOptions && (
            <div className="mt-4">
              <button type="button" className="link-btn" onClick={() => setScopeOpen((o) => !o)}>
                {scopeOpen ? "Hide search scope" : "Choose institution types and provider countries"}
              </button>
              {scopeOpen && (
                <div className="panel mt-3" data-field="merchant-scope">
                  <p className="field-label">Institution types</p>
                  <div className="flex flex-wrap gap-4">
                    {types.map((t) => (
                      <label key={t} className="checkline">
                        <input
                          type="checkbox"
                          checked={activeTypes.includes(t)}
                          onChange={(e) =>
                            onPickerChange(
                              MERCHANT_QC_PICKER.scopeTypes,
                              e.target.checked ? [...new Set([...activeTypes, t])] : activeTypes.filter((x) => x !== t)
                            )
                          }
                        />
                        <span>{TYPE_LABELS[t] ?? t}</span>
                      </label>
                    ))}
                    <button type="button" className="link-btn" onClick={() => onPickerChange(MERCHANT_QC_PICKER.scopeTypes, types)}>
                      Select all
                    </button>
                  </div>
                  {relevantCountries.length > 0 && (
                    <>
                      <p className="field-label mt-3">Provider countries</p>
                      <div className="checks-grid">
                        {relevantCountries.map((c) => {
                          const on = selectedCountries.length === 0 || selectedCountries.includes(c);
                          return (
                            <label key={c} className="checkline">
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={(e) => {
                                  const base = selectedCountries.length ? selectedCountries : relevantCountries;
                                  onPickerChange(
                                    MERCHANT_QC_PICKER.scopeCountries,
                                    e.target.checked ? [...new Set([...base, c])] : base.filter((x) => x !== c)
                                  );
                                }}
                              />
                              <span>{c}</span>
                            </label>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onPickerChange(MERCHANT_QC_PICKER.scopeCountries, relevantCountries)}
                      >
                        Select all countries
                      </button>
                    </>
                  )}
                  <div className="mt-3 flex gap-3">
                    <button type="button" className="btn btn-primary" onClick={() => setScopeOpen(false)}>
                      Done
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        onPickerChange(MERCHANT_QC_PICKER.scopeTypes, []);
                        onPickerChange(MERCHANT_QC_PICKER.scopeCountries, []);
                      }}
                    >
                      Widen search (all options)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}
