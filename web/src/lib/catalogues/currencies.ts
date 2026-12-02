/**
 * G01 — Shared currency convention: EUR, GBP, USD, Multicurrency, structured Other.
 * Store ISO codes; Multicurrency is not a currency code.
 */

export const MAIN_FIAT_CURRENCIES = ["EUR", "GBP", "USD"] as const;
export type MainFiatCurrency = (typeof MAIN_FIAT_CURRENCIES)[number];

/** Applicant two-column grid order: EUR / GBP then USD / Multicurrency; Other follows. */
export const APPLICANT_CURRENCY_GRID = [
  { id: "EUR", label: "EUR", kind: "fiat" as const },
  { id: "GBP", label: "GBP", kind: "fiat" as const },
  { id: "USD", label: "USD", kind: "fiat" as const },
  { id: "MULTICURRENCY", label: "Multicurrency", kind: "multicurrency" as const },
] as const;

/** Provider Private Banking grid: EUR / USD then GBP / Multicurrency. */
export const PROVIDER_PB_CURRENCY_GRID = [
  { id: "EUR", label: "EUR", kind: "fiat" as const },
  { id: "USD", label: "USD", kind: "fiat" as const },
  { id: "GBP", label: "GBP", kind: "fiat" as const },
  { id: "MULTICURRENCY", label: "Multicurrency", kind: "multicurrency" as const },
] as const;

/** Common Other fiat codes searchable under Other (not exhaustive). */
export const OTHER_FIAT_SUGGESTIONS = [
  "CHF",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CZK",
  "HUF",
  "RON",
  "TRY",
  "AED",
  "SAR",
  "JPY",
  "CNY",
  "HKD",
  "SGD",
  "AUD",
  "CAD",
  "NZD",
  "INR",
  "BRL",
  "MXN",
  "ZAR",
] as const;

export type CurrencySelection = {
  /** Selected main fiat ISO codes. */
  fiat: string[];
  /** Multicurrency account requested; requires actual balance currencies. */
  multicurrency: boolean;
  /** Balance currencies when multicurrency is true (ISO codes). */
  multicurrencyBalances: string[];
  /** Additional ISO fiat codes chosen via Other. */
  otherFiat: string[];
};

export function emptyCurrencySelection(): CurrencySelection {
  return { fiat: [], multicurrency: false, multicurrencyBalances: [], otherFiat: [] };
}

/** All concrete ISO codes implied by a selection (excludes MULTICURRENCY token). */
export function concreteCurrencyCodes(sel: CurrencySelection): string[] {
  const codes = new Set<string>();
  for (const c of sel.fiat) {
    if (c && c !== "MULTICURRENCY") codes.add(c.toUpperCase());
  }
  for (const c of sel.otherFiat) {
    if (c) codes.add(c.toUpperCase());
  }
  if (sel.multicurrency) {
    for (const c of sel.multicurrencyBalances) {
      if (c) codes.add(c.toUpperCase());
    }
  }
  return [...codes];
}

export function requiresActualCurrency(sel: CurrencySelection): boolean {
  return concreteCurrencyCodes(sel).length > 0;
}

const ISO_FIAT = /^[A-Z]{3}$/;

export function isValidIsoCurrencyCode(code: string): boolean {
  const c = String(code ?? "").trim().toUpperCase();
  if (!ISO_FIAT.test(c)) return false;
  if (c === "XXX" || c === "XTS") return false;
  return true;
}

/**
 * Format a monetary amount with currency symbol/code and thousands separators.
 * Values remain numeric separately; display only.
 */
export function formatMoney(
  amount: number | null | undefined,
  currency: string,
  opts?: { unknownLabel?: string; locale?: string }
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return opts?.unknownLabel ?? "Unknown";
  }
  const code = currency.toUpperCase();
  try {
    return new Intl.NumberFormat(opts?.locale ?? "en-GB", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toLocaleString(opts?.locale ?? "en-GB")}`;
  }
}

/** Integer minor units (e.g. cents) for payment amounts. */
export function toMinorUnits(amountMajor: number, fractionDigits = 2): number {
  return Math.round(amountMajor * 10 ** fractionDigits);
}

export function fromMinorUnits(minor: number, fractionDigits = 2): number {
  return minor / 10 ** fractionDigits;
}

/** Parse a formatted money string safely; returns null for blank/unknown. */
export function parseFormattedMoney(raw: string): number | null {
  const s = String(raw ?? "").trim();
  if (!s || /^unknown$/i.test(s) || s === "—" || s === "-") return null;
  const cleaned = s.replace(/[^\d.,\-]/g, "").replace(/,/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/* MC05 — maintained ISO 4217 fiat list (active codes). Used to reject invented codes such as ZZZ. */
export const ISO_4217_FIAT_CODES = [
  "AED","AFN","ALL","AMD","ANG","AOA","ARS","AUD","AWG","AZN","BAM","BBD","BDT","BGN","BHD","BIF","BMD","BND","BOB",
  "BRL","BSD","BTN","BWP","BYN","BZD","CAD","CDF","CHF","CLP","CNY","COP","CRC","CUP","CVE","CZK","DJF","DKK","DOP",
  "DZD","EGP","ERN","ETB","EUR","FJD","FKP","GBP","GEL","GHS","GIP","GMD","GNF","GTQ","GYD","HKD","HNL","HTG","HUF",
  "IDR","ILS","INR","IQD","IRR","ISK","JMD","JOD","JPY","KES","KGS","KHR","KMF","KPW","KRW","KWD","KYD","KZT","LAK",
  "LBP","LKR","LRD","LSL","LYD","MAD","MDL","MGA","MKD","MMK","MNT","MOP","MRU","MUR","MVR","MWK","MXN","MYR","MZN",
  "NAD","NGN","NIO","NOK","NPR","NZD","OMR","PAB","PEN","PGK","PHP","PKR","PLN","PYG","QAR","RON","RSD","RUB","RWF",
  "SAR","SBD","SCR","SDG","SEK","SGD","SHP","SLE","SOS","SRD","SSP","STN","SVC","SYP","SZL","THB","TJS","TMT","TND",
  "TOP","TRY","TTD","TWD","TZS","UAH","UGX","USD","UYU","UZS","VES","VND","VUV","WST","XAF","XCD","XOF","XPF","YER",
  "ZAR","ZMW","ZWL",
] as const;

const ISO_4217_SET: ReadonlySet<string> = new Set(ISO_4217_FIAT_CODES);

/** True only for a real ISO 4217 fiat code (crypto tickers and test/invented codes are rejected). */
export function isKnownIsoCurrencyCode(code: string): boolean {
  return ISO_4217_SET.has(String(code ?? "").trim().toUpperCase());
}
