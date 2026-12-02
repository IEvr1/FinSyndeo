/**
 * CB00 / CB02 — website review for the corporate Business bank account route.
 *
 * Retrieves the actual public website (home page plus a few same-site about / terms / legal pages), and returns a
 * factual summary and suggested identity facts for the applicant to confirm or correct. In-house heuristic only: no
 * paid extractor (Firecrawl stays blocked, see website-extract.ts). Nothing is invented — if the site gives too little
 * evidence the status is "insufficient" and the applicant writes the description manually.
 *
 * SSRF guards: http(s) only, public DNS answers only (every address checked), redirects re-validated, size/time capped.
 */

import dns from "node:dns/promises";
import net from "node:net";
import countries from "@/data/countries.json";
import { INDUSTRY_CATALOGUE, industryLabel } from "@/lib/catalogues/industries";
import { assertPublicHttpUrl } from "./website-extract";

export type ReviewStatus = "retrieved" | "insufficient" | "unreachable" | "invalid";

export type ReviewSource = { field: string; value: string; source: string; kind: "website" };

export type WebsiteReview = {
  status: ReviewStatus;
  sourceUrl: string;
  retrievedAt: string;
  pagesConsulted: string[];
  /** Factual summary, normally 2–5 sentences. Empty when the site is insufficient. */
  summary: string;
  sentenceCount: number;
  suggestions: {
    legalName?: string;
    legalForm?: string;
    registrationNumber?: string;
    incorporationCountry?: string;
    industries?: string[];
  };
  sources: ReviewSource[];
  /** The registry is never queried in this build — the incorporation date is entered manually. */
  registry: { status: "unavailable"; note: string };
  warnings: string[];
};

const MAX_BYTES = 400_000;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 3;
const MAX_EXTRA_PAGES = 2;

/** True for loopback, private, link-local, CGNAT, multicast, unspecified and unique-local addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return true;
    if (x.startsWith("fe8") || x.startsWith("fe9") || x.startsWith("fea") || x.startsWith("feb")) return true;
    if (x.startsWith("fc") || x.startsWith("fd")) return true;
    if (x.startsWith("::ffff:")) return isPrivateAddress(x.slice(7));
    return false;
  }
  return true;
}

async function assertPublicHost(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new Error("Private network addresses are not allowed.");
    return;
  }
  const answers = await dns.lookup(host, { all: true });
  if (!answers.length || answers.some((a) => isPrivateAddress(a.address))) {
    throw new Error("That address cannot be used for website review.");
  }
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BYTES) {
      chunks.push(value.slice(0, value.length - (total - MAX_BYTES)));
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
}

async function fetchPage(start: URL): Promise<{ url: string; html: string } | null> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    assertPublicHttpUrl(current.toString());
    await assertPublicHost(current);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(current, {
        redirect: "manual",
        signal: ctl.signal,
        headers: { "user-agent": "SOPHIMA-AI-WebsiteReview/1.0", accept: "text/html,application/xhtml+xml" },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return null;
        current = new URL(loc, current);
        continue;
      }
      if (!res.ok) return null;
      const type = res.headers.get("content-type") ?? "";
      if (!/text\/html|application\/xhtml|text\/plain/i.test(type)) return null;
      return { url: current.toString(), html: await readCapped(res) };
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/* ─── HTML → facts (pure, unit-tested) ───────────────────────────────────── */

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&rsquo;": "'", "&lsquo;": "'", "&ndash;": "–", "&mdash;": "—", "&copy;": "©" };

function decode(s: string): string {
  return s
    .replace(/&(?:amp|lt|gt|quot|nbsp|rsquo|lsquo|ndash|mdash|copy|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decode(html.replace(/<[^>]+>/g, " "));
}

function metaContent(html: string, name: string): string {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0];
  const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return content ? decode(content) : "";
}

const BOILERPLATE = /cookie|privacy policy|accept all|all rights reserved|subscribe|newsletter|javascript|log ?in|sign ?up|terms of use|©/i;

/** Candidate factual sentences from meta descriptions, headings and paragraphs. Never padded or invented. */
export function extractSentences(html: string): string[] {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const blocks: string[] = [metaContent(cleaned, "description"), metaContent(cleaned, "og:description")];
  for (const m of cleaned.matchAll(/<(p|li|h2|h3)[^>]*>([\s\S]*?)<\/\1>/gi)) blocks.push(stripTags(m[2]));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const block of blocks) {
    for (const raw of block.split(/(?<=[.!?])\s+/)) {
      const sentence = raw.trim();
      if (sentence.length < 40 || sentence.length > 320) continue;
      if (BOILERPLATE.test(sentence)) continue;
      if (!/[.!?]$/.test(sentence)) continue;
      const key = sentence.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(sentence);
      if (out.length >= 5) return out;
    }
  }
  return out;
}

const LEGAL_SUFFIX = /(Ltd\.?|Limited|LLC|LLP|PLC|Plc|Inc\.?|GmbH|S\.A\.|AG|B\.V\.|Corp\.?|Corporation)/;

export function extractLegalName(text: string): string | undefined {
  const m =
    text.match(new RegExp(`©\\s*(?:\\d{4}\\s*[-–]?\\s*(?:\\d{4})?\\s*)?([A-Z][\\w&.,'’\\- ]{1,60}?\\s${LEGAL_SUFFIX.source})`)) ??
    text.match(new RegExp(`\\b([A-Z][\\w&.'’\\-]+(?:\\s[A-Z][\\w&.'’\\-]+){0,4}\\s${LEGAL_SUFFIX.source})\\b`));
  return m?.[1]?.replace(/\s+/g, " ").replace(/[,.]$/, "").trim();
}

export function legalFormFromName(name: string | undefined): string | undefined {
  if (!name) return undefined;
  if (/\bLLP\b/i.test(name)) return "Limited liability partnership (LLP)";
  if (/\bplc\b/i.test(name)) return "Public limited company";
  if (/\b(ltd|limited|llc|gmbh|b\.v\.)\b/i.test(name)) return "Private limited company";
  return undefined;
}

export function extractRegistrationNumber(text: string): string | undefined {
  const m = text.match(/(?:registration|company|registered|reg\.?)\s*(?:no\.?|number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/]{3,20})/i);
  return m?.[1];
}

export function extractIncorporationCountry(text: string): string | undefined {
  const m = text.match(/(?:registered|incorporated|established)\s+in\s+([A-Z][A-Za-z' .\-]{2,40})/);
  const found = m?.[1]?.trim();
  if (!found) return undefined;
  const list = countries as string[];
  return list.find((c) => found.toLowerCase().startsWith(c.toLowerCase()));
}

const INDUSTRY_KEYWORDS: Array<[string, RegExp]> = [
  ["forex_cfd", /\b(forex|cfds?|contracts for difference|fx trading)\b/i],
  ["gambling_betting", /\b(casino|sportsbook|betting|igaming|wagering|gambling)\b/i],
  ["crypto_asset_services", /\b(crypto exchange|crypto custody|digital assets? (?:exchange|custody)|bitcoin exchange|crypto brokerage)\b/i],
  ["money_transfer_remittance", /\b(remittance|money transfer)\b/i],
  ["fiduciary_corporate", /\b(fiduciary|corporate services|company formation|trust services)\b/i],
  ["financial_services_fintech", /\b(fintech|payment services|payment institution|electronic money|lending platform)\b/i],
  ["holding_investment", /\b(holding company|investment company|investment holding)\b/i],
  ["software_it_telecom", /\b(software|saas|cloud platform|it services|telecom)\b/i],
  ["ecommerce_retail", /\b(e-?commerce|online store|online shop|retailer)\b/i],
  ["consulting_professional", /\b(consulting|consultancy|advisory services|professional services)\b/i],
  ["real_estate", /\b(real estate|property development|property management)\b/i],
  ["shipping_logistics", /\b(shipping|freight|logistics|maritime)\b/i],
  ["manufacturing", /\b(manufactur(?:er|ing)|production facility)\b/i],
  ["import_export_wholesale", /\b(wholesale|import and export|importer|exporter|distribution of goods)\b/i],
  ["hospitality_tourism", /\b(hotel|hospitality|travel agency|tourism)\b/i],
  ["healthcare_pharma", /\b(healthcare|pharmaceutical|clinic|medical devices)\b/i],
  ["education_training", /\b(education|training courses|e-?learning)\b/i],
  ["energy_utilities", /\b(renewable energy|solar|utilities|energy supply)\b/i],
  ["construction_engineering", /\b(construction|civil engineering|contractor)\b/i],
];

export function suggestIndustries(text: string): string[] {
  const scored = INDUSTRY_KEYWORDS.map(([id, re]) => [id, (text.match(new RegExp(re.source, "gi")) ?? []).length] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  return scored
    .map(([id]) => INDUSTRY_CATALOGUE.find((i) => i.id === id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d))
    .map((d) => industryLabel(d.id));
}

/** Pure analysis of the fetched pages — exported for tests. */
export function analysePages(pages: Array<{ url: string; html: string }>): Pick<WebsiteReview, "summary" | "sentenceCount" | "suggestions" | "sources"> {
  const allText = pages.map((p) => stripTags(p.html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " "))).join(" ");
  const sentences: string[] = [];
  for (const page of pages) {
    for (const s of extractSentences(page.html)) {
      if (!sentences.includes(s)) sentences.push(s);
      if (sentences.length >= 5) break;
    }
    if (sentences.length >= 5) break;
  }
  const legalName = extractLegalName(allText);
  const registrationNumber = extractRegistrationNumber(allText);
  const incorporationCountry = extractIncorporationCountry(allText);
  const industries = suggestIndustries(allText);
  const sources: ReviewSource[] = [];
  const home = pages[0]?.url ?? "";
  if (legalName) sources.push({ field: "Legal name", value: legalName, source: home, kind: "website" });
  if (registrationNumber) sources.push({ field: "Registration number", value: registrationNumber, source: home, kind: "website" });
  if (incorporationCountry) sources.push({ field: "Country of incorporation", value: incorporationCountry, source: home, kind: "website" });
  if (industries.length) sources.push({ field: "Industries", value: industries.join("; "), source: home, kind: "website" });
  return {
    // Fewer than two factual sentences is reported as-is; the summary is never padded to reach a target.
    summary: sentences.join(" "),
    sentenceCount: sentences.length,
    suggestions: {
      legalName,
      legalForm: legalFormFromName(legalName),
      registrationNumber,
      incorporationCountry,
      industries: industries.length ? industries : undefined,
    },
    sources,
  };
}

function extraLinks(html: string, base: URL): URL[] {
  const found: URL[] = [];
  for (const m of html.matchAll(/<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = `${m[1]} ${stripTags(m[2])}`;
    if (!/(about|terms|legal|company|imprint|disclaimer)/i.test(label)) continue;
    try {
      const u = new URL(m[1], base);
      if (u.hostname !== base.hostname || !/^https?:$/.test(u.protocol)) continue;
      if (found.some((x) => x.pathname === u.pathname)) continue;
      found.push(u);
      if (found.length >= MAX_EXTRA_PAGES) break;
    } catch {
      /* ignore malformed href */
    }
  }
  return found;
}

const REGISTRY_NOTE = "The company registry could not be checked, so the incorporation date is entered manually.";

export async function reviewWebsite(rawUrl: string): Promise<WebsiteReview> {
  const retrievedAt = new Date().toISOString();
  const empty = (status: ReviewStatus, warnings: string[], sourceUrl = rawUrl): WebsiteReview => ({
    status,
    sourceUrl,
    retrievedAt,
    pagesConsulted: [],
    summary: "",
    sentenceCount: 0,
    suggestions: {},
    sources: [],
    registry: { status: "unavailable", note: REGISTRY_NOTE },
    warnings,
  });

  let start: URL;
  try {
    const withScheme = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    start = assertPublicHttpUrl(withScheme);
  } catch (e) {
    return empty("invalid", [e instanceof Error ? e.message : "Enter a valid website URL."]);
  }

  try {
    const home = await fetchPage(start);
    if (!home) return empty("unreachable", ["The website could not be retrieved. Please describe the activity manually."], start.toString());
    const pages = [home];
    for (const link of extraLinks(home.html, new URL(home.url))) {
      try {
        const page = await fetchPage(link);
        if (page) pages.push(page);
      } catch {
        /* optional supporting pages */
      }
    }
    const analysis = analysePages(pages);
    const insufficient = analysis.sentenceCount < 1;
    return {
      status: insufficient ? "insufficient" : "retrieved",
      sourceUrl: home.url,
      retrievedAt,
      pagesConsulted: pages.map((p) => p.url),
      registry: { status: "unavailable", note: REGISTRY_NOTE },
      warnings: insufficient
        ? ["The website did not give enough factual information. Please write the description yourself."]
        : [],
      ...analysis,
    };
  } catch (e) {
    return empty("unreachable", [e instanceof Error ? e.message : "The website could not be retrieved."], start.toString());
  }
}
