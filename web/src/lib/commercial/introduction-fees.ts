/**
 * G06 — Introduction fee / allowance commercial controls.
 *
 * - First available non-bank account/service introduction is free
 * - Subsequent non-bank introductions: €50 each
 * - Every bank introduction: €250 irrespective of order
 * - Bank leaves unused free non-bank entitlement intact
 * - Tools/infrastructure: always free; do not consume free non-bank entitlement;
 *   still count toward max three confirmed opportunities
 * - Max three simultaneous introduction opportunities
 * - Each used opportunity renews independently after 30 days
 * - Basket addition uses no allowance
 */

export const MAX_INTRODUCTION_OPPORTUNITIES = 3;
export const RENEWAL_DAYS = 30;

export const FEE_BANK_MINOR = 25000; // €250
export const FEE_NON_BANK_MINOR = 5000; // €50
export const FEE_TOOLS_MINOR = 0;
export const FEE_CURRENCY = "EUR";

export type InstitutionCommercialClass = "bank" | "non_bank" | "tools";

export type OpportunitySlot = {
  id: string;
  class: InstitutionCommercialClass;
  /** When the opportunity was confirmed (free request or paid confirmation). */
  usedAt: string; // ISO
  /** When this slot becomes available again. */
  renewsAt: string; // ISO
  status: "active" | "renewed" | "refunded" | "replaced";
};

export type AllowanceState = {
  slots: OpportunitySlot[];
  /** True until first free non-bank account/service intro is consumed (not tools). */
  freeNonBankAvailable: boolean;
};

export function classifyInstitution(input: {
  institutionType?: string | null;
  productFamily?: string | null;
  isToolsInfrastructure?: boolean;
}): InstitutionCommercialClass {
  if (input.isToolsInfrastructure) return "tools";
  const t = `${input.institutionType ?? ""} ${input.productFamily ?? ""}`.toLowerCase();
  if (
    /\bbank\b/.test(t) ||
    t.includes("private banking") ||
    t.includes("credit institution") ||
    t.includes("correspondent")
  ) {
    return "bank";
  }
  if (
    t.includes("tool") ||
    t.includes("infrastructure") ||
    t.includes("software") ||
    t.includes("saas")
  ) {
    return "tools";
  }
  return "non_bank";
}

export function addDaysIso(from: Date, days: number): string {
  const d = new Date(from.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

export function activeSlots(state: AllowanceState, now = new Date()): OpportunitySlot[] {
  return state.slots.filter((s) => {
    if (s.status === "refunded") return false;
    if (s.status === "replaced") return false;
    return new Date(s.renewsAt).getTime() > now.getTime();
  });
}

export function availableOpportunityCount(state: AllowanceState, now = new Date()): number {
  return Math.max(0, MAX_INTRODUCTION_OPPORTUNITIES - activeSlots(state, now).length);
}

export function feeForIntroduction(
  klass: InstitutionCommercialClass,
  state: AllowanceState
): { amountMinor: number; entitlementType: "free" | "paid"; consumesFreeNonBank: boolean } {
  if (klass === "tools") {
    return { amountMinor: FEE_TOOLS_MINOR, entitlementType: "free", consumesFreeNonBank: false };
  }
  if (klass === "bank") {
    return { amountMinor: FEE_BANK_MINOR, entitlementType: "paid", consumesFreeNonBank: false };
  }
  // non_bank
  if (state.freeNonBankAvailable) {
    return { amountMinor: 0, entitlementType: "free", consumesFreeNonBank: true };
  }
  return {
    amountMinor: FEE_NON_BANK_MINOR,
    entitlementType: "paid",
    consumesFreeNonBank: false,
  };
}

export function formatFeeMinor(amountMinor: number): string {
  if (amountMinor <= 0) return "Free";
  const major = amountMinor / 100;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: FEE_CURRENCY,
    maximumFractionDigits: 0,
  }).format(major);
}

export function feeSummaryCopy(): string {
  return "First available non-bank introduction free; further non-bank introductions €50 each; bank introductions €250 each; up to three introduction opportunities. Tools/infrastructure introductions are free.";
}

/** Basket pricing preview — does not mutate allowance. */
export function priceBasket(
  items: InstitutionCommercialClass[],
  initial: AllowanceState
): {
  lines: Array<{ class: InstitutionCommercialClass; amountMinor: number; entitlementType: "free" | "paid" }>;
  totalMinor: number;
  freeNonBankRemaining: boolean;
} {
  let freeNonBank = initial.freeNonBankAvailable;
  const lines: Array<{
    class: InstitutionCommercialClass;
    amountMinor: number;
    entitlementType: "free" | "paid";
  }> = [];
  let total = 0;
  for (const klass of items) {
    const fee = feeForIntroduction(klass, { ...initial, freeNonBankAvailable: freeNonBank, slots: initial.slots });
    lines.push({ class: klass, amountMinor: fee.amountMinor, entitlementType: fee.entitlementType });
    total += fee.amountMinor;
    if (fee.consumesFreeNonBank) freeNonBank = false;
  }
  return { lines, totalMinor: total, freeNonBankRemaining: freeNonBank };
}
