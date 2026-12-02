/**
 * FN00 / FN02: client helper for "Review website". Calls the shared SSRF-guarded `/api/public/website-review`
 * (the same service as the other routes) and applies ONLY editable suggestions: nothing is overwritten and nothing is
 * verified. Source and verification status are recorded internally; the applicant confirms or corrects each answer.
 */

import { industryById } from "@/lib/catalogues/industries";
import { FINANCE_QC_KEYS, FINANCE_QC_PICKER, canonicalFinanceEntityType } from "@/lib/questionnaire/financing-config";
import { financeIndustryIds, str } from "@/lib/questionnaire/financing-helpers";
import { selectableMarketCountries } from "@/lib/questionnaire/merchant-helpers";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";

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

export type WebsiteReviewResult = { message: string; retrieved: boolean };

export async function runFinanceWebsiteReview(args: {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  /** Quick Check also suggests identity fields; the activity step only refreshes the description. */
  identity?: boolean;
}): Promise<WebsiteReviewResult> {
  const { values, pickers, onChange, onPickerChange } = args;
  const url = str(values.website);
  if (!/^https?:\/\/\S+\.\S+/i.test(url)) {
    return { message: "Enter the company website first (starting with https://).", retrieved: false };
  }
  try {
    const res = await fetch("/api/public/website-review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = (await res.json()) as ReviewResponse;
    const r = data.review;
    if (!res.ok || !r) {
      return { message: data.error ?? "The website could not be reviewed. You can complete the details manually.", retrieved: false };
    }
    onChange("website-status", "available");
    onChange(FINANCE_QC_KEYS.websiteDecision, "reviewed");
    onChange(FINANCE_QC_KEYS.websiteReviewed, true);
    // Source and verification status stay internal. A reliable registry is not integrated, so nothing is verified.
    onChange(
      FINANCE_QC_KEYS.extractMeta,
      JSON.stringify({
        url: r.sourceUrl,
        retrievedAt: r.retrievedAt,
        status: r.status,
        source: "website_extracted",
        verification: "unverified",
        registry: "not_available",
        summary: r.summary,
      })
    );
    onChange("finance-activity-confirmed-for", url);
    if (r.status !== "retrieved") {
      return {
        message:
          r.status === "insufficient"
            ? "The website gave too little information to suggest details. Please complete them manually."
            : "We could not retrieve the website. Please complete the details manually.",
        retrieved: false,
      };
    }
    let previous = "";
    try {
      previous = (JSON.parse(str(values[FINANCE_QC_KEYS.extractMeta]) || "{}") as { summary?: string }).summary ?? "";
    } catch {
      previous = "";
    }
    if (r.summary && (!str(values.activity) || str(values.activity) === previous)) onChange("activity", r.summary);

    if (args.identity) {
      const s = r.suggestions;
      const countries = selectableMarketCountries();
      if (s.legalName && !str(values["company-name"])) onChange("company-name", s.legalName);
      const form = canonicalFinanceEntityType(s.legalForm ?? "");
      if (form && !str(values["entity-type"])) onChange("entity-type", form);
      if (s.registrationNumber && !str(values.registration)) onChange("registration", s.registrationNumber);
      if (s.incorporationCountry && !str(values.incorporation) && countries.includes(s.incorporationCountry)) {
        onChange("incorporation", s.incorporationCountry);
      }
    }
    // Every evidenced industry is carried over (multiple), without overwriting the applicant's own selection.
    const suggested = (r.suggestions.industries ?? []).filter((i) => industryById(i));
    if (suggested.length && !financeIndustryIds(values, pickers).length) {
      onPickerChange(FINANCE_QC_PICKER.industries, suggested);
    }
    return {
      message: "Suggestions are from the public website and are not verified. Please check and correct every field.",
      retrieved: true,
    };
  } catch {
    return { message: "The website could not be reviewed. You can complete the details manually.", retrieved: false };
  }
}
