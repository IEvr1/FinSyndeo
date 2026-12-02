/**
 * Shared Private Banking helpers (PB01–PB07): currency selection model, FX rows, name rules.
 * Pure functions — usable from validation, typed-data build, UI and tests.
 */

import { PB_CURRENCIES, currKey } from "./private-banking-config";
import type { CountryPickers, QuestionnaireValues } from "./types";

export const PB_OTHER_CURRENCY_PICKER = "pb-curr-other";
export const PB_MULTICURRENCY_KEY = "pb-curr-multi";
export const PB_EXCLUSIONS_PICKER = "pb-exclusions";
export const PB_SCOPE_TYPES_PICKER = "pb-scope-types";
export const PB_SCOPE_COUNTRIES_PICKER = "pb-scope-countries";

function bool(v: unknown): boolean {
  return v === true;
}

/** Concrete ISO codes: ticked main currencies plus Other currencies. Multicurrency is not a code. */
export function pbSelectedCurrencies(values: QuestionnaireValues, pickers: CountryPickers): string[] {
  const main = PB_CURRENCIES.filter((c) => bool(values[currKey(c)])) as string[];
  const other = (pickers[PB_OTHER_CURRENCY_PICKER] ?? []).map((c) => c.toUpperCase());
  return [...new Set([...main, ...other])];
}

export function pbIsMulticurrency(values: QuestionnaireValues): boolean {
  return bool(values[PB_MULTICURRENCY_KEY]);
}

/** PB06 — FX question applies for multiple selected currencies or a Multicurrency account. */
export function pbFxApplies(values: QuestionnaireValues, pickers: CountryPickers): boolean {
  return pbSelectedCurrencies(values, pickers).length >= 2 || pbIsMulticurrency(values);
}

export type PbFxRow = { source: string; target: string; volume: string; count: string };

export function emptyFxRow(): PbFxRow {
  return { source: "", target: "", volume: "", count: "" };
}

export function parseFxRows(values: QuestionnaireValues): PbFxRow[] {
  const raw = values["pb-fx-rows"];
  if (typeof raw !== "string" || !raw) return [emptyFxRow()];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || !parsed.length) return [emptyFxRow()];
    return parsed.map((r) => ({
      source: String((r as PbFxRow).source ?? ""),
      target: String((r as PbFxRow).target ?? ""),
      volume: String((r as PbFxRow).volume ?? ""),
      count: String((r as PbFxRow).count ?? ""),
    }));
  } catch {
    return [emptyFxRow()];
  }
}

export function serializeFxRows(rows: PbFxRow[]): string {
  return JSON.stringify(rows);
}

/** Names accept spaces, accents, apostrophes and hyphens with no arbitrary length rule. */
export function isAcceptableName(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  return !/[0-9_@#$%^&*()+=<>{}[\]|\\/!?:;"`~]/.test(s);
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
}

/** ISO date (yyyy-mm-dd) strictly in the past. */
export function isPastDate(raw: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const d = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  return d.getTime() < now.getTime() && d.getUTCFullYear() >= 1900;
}

/** Tax-residence shortcut: adds the country, preserving the other selections. */
export function addTaxResidence(current: string[], country: string): string[] {
  return [...new Set([...current, country])].sort();
}

export function removeTaxResidence(current: string[], country: string): string[] {
  return current.filter((c) => c !== country);
}

/** Normalise an institution name/website for exclusion alias matching (server-side only). */
export function normaliseInstitutionKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "")
    .replace(/\.(com|org|net|bank|eu|co\.uk|ch|cy|lu|de|fr)$/i, "")
    .replace(/\b(plc|ltd|limited|sa|ag|gmbh|inc|llc|bank|group|holding|holdings)\b/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}
