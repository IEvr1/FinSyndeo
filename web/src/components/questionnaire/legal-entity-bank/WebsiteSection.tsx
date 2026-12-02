"use client";

import { useState } from "react";
import {
  LE_ACTIVITY_CONFIRMED_KEY,
  LE_ACTIVITY_CONFIRMED_URL_KEY,
  LE_INDUSTRIES_KEY,
  LE_STRUCTURES,
  LE_WEB_RETRIEVED_AT_KEY,
  LE_WEB_SOURCES_KEY,
  LE_WEB_STATUS_KEY,
  LE_WEB_SUMMARY_KEY,
  LE_WEBSITE_STATUS,
  activityConfirmed,
  clientFundsEligible,
  isTrust,
  ownershipGroup,
  selectedIndustries,
} from "@/lib/questionnaire/legal-entity-bank-config";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { FieldError, Hint, IndustryPicker, RadioList, TextField, type Errors } from "./fields";

type Review = {
  status: "retrieved" | "insufficient" | "unreachable" | "invalid";
  sourceUrl: string;
  retrievedAt: string;
  pagesConsulted: string[];
  summary: string;
  sentenceCount: number;
  suggestions: {
    legalName?: string;
    legalForm?: string;
    registrationNumber?: string;
    incorporationCountry?: string;
    industries?: string[];
  };
  sources: Array<{ field: string; value: string; source: string }>;
  registry: { status: string; note: string };
  warnings: string[];
};

type Props = {
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Errors;
  /** Quick Check also proposes identity facts (legal name, form, registration, country) and industries. */
  withIdentitySuggestions?: boolean;
};

/** Updating industries keeps `industry` (primary) in step and deactivates client funds when no industry qualifies. */
export function applyIndustries(
  values: QuestionnaireValues,
  onChange: (key: string, value: FieldValue) => void,
  next: string[]
) {
  onChange(LE_INDUSTRIES_KEY, next);
  onChange("industry", next[0] ?? "");
  const stillEligible = clientFundsEligible({ ...values, [LE_INDUSTRIES_KEY]: next });
  if (!stillEligible) {
    onChange("le-acct:client_funds", false);
    onChange("le-account-choice", "");
  }
}

export function IndustriesField({ values, onChange, fieldErrors }: Omit<Props, "withIdentitySuggestions">) {
  return (
    <IndustryPicker
      id={LE_INDUSTRIES_KEY}
      label="Industries (select one or more)"
      value={selectedIndustries(values)}
      onChange={(next) => applyIndustries(values, onChange, next)}
      errors={fieldErrors}
    />
  );
}

/**
 * CB00 / CB02 — Website first. Website available / Under development / No website. "Review website information"
 * retrieves the real site, shows a factual summary with its sources and lets the applicant correct the single
 * editable activity description. Editing the URL or regenerating the summary requires a new confirmation.
 */
export function WebsiteSection({ values, onChange, fieldErrors, withIdentitySuggestions }: Props) {
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const status = String(values["website-status"] ?? "");
  const website = String(values.website ?? "");
  const activity = String(values.activity ?? "");
  const lastSummary = String(values[LE_WEB_SUMMARY_KEY] ?? "");
  const nonTrading = isTrust(values) || ownershipGroup(values) === "nonshare";
  const confirmed = activityConfirmed(values);

  async function runReview() {
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/public/website-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: website }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "The website could not be reviewed.");
        return;
      }
      const r = data.review as Review;
      setReview(r);
      onChange(LE_WEB_STATUS_KEY, r.status);
      onChange(LE_WEB_RETRIEVED_AT_KEY, r.retrievedAt);
      onChange(LE_WEB_SOURCES_KEY, JSON.stringify(r.sources));
      // Regenerating the description requires a new confirmation.
      onChange(LE_ACTIVITY_CONFIRMED_KEY, false);
      onChange(LE_ACTIVITY_CONFIRMED_URL_KEY, "");
      if (r.status === "retrieved" && r.summary) {
        onChange(LE_WEB_SUMMARY_KEY, r.summary);
        // Populate the single description field when it is empty or still the previous unedited summary.
        if (!activity.trim() || activity === lastSummary) onChange("activity", r.summary);
      }
    } finally {
      setBusy(false);
    }
  }

  function setStatus(next: string) {
    onChange("website-status", next);
    if (next !== "available") {
      onChange(LE_ACTIVITY_CONFIRMED_KEY, false);
      onChange(LE_ACTIVITY_CONFIRMED_URL_KEY, "");
    }
  }

  const insufficient = review && review.status !== "retrieved";
  const showReviewResult = status === "available" && review;

  return (
    <>
      <RadioList
        id="website-status"
        legend="Company website"
        name="website-status"
        value={status}
        options={LE_WEBSITE_STATUS}
        onChange={setStatus}
        errors={fieldErrors}
      />
      {status === "available" && (
        <>
          <TextField
            id="website"
            label="Website address"
            type="url"
            placeholder="https://"
            value={website}
            onChange={(v) => {
              onChange("website", v);
              // A changed website invalidates the old confirmation.
              onChange(LE_ACTIVITY_CONFIRMED_KEY, false);
              onChange(LE_ACTIVITY_CONFIRMED_URL_KEY, "");
            }}
            errors={fieldErrors}
          />
          <div className="flex flex-wrap gap-3 items-center mb-3">
            <button type="button" className="btn btn-primary" disabled={busy || !website.trim()} onClick={() => void runReview()}>
              {busy ? "Reviewing…" : "Review website information"}
            </button>
            {withIdentitySuggestions && (
              <button type="button" className="btn" onClick={() => setStatus("not_applicable")}>
                Continue without a website
              </button>
            )}
          </div>
          {error && (
            <div className="notice notice-error" role="alert">
              {error} You can describe the activity yourself below.
            </div>
          )}
        </>
      )}
      {(status === "under_development" || status === "not_applicable") && (
        <TextField
          id="website-reason"
          label="Brief reason"
          value={values["website-reason"]}
          onChange={(v) => onChange("website-reason", v)}
          errors={fieldErrors}
          multiline
          hint="For example: site launches next quarter, or the entity does not trade online."
        />
      )}

      {showReviewResult && (
        <section className="panel" aria-live="polite" data-field="le-web-review">
          <h3 className="mt-0">Website information</h3>
          {insufficient ? (
            <p>
              {review.warnings[0] ?? "The website could not be reviewed."} Please write a meaningful description of the activity
              below.
            </p>
          ) : (
            <>
              <p className="hint">
                Source: {review.sourceUrl}. Retrieved {new Date(review.retrievedAt).toLocaleString("en-GB")}. Please confirm or correct
                every value.
              </p>
              {withIdentitySuggestions && review.sources.length > 0 && (
                <ul className="mb-3">
                  {review.sources.map((s) => (
                    <li key={s.field}>
                      <strong>{s.field}:</strong> {s.value} <span className="hint">(source: {s.source})</span>{" "}
                      <SuggestionButton
                        field={s.field}
                        value={s.value}
                        review={review}
                        values={values}
                        onChange={onChange}
                      />
                    </li>
                  ))}
                </ul>
              )}
              <p className="hint">{review.registry.note}</p>
            </>
          )}
        </section>
      )}

      <TextField
        id="activity"
        label={nonTrading ? "Purpose and activities of the entity" : "Business activity description"}
        value={activity}
        onChange={(v) => {
          onChange("activity", v);
        }}
        errors={fieldErrors}
        multiline
        hint={
          status === "available"
            ? "Populated from the website summary where available. Add or correct anything in this one field."
            : nonTrading
              ? "Describe what the entity does, who benefits and how it is funded."
              : "What the entity does, who its customers are and how it earns revenue."
        }
      />
      {status === "available" && (
        <div data-field="le-activity-confirmed">
          <label className="checkline">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => {
                onChange(LE_ACTIVITY_CONFIRMED_KEY, e.target.checked);
                onChange(LE_ACTIVITY_CONFIRMED_URL_KEY, e.target.checked ? website : "");
              }}
            />
            <span>I have reviewed the website information and confirm this description is accurate.</span>
          </label>
          <FieldError id="le-activity-confirmed" errors={fieldErrors} />
        </div>
      )}
      <Hint>Source details are kept internally and are not shown in your results.</Hint>
    </>
  );
}

function SuggestionButton({
  field,
  value,
  review,
  values,
  onChange,
}: {
  field: string;
  value: string;
  review: Review;
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
}) {
  function apply() {
    if (field === "Legal name") {
      onChange("company-name", value);
      const form = review.suggestions.legalForm;
      if (form && LE_STRUCTURES.some((s) => s.label === form)) onChange("entity-type", form);
    } else if (field === "Registration number") {
      onChange("registration", value);
      onChange("registration-notissued", false);
    } else if (field === "Country of incorporation") {
      onChange("incorporation", value);
    } else if (field === "Industries") {
      applyIndustries(values, onChange, [...new Set([...selectedIndustries(values), ...value.split("; ")])]);
    }
  }
  return (
    <button type="button" className="link-btn" onClick={apply}>
      Use
    </button>
  );
}
