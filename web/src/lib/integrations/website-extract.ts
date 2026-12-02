/**
 * G03 — Shared website extraction (provider + corporate applicant).
 * Firecrawl is a candidate, not an approved paid dependency — keep disabled until SOPHIMA approval.
 * Always preserve manual completion on failure.
 */

import type { ConfirmedFact } from "@/lib/catalogues/provenance";
import { websiteFact } from "@/lib/catalogues/provenance";
import { resolveIndustryId } from "@/lib/catalogues/industries";

export type WebsiteExtractSuggestion = {
  legalName?: ConfirmedFact<string>;
  tradingName?: ConfirmedFact<string>;
  legalForm?: ConfirmedFact<string>;
  incorporationJurisdiction?: ConfirmedFact<string>;
  registrationNumber?: ConfirmedFact<string>;
  incorporationDate?: ConfirmedFact<string>;
  activityDescription?: ConfirmedFact<string>;
  industries?: ConfirmedFact<string[]>;
  licenceClaims?: ConfirmedFact<string>;
  groupEntities?: Array<{ name: string; note?: string }>;
  warnings: string[];
  extractor: "none" | "heuristic" | "firecrawl";
};

const BLOCKED_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "metadata.google.internal",
  "169.254.169.254",
]);

export function assertPublicHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Enter a valid website URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http(s) website URLs are allowed.");
  }
  const host = url.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("That address cannot be used for website extraction.");
  }
  // Block obvious private IPv4 ranges
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)) {
    throw new Error("Private network addresses are not allowed.");
  }
  return url;
}

/**
 * Safe stub extractor. Does not call paid providers.
 * Returns empty suggestions so the UI falls back to manual entry.
 */
export async function extractWebsiteFacts(rawUrl: string): Promise<WebsiteExtractSuggestion> {
  const warnings: string[] = [];
  let url: URL;
  try {
    url = assertPublicHttpUrl(rawUrl);
  } catch (e) {
    return {
      warnings: [e instanceof Error ? e.message : "Invalid URL"],
      extractor: "none",
    };
  }

  const firecrawlEnabled =
    process.env.WEBSITE_EXTRACTOR === "firecrawl" && Boolean(process.env.FIRECRAWL_API_KEY);

  if (!firecrawlEnabled) {
    warnings.push(
      "External website extraction is not activated. Complete identity and activity details manually. (Firecrawl requires SOPHIMA approval before enablement.)"
    );
    // Lightweight hostname-based hint only — never invent legal facts.
    const hostHint = url.hostname.replace(/^www\./, "");
    return {
      legalName: websiteFact(hostHint, `Hostname hint: ${hostHint}`, url.toString()),
      warnings,
      extractor: "none",
    };
  }

  // Paid path reserved — not activated without approval.
  warnings.push("Firecrawl path is configured but not implemented in this build; use manual entry.");
  return { warnings, extractor: "firecrawl" };
}

export function mapSuggestedIndustryLabels(labels: string[]): {
  mappedIds: string[];
  unmapped: string[];
} {
  const mappedIds: string[] = [];
  const unmapped: string[] = [];
  for (const label of labels) {
    const id = resolveIndustryId(label);
    if (id) mappedIds.push(id);
    else unmapped.push(label);
  }
  return { mappedIds, unmapped };
}
