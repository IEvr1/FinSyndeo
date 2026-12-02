/** Applicant private-banking options aligned with provider catalogue / matching-engine labels. */

import { PAYMENT_ROUTES } from "@/lib/provider-apply/config";

/** Baseline account is implicit on this route — not a selectable extra. */
export const PB_BASELINE_ACCOUNT = {
  id: "personal",
  matchLabel: "Personal banking accounts",
  label: "Private banking account",
} as const;

/** PB01/PB04 — minimum expected placement, EUR equivalent. */
export const PB_MIN_PLACEMENT_EUR = 50_000;

/**
 * PB04 additional services. `matchLabel` values are unchanged so matching-engine capability mapping still resolves.
 */
export const PB_SERVICES = [
  { id: "fx", matchLabel: "Foreign exchange (FX)", label: "Foreign exchange" },
  { id: "term_deposit", matchLabel: "Savings / fixed-term deposits", label: "Savings / fixed deposits" },
  { id: "advice", matchLabel: "Investment advisory services", label: "Investment advice" },
  { id: "managed_portfolio", matchLabel: "Discretionary portfolio management", label: "Portfolio management" },
  { id: "custody", matchLabel: "Securities custody", label: "Securities custody" },
  { id: "trading", matchLabel: "Securities trading / execution", label: "Securities execution" },
  { id: "lombard", matchLabel: "Lombard loans / lending against pledged financial assets", label: "Lombard lending" },
  { id: "cards", matchLabel: "Payment cards", label: "Payment cards" },
  { id: "other", matchLabel: "Other", label: "Other additional service" },
] as const;

/** PB01 Quick Check requested-service options (subset mapped onto PB_SERVICES ids). */
export const PB_QC_SERVICES = [
  { id: "term_deposit", label: "Deposit / savings account" },
  { id: "advice", label: "Investment portfolio" },
  { id: "managed_portfolio", label: "Wealth management" },
  { id: "custody", label: "Custody" },
  { id: "lombard", label: "Lombard lending" },
] as const;

/** PB01 Quick Check main source of wealth (maps onto PB_WEALTH_SOURCES ids). */
export const PB_QC_WEALTH = [
  { id: "employment", label: "Employment / professional income" },
  { id: "business", label: "Business ownership" },
  { id: "sale_business", label: "Sale of business" },
  { id: "investments", label: "Investments" },
  { id: "property", label: "Property" },
  { id: "inheritance", label: "Inheritance" },
  { id: "gifts", label: "Gift / family wealth" },
] as const;

export type PbPlacementBand = {
  id: string;
  label: string;
  /** Lower bound in EUR; null = unknown. */
  min: number | null;
  /** Upper bound in EUR; null = open ended / unknown. */
  max: number | null;
  /** Lower bound is exclusive ("Over …"). */
  minExclusive?: boolean;
  /** Upper bound is exclusive ("… to under …"). */
  maxExclusive?: boolean;
};

export const PB_PLACEMENT_BANDS: readonly PbPlacementBand[] = [
  { id: "50k_250k", label: "€50,000 to under €250,000", min: 50_000, max: 250_000, maxExclusive: true },
  { id: "250k_500k", label: "€250,000 to €500,000", min: 250_000, max: 500_000 },
  { id: "500k_1m", label: "Over €500,000 to €1 million", min: 500_000, max: 1_000_000, minExclusive: true },
  { id: "1m_5m", label: "Over €1 million to €5 million", min: 1_000_000, max: 5_000_000, minExclusive: true },
  { id: "5m_plus", label: "Over €5 million", min: 5_000_000, max: null, minExclusive: true },
  { id: "unknown", label: "Not yet known", min: null, max: null },
] as const;

export function placementBandById(id: string): PbPlacementBand | undefined {
  return PB_PLACEMENT_BANDS.find((b) => b.id === id);
}

/** True when a precise EUR amount sits inside the Quick Check band. */
export function amountInPlacementBand(amount: number, band: PbPlacementBand): boolean {
  if (band.min === null) return true;
  if (band.minExclusive ? !(amount > band.min) : !(amount >= band.min)) return false;
  if (band.max === null) return true;
  return band.maxExclusive ? amount < band.max : amount <= band.max;
}

export function placementBandForAmount(amount: number): PbPlacementBand | null {
  if (!Number.isFinite(amount) || amount < PB_MIN_PLACEMENT_EUR) return null;
  return (
    PB_PLACEMENT_BANDS.filter((b) => b.min !== null).find((b) => amountInPlacementBand(amount, b)) ?? null
  );
}

/** Account currencies — main fiat grid. Other ISO codes and Multicurrency sit beside these (G01). */
export const PB_CURRENCIES = ["EUR", "GBP", "USD"] as const;

export const PB_PAYMENT_ROUTES = PAYMENT_ROUTES;

/** PB04 — shared relationship-language list (English, Greek, French, German, Other, No preference). */
export const PB_LANGUAGES = ["English", "Greek", "French", "German", "Other", "No preference"] as const;

export const PB_OCCUPATION = [
  "Employed professional / executive",
  "Business owner / entrepreneur",
  "Self-employed",
  "Investor",
  "Retired",
  "Other",
] as const;

export const PB_WEALTH_SOURCES = [
  { id: "employment", label: "Employment / professional income" },
  { id: "business", label: "Business ownership / dividends" },
  { id: "sale_business", label: "Sale of a business" },
  { id: "investments", label: "Investments" },
  { id: "property", label: "Property income / sale" },
  { id: "inheritance", label: "Inheritance" },
  { id: "gifts", label: "Gift / family wealth" },
  { id: "other", label: "Other" },
] as const;

/** @deprecated Removed from active collection (PB04). Kept for historical typed-data reads. */
export const PB_FUND_SOURCES = [
  ...PB_WEALTH_SOURCES,
  { id: "existing_savings", label: "Existing savings / investments" },
] as const;

/** PB05 — how the account will be funded. */
export const PB_FUND_METHODS = [
  { id: "bank_transfer", label: "Bank transfer" },
  { id: "crypto_wallet", label: "Own funds from a crypto wallet" },
  { id: "unknown", label: "Not yet known" },
] as const;

/** PB05 — bank transfer ownership. Stored values stay compatible with the matching engine ("pb-own-funds"). */
export const PB_BANK_OWNERSHIP = [
  { value: "Yes", label: "Own name" },
  { value: "Joint account including my name", label: "Joint account" },
  { value: "No", label: "Third party" },
] as const;

export const PB_CRYPTO_ORIGINS = [
  { id: "exchange", label: "Exchange / platform" },
  { id: "self_custody", label: "Self-custody wallet" },
] as const;

export const PB_CRYPTO_CONVERSIONS = [
  { id: "fiat", label: "Fiat after conversion" },
  { id: "direct", label: "Direct crypto transfer requested" },
  { id: "unknown", label: "Not yet known" },
] as const;

export const PB_THIRD_PARTY_RELATIONSHIPS = [
  "Employer",
  "My own company",
  "Client/customer",
  "Family member",
  "Other",
  "Not yet known",
] as const;

/** PB05 — activity direction state, preserving unknown and zero as distinct. */
export const PB_ACTIVITY_STATES = [
  { id: "expected", label: "Expected activity" },
  { id: "none", label: "No activity expected" },
  { id: "unknown", label: "Not yet known" },
] as const;

export const PB_INCOMING_PURPOSES = [
  { id: "employment", label: "Employment income" },
  { id: "professional_fees", label: "Professional services" },
  { id: "dividends", label: "Dividends / investments" },
  { id: "property_income", label: "Property income" },
  { id: "family_support", label: "Family support" },
  { id: "own_accounts", label: "Transfers from own accounts" },
  { id: "other", label: "Other" },
] as const;

export const PB_OUTGOING_PURPOSES = [
  { id: "suppliers", label: "Suppliers / services" },
  { id: "living", label: "Living expenses" },
  { id: "family_support", label: "Family support" },
  { id: "investment", label: "Investments" },
  { id: "own_accounts", label: "Transfers to own accounts" },
  { id: "other", label: "Other" },
] as const;

/** Legacy shared purposes — retained for migration reads only. */
export const PB_TRANSFER_PURPOSES = [
  "Employment income",
  "Investment income",
  "Family support",
  "Personal expenses",
  "Transfers between own accounts",
  "Other",
] as const;

/** Count bands (stable ids; labels are currency independent). */
export const PB_COUNT_BANDS = [
  { id: "1-10", label: "1–10" },
  { id: "11-50", label: "11–50" },
  { id: "51-100", label: "51–100" },
  { id: "100+", label: "Above 100" },
] as const;

/** Amount bands in major currency units; labelled in the selected currency (PB05). */
export const PB_AMOUNT_BANDS = [
  { id: "0-50k", from: 0, to: 50_000 },
  { id: "50k-200k", from: 50_000, to: 200_000 },
  { id: "200k-500k", from: 200_000, to: 500_000 },
  { id: "500k-1m", from: 500_000, to: 1_000_000 },
  { id: "1m+", from: 1_000_000, to: null },
] as const;

/** PB06 — FX count bands (same as count bands) and reasons. */
export const PB_FX_REASONS = [
  { id: "personal_expenses", label: "Personal expenses in another currency" },
  { id: "income_other_ccy", label: "Income in another currency" },
  { id: "supplier_client", label: "Supplier payments / client receipts in different currencies" },
  { id: "hedging", label: "Hedging" },
  { id: "speculation", label: "Currency speculation" },
  { id: "other", label: "Other" },
] as const;

export const PB_CRYPTO_REASONS = [
  { id: "long_term", label: "Long-term investment" },
  { id: "diversification", label: "Diversification" },
  { id: "own_wallet", label: "Moving own funds to a crypto wallet" },
  { id: "other", label: "Other" },
] as const;

export const PB_CRYPTO_DESTINATIONS = [
  { id: "self_custody", label: "Self-custody wallet" },
  { id: "exchange", label: "Exchange / platform" },
] as const;

/** PB02 — representative capacities. */
export const PB_REP_CAPACITIES = [
  "Lawyer",
  "Attorney under power of attorney",
  "Family office / adviser",
  "Other",
] as const;

export function formatBandAmount(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString("en-GB")}`;
  }
}

/** Label an amount band in the selected currency (e.g. "Over £50,000–£200,000"). */
export function amountBandLabel(bandId: string, currency: string): string {
  const b = PB_AMOUNT_BANDS.find((x) => x.id === bandId);
  if (!b) return bandId;
  const f = (n: number) => formatBandAmount(n, currency);
  if (b.from === 0) return `Up to ${f(b.to as number)}`;
  if (b.to === null) return `Above ${f(b.from)}`;
  return `Over ${f(b.from)}–${f(b.to)}`;
}

export function countBandLabel(bandId: string): string {
  return PB_COUNT_BANDS.find((b) => b.id === bandId)?.label ?? bandId;
}

export function svcKey(id: string) {
  return `pb-svc:${id}`;
}

export function svcLevelKey(id: string) {
  return `pb-svc-level:${id}`;
}

export function currKey(code: string) {
  return `pb-curr:${code}`;
}

export function currLevelKey(code: string) {
  return `pb-curr-level:${code}`;
}

export function railKey(id: string) {
  return `pb-rail:${id}`;
}

export function wealthKey(id: string) {
  return `pb-wealth:${id}`;
}

export function fundKey(id: string) {
  return `pb-fund:${id}`;
}

export function purposeKey(label: string) {
  return `pb-purpose:${label}`;
}

export function inPurposeKey(id: string) {
  return `pb-in-purpose:${id}`;
}

export function outPurposeKey(id: string) {
  return `pb-out-purpose:${id}`;
}

export function inCountKey(code: string) {
  return `pb-in-count:${code}`;
}

export function inAmountKey(code: string) {
  return `pb-in-amount:${code}`;
}

export function outCountKey(code: string) {
  return `pb-out-count:${code}`;
}

export function outAmountKey(code: string) {
  return `pb-out-amount:${code}`;
}

/** PB05 per-currency direction state ("expected" | "none" | "unknown"). */
export function inStateKey(code: string) {
  return `pb-in-state:${code}`;
}

export function outStateKey(code: string) {
  return `pb-out-state:${code}`;
}

export function fxReasonKey(id: string) {
  return `pb-fx-reason:${id}`;
}

export function cxReasonKey(id: string) {
  return `pb-cx-reason:${id}`;
}

export function railsForCurrency(code: string) {
  return PB_PAYMENT_ROUTES.filter((r) => r.currency === code);
}

export function formatAssessmentRoute(route: string): string {
  const map: Record<string, string> = {
    individual: "Individual — Private banking",
    private: "Individual — Private banking",
    bank: "Legal entity — Business banking",
    merchant: "Legal entity — Merchant services",
    both: "Legal entity — Bank and merchant (legacy)",
    financing: "Legal entity — Financing",
    crypto: "Legal entity — Company digital crypto wallet",
    institution: "Financial institution — Correspondent",
    correspondent: "Financial institution — Correspondent",
  };
  return map[route] ?? route;
}

/** Step ids used by the Private Banking journey. */
export const PB_STEP = {
  quickCheck: 19,
  personal: 20,
  needs: 21,
  background: 22,
  activity: 23,
  contact: 24,
  fxCrypto: 25,
  review: 40,
} as const;
