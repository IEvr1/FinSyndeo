/**
 * FN17 — match requested financing to verified lender offerings.
 *
 * Pure, deterministic and free of I/O so it can run against approved provider offer revisions
 * (provider_offer_revisions) once their data is published. Rules:
 *  - only the lender's approved, active, verified-entity, current-agreement offerings are considered, and only a product
 *    the lender offers DIRECTLY establishes a lending capability (a provider category, referral arrangement or generic
 *    financing note never does). Eligible private debt funds match when their direct offering supports the request;
 *  - each financing tab is its own approved product record: purpose, currency, amount, term and borrower conditions are
 *    read from THAT record only. Policy from another tab applies only when the provider explicitly assigns it to both
 *    offerings; free-text notes never copy or confirm structured criteria;
 *  - essential checks run before scoring. A failed essential excludes; an unresolved essential (notes, case-by-case
 *    terms, a missing applicant fact) asks one targeted clarification and is never a confirmed fit;
 *  - financing, reporting and valuation currencies are kept separate; a documented exchange rate is used only where the
 *    offering's rule permits cross-currency comparison;
 *  - maritime requires explicitly approved vessel financing (project, equipment or general lending never does);
 *  - the complete eligible list is returned (three is the introduction limit, never a results cap).
 */

import { evaluateAuditedYears, evaluateMaritimePurpose, normalizeFinancePurpose } from "./contract/financing";
import { FEE_BANK_MINOR, FEE_NON_BANK_MINOR } from "@/lib/commercial/introduction-fees";

export type Support = "yes" | "no" | "unknown";
export type Outcome = "Pass" | "Fail" | "Unresolved" | "Not applicable";

export type AmountRange = { currency: string; min?: number; max?: number };

export type FinancingProduct = {
  /** Provider financing tab id (each tab has its own approved record). */
  id: string;
  tab: string;
  approved: boolean;
  active: boolean;
  /** The lender itself offers and funds this product. A referral arrangement or generic note is not direct lending. */
  direct: boolean;
  /** Explicit purpose ids this product supports (stable ids from FN03). */
  purposes: string[];
  eligibility: {
    legalForms: string[];
    incorporationCountries: { allow?: string[]; deny?: string[] };
    industries?: Record<string, Support>;
  };
  amount: { policy: "range" | "case_by_case" | "not_specified"; ranges: AmountRange[] };
  term: { policy: "range" | "case_by_case" | "not_specified"; minYears?: number; maxYears?: number };
  /** Months from request to funding (lower bound). */
  leadTimeMonths?: number;
  revenue?: {
    /** Generating revenue required / pre-revenue acceptable / no requirement. */
    requirement: "generating" | "pre_revenue_ok" | "any";
    minTurnover?: { currency: string; amount: number };
  };
  audited?: { requiredConsecutive?: number; requiredYears?: number[] };
  security: {
    policy: "none" | "required" | "case_by_case";
    /** The provider requires the security to be unencumbered. */
    unencumberedRequired?: boolean;
  };
  project?: { structures: string[]; stages: string[] };
  maritime?: {
    vesselPurposes: string[];
    vesselTypes: string[];
    /** Security conditions the lender requires (e.g. vessel_mortgage, insurance_proceeds, charter_earnings, guarantee). */
    requiredSecurity: string[];
  };
  /** Another product id whose policy is explicitly assigned to this product (and vice versa on that record). */
  sharesPolicyWith?: string[];
};

export type FinancingOffering = {
  id: string;
  institutionType: "bank" | "non_bank";
  lenderKind?: "bank" | "private_debt_fund" | "other_lender";
  approved: boolean;
  active: boolean;
  deliveringEntityVerified: boolean;
  agreementCurrent: boolean;
  products: FinancingProduct[];
  /** Documented exchange rates to EUR (versioned elsewhere). Comparison across currencies is used only when present. */
  fx?: { allowComparison: boolean; ratesToEur: Record<string, number> };
};

export type CheckResult = { key: string; outcome: Outcome; essential: boolean; note?: string; ask?: string };

export type FinancingMatch = {
  offeringId: string;
  productId: string | null;
  institutionType: "bank" | "non_bank";
  status: "eligible" | "conditional" | "unsupported";
  /** Fully confirmed for maritime only when explicit vessel financing is approved. */
  maritimeConfirmed: boolean;
  checks: CheckResult[];
  clarifications: string[];
  fit: number | null;
  introductionFeeMinor: number;
};

export type ApplicantFinancing = {
  legalForm: string;
  incorporationCountry: string;
  industries: string[];
  purpose: string;
  amount: number | null;
  financingCurrency: string | null;
  termYears: number | null;
  termUnknown: boolean;
  /** Upper bound of when funding is needed, in months (null = not yet sure). */
  needByMonths: number | null;
  structure: string | null;
  stage: string | null;
  revenueStatus: string | null;
  reportingCurrency: string | null;
  turnover: { amount: number; currency: string | null; year: number | null } | null;
  profit: { amount: number; currency: string | null; year: number | null } | null;
  auditedAvailability: string | null;
  auditedYears: number[];
  securityAvailable: boolean | null;
  pledged: string | null;
  securityTypes?: string[];
  existingFinancing: boolean;
  refinanceTargets: number;
  vessel?: { type: string | null; activity: string | null } | null;
};

const norm = (s: string) => s.trim().toLowerCase();
const inList = (list: string[] | undefined, v: string) => !!list?.some((x) => norm(x) === norm(v));

function check(list: CheckResult[], key: string, outcome: Outcome, o: { essential?: boolean; note?: string; ask?: string } = {}) {
  list.push({ key, outcome, essential: o.essential ?? true, note: o.note, ask: o.ask });
}

/** Policy for a product: its own record, or another tab's record ONLY when explicitly shared by both. */
export function effectivePolicySource(product: FinancingProduct, offering: FinancingOffering): FinancingProduct {
  for (const otherId of product.sharesPolicyWith ?? []) {
    const other = offering.products.find((p) => p.id === otherId);
    if (other && (other.sharesPolicyWith ?? []).includes(product.id) && other.approved && other.active) return other;
  }
  return product;
}

function convert(amount: number, from: string, to: string, fx: FinancingOffering["fx"]): number | null {
  if (from === to) return amount;
  if (!fx?.allowComparison) return null;
  const a = fx.ratesToEur[from];
  const b = fx.ratesToEur[to];
  if (!a || !b) return null;
  return (amount * a) / b;
}

function amountCheck(policy: FinancingProduct, a: ApplicantFinancing, fx: FinancingOffering["fx"]): CheckResult {
  const key = "amount";
  if (a.amount === null || !a.financingCurrency) return { key, outcome: "Unresolved", essential: true, ask: "Confirm the financing amount and currency." };
  if (policy.amount.policy !== "range") {
    return {
      key,
      outcome: "Unresolved",
      essential: true,
      note: "Amount policy is case by case or not specified.",
      ask: "Does the lender's amount limit allow this request?",
    };
  }
  // Same-currency range first; a range in another currency is compared only through a documented exchange rate.
  const same = policy.amount.ranges.find((r) => r.currency === a.financingCurrency);
  const candidate = same ?? policy.amount.ranges[0];
  if (!candidate) return { key, outcome: "Unresolved", essential: true, ask: "Confirm the lender's amount range." };
  const value = same ? a.amount : convert(a.amount, a.financingCurrency, candidate.currency, fx);
  if (value === null) {
    return {
      key,
      outcome: "Unresolved",
      essential: true,
      note: `Range is in ${candidate.currency}; the request is in ${a.financingCurrency} and no documented exchange rule applies.`,
      ask: `Does the lender's amount range apply to a request in ${a.financingCurrency}?`,
    };
  }
  if (candidate.min !== undefined && value < candidate.min) return { key, outcome: "Fail", essential: true };
  if (candidate.max !== undefined && value > candidate.max) return { key, outcome: "Fail", essential: true };
  return { key, outcome: "Pass", essential: true };
}

function evaluateProduct(
  offering: FinancingOffering,
  product: FinancingProduct,
  a: ApplicantFinancing
): { checks: CheckResult[]; maritimeConfirmed: boolean } {
  const checks: CheckResult[] = [];
  const policy = effectivePolicySource(product, offering);
  const purpose = normalizeFinancePurpose(a.purpose);

  // Direct lending capability and product usability.
  check(checks, "product.usable", product.approved && product.active ? "Pass" : "Fail");
  check(checks, "product.direct", product.direct ? "Pass" : "Fail", {
    note: product.direct ? undefined : "A provider category, referral arrangement or generic financing note is not a lending capability.",
  });

  // Purpose: explicit support only. Maritime never rides on project / equipment / general lending.
  let maritimeConfirmed = false;
  if (purpose === "other" || purpose === "") {
    check(checks, "purpose", "Unresolved", { ask: "The Other purpose needs targeted review for a supported product." });
  } else if (purpose === "maritime_vessel_finance") {
    const o = evaluateMaritimePurpose(purpose, product.purposes);
    check(checks, "purpose.maritime", o === "Pass" ? "Pass" : "Fail", {
      note: o === "Pass" ? undefined : "Explicitly approved vessel financing is required.",
    });
    maritimeConfirmed = o === "Pass";
  } else {
    check(checks, "purpose", evaluateMaritimePurpose(purpose, product.purposes) === "Pass" ? "Pass" : "Fail");
  }

  // Borrower eligibility from THIS product's record.
  check(
    checks,
    "legalForm",
    policy.eligibility.legalForms.length === 0 ? "Unresolved" : inList(policy.eligibility.legalForms, a.legalForm) ? "Pass" : "Fail"
  );
  const inc = policy.eligibility.incorporationCountries;
  const denied = inList(inc.deny, a.incorporationCountry);
  const allowed = !inc.allow?.length || inList(inc.allow, a.incorporationCountry);
  check(checks, "geography", denied || !allowed ? "Fail" : "Pass");
  for (const id of a.industries) {
    const s = policy.eligibility.industries?.[id];
    if (s !== undefined) check(checks, `industry.${id}`, s === "yes" ? "Pass" : s === "no" ? "Fail" : "Unresolved");
  }

  // Amount and financing currency (separate from reporting/valuation currency).
  checks.push(amountCheck(policy, a, offering.fx));

  // Term.
  if (policy.term.policy === "range" && (policy.term.minYears !== undefined || policy.term.maxYears !== undefined)) {
    if (a.termUnknown || a.termYears === null) {
      check(checks, "term", "Unresolved", { ask: "Is a repayment term within the lender's range acceptable?", note: "Unknown is never a confirmed compatible term." });
    } else if (
      (policy.term.minYears !== undefined && a.termYears < policy.term.minYears) ||
      (policy.term.maxYears !== undefined && a.termYears > policy.term.maxYears)
    ) {
      check(checks, "term", "Fail");
    } else check(checks, "term", "Pass");
  } else if (policy.term.policy !== "range") {
    check(checks, "term", "Unresolved", { essential: false, ask: "Can the lender confirm the repayment term?" });
  }

  // Timing.
  if (product.leadTimeMonths !== undefined) {
    if (a.needByMonths === null) check(checks, "timing", "Unresolved", { essential: false, ask: "When is funding needed?" });
    else check(checks, "timing", product.leadTimeMonths <= a.needByMonths ? "Pass" : "Fail", { essential: false });
  }

  // Revenue status, turnover year/currency. Pre-revenue, zero and unavailable stay distinct.
  if (policy.revenue && policy.revenue.requirement !== "any") {
    const status = a.revenueStatus ?? "";
    if (policy.revenue.requirement === "generating") {
      check(
        checks,
        "revenue.status",
        status === "Generating revenue" ? "Pass" : status === "Pre-revenue / no revenue yet" ? "Fail" : "Unresolved",
        { ask: "Is the company generating revenue?" }
      );
    }
  }
  const min = policy.revenue?.minTurnover;
  if (min) {
    const t = a.turnover;
    if (a.revenueStatus === "Information not yet available" || a.revenueStatus === "Pre-revenue / no revenue yet" || !t || !t.currency || !t.year) {
      check(checks, "revenue.turnover", a.revenueStatus === "Pre-revenue / no revenue yet" ? "Fail" : "Unresolved", {
        ask: "Provide turnover with its financial year and currency.",
      });
    } else {
      const v = convert(t.amount, t.currency, min.currency, offering.fx);
      check(checks, "revenue.turnover", v === null ? "Unresolved" : v >= min.amount ? "Pass" : "Fail", {
        ask: v === null ? `Turnover is in ${t.currency}; the threshold is in ${min.currency}.` : undefined,
      });
    }
  }

  // Audited statements: availability and the ACTUAL selected years.
  if (policy.audited && (policy.audited.requiredConsecutive || policy.audited.requiredYears?.length)) {
    if (a.auditedAvailability === "Yes" && a.auditedYears.length) {
      check(
        checks,
        "audited",
        evaluateAuditedYears({
          availableYears: a.auditedYears,
          requiredConsecutive: policy.audited.requiredConsecutive,
          requiredYears: policy.audited.requiredYears,
        })
      );
    } else if (a.auditedAvailability === "No") check(checks, "audited", "Fail");
    else check(checks, "audited", "Unresolved", { ask: "Confirm which audited financial years are available." });
  }

  // Security: confirmed collateral/guarantees and pledge status.
  if (policy.security.policy !== "none") {
    if (a.securityAvailable === true) {
      if (policy.security.unencumberedRequired) {
        const p = a.pledged;
        check(checks, "security.unencumbered", p === "No" ? "Pass" : p === "Yes" ? "Fail" : "Unresolved", {
          ask: "Are the assets free of existing pledges?",
          note: p === "Partly" || p === "Not sure" ? "Partly / Not sure is unresolved, not unencumbered." : undefined,
        });
      } else check(checks, "security", "Pass");
    } else if (a.securityAvailable === false) {
      check(checks, "security", policy.security.policy === "required" ? "Fail" : "Unresolved", {
        note: "No security is not confirmed lender acceptance of unsecured financing.",
        ask: "Would the lender consider unsecured financing?",
      });
    } else check(checks, "security", "Unresolved", { ask: "Are guarantees or assets available?" });
  }

  // Project: structure (combined structure needs a combined offering), stage.
  if (purpose === "project_finance" && product.project) {
    const s = a.structure;
    if (!s) check(checks, "project.structure", "Unresolved", { ask: "Confirm the primary financing structure." });
    else if (s === "Open to discussion") check(checks, "project.structure", product.project.structures.length ? "Pass" : "Unresolved");
    else check(checks, "project.structure", inList(product.project.structures, s) ? "Pass" : "Fail");
    if (a.stage && product.project.stages.length) {
      check(checks, "project.stage", inList(product.project.stages, a.stage) ? "Pass" : "Fail", { essential: false });
    }
  }

  // Maritime: vessel purpose/type and the lender's confirmed security conditions.
  if (purpose === "maritime_vessel_finance" && product.maritime) {
    const m = product.maritime;
    if (a.vessel?.type) check(checks, "maritime.vesselType", !m.vesselTypes.length || inList(m.vesselTypes, a.vessel.type) ? "Pass" : "Fail");
    else if (m.vesselTypes.length) check(checks, "maritime.vesselType", "Unresolved", { ask: "What type of vessel is involved?" });
    if (a.vessel?.activity && m.vesselPurposes.length) {
      check(checks, "maritime.vesselPurpose", inList(m.vesselPurposes, a.vessel.activity) ? "Pass" : "Fail", { essential: false });
    }
    for (const req of m.requiredSecurity) {
      check(checks, `maritime.security.${req}`, a.securityTypes?.includes(req) ? "Pass" : "Unresolved", {
        ask: `Can ${req.replace(/_/g, " ")} be provided?`,
      });
    }
  }

  // Refinancing: explicitly selected declared facilities.
  if (purpose === "refinancing") {
    check(checks, "refinancing.targets", a.existingFinancing && a.refinanceTargets > 0 ? "Pass" : "Unresolved", {
      essential: false,
      ask: "Which declared facilities would be refinanced?",
    });
  }
  return { checks, maritimeConfirmed };
}

export function matchFinancingOffering(offering: FinancingOffering, a: ApplicantFinancing): FinancingMatch {
  const usable = offering.approved && offering.active && offering.deliveringEntityVerified && offering.agreementCurrent;
  const feeMinor = offering.institutionType === "bank" ? FEE_BANK_MINOR : FEE_NON_BANK_MINOR;
  if (!usable || offering.products.length === 0) {
    return {
      offeringId: offering.id,
      productId: null,
      institutionType: offering.institutionType,
      status: "unsupported",
      maritimeConfirmed: false,
      checks: [{ key: "offering.usable", outcome: "Fail", essential: true, note: "Offering is not approved, active, verified and covered by a current agreement." }],
      clarifications: [],
      fit: null,
      introductionFeeMinor: feeMinor,
    };
  }

  // Each tab is evaluated against its own record; the best product decides.
  let best: { product: FinancingProduct; checks: CheckResult[]; maritimeConfirmed: boolean; rank: number } | null = null;
  for (const product of offering.products) {
    const r = evaluateProduct(offering, product, a);
    const essential = r.checks.filter((c) => c.essential);
    const failed = essential.some((c) => c.outcome === "Fail");
    const unresolved = essential.filter((c) => c.outcome === "Unresolved").length;
    const rank = failed ? 100 + essential.filter((c) => c.outcome === "Fail").length : unresolved;
    if (!best || rank < best.rank) best = { product, ...r, rank };
  }
  const { product, checks, maritimeConfirmed } = best!;
  const essential = checks.filter((c) => c.essential);
  const failed = essential.some((c) => c.outcome === "Fail");
  const unresolved = essential.filter((c) => c.outcome === "Unresolved");
  const status: FinancingMatch["status"] = failed ? "unsupported" : unresolved.length ? "conditional" : "eligible";

  // Scoring starts only after essentials; unresolved items lower the fit.
  let fit: number | null = null;
  if (!failed) {
    const soft = checks.filter((c) => !c.essential);
    let score = 100 - unresolved.length * 10;
    score -= soft.filter((c) => c.outcome === "Fail").length * 8;
    score -= soft.filter((c) => c.outcome === "Unresolved").length * 3;
    if (offering.lenderKind === "private_debt_fund") score -= 0; // fund offers are eligible on the same terms as any lender
    fit = Math.max(0, Math.min(100, score));
  }
  return {
    offeringId: offering.id,
    productId: product.id,
    institutionType: offering.institutionType,
    status,
    maritimeConfirmed: status === "eligible" && maritimeConfirmed,
    checks,
    clarifications: [...new Set(unresolved.map((c) => c.ask ?? `Confirm ${c.key}`))],
    fit,
    introductionFeeMinor: feeMinor,
  };
}

/** Evaluate every offering and return the COMPLETE eligible list (no cap at three), best fit first. */
export function matchAllFinancingOfferings(offerings: FinancingOffering[], a: ApplicantFinancing) {
  const all = offerings.map((o) => matchFinancingOffering(o, a));
  const sorter = (x: FinancingMatch, y: FinancingMatch) => (y.fit ?? 0) - (x.fit ?? 0);
  return {
    all,
    eligible: all.filter((m) => m.status === "eligible").sort(sorter),
    conditional: all.filter((m) => m.status === "conditional").sort(sorter),
  };
}

const NEED_BY_MONTHS: Record<string, number | null> = {
  as_soon_as_practical: 1,
  within_1_3_months: 3,
  within_3_6_months: 6,
  within_6_12_months: 12,
  not_yet_sure: null,
};

/** Maps the typed financing record (buildTypedData) onto the evaluator's applicant input. */
export function applicantFinancingFromTyped(typed: Record<string, unknown>, now = new Date()): ApplicantFinancing {
  type M = Record<string, unknown>;
  const applicant = (typed.applicant ?? {}) as M;
  const business = (typed.business ?? {}) as M;
  const req = (((typed.requirements ?? {}) as M).finance ?? {}) as M;
  const t = req.timeline as string | undefined;
  let needBy: number | null = t && t in NEED_BY_MONTHS ? NEED_BY_MONTHS[t] : null;
  if (t === "specific_date" && typeof req.requiredDate === "string") {
    const d = new Date(`${req.requiredDate}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) needBy = Math.max(0, Math.ceil((d.getTime() - now.getTime()) / (30 * 86_400_000)));
  }
  const sec = (req.security ?? null) as M | null;
  const turnover = (req.turnover ?? null) as M | null;
  const profit = (req.profit ?? null) as M | null;
  const vessel = (req.vessel ?? null) as M | null;
  return {
    legalForm: String(applicant.entityType ?? ""),
    incorporationCountry: String(applicant.jurisdiction ?? ""),
    industries: (business.industries as string[] | undefined) ?? [],
    purpose: String(req.purpose ?? ""),
    amount: typeof req.amount === "number" ? req.amount : null,
    financingCurrency: (req.financingCurrency as string | null) ?? null,
    termYears: typeof req.termYears === "number" ? req.termYears : null,
    termUnknown: req.termUnknown === true,
    needByMonths: needBy,
    structure: (req.structure as string | null) ?? null,
    stage: (req.stage as string | null) ?? null,
    revenueStatus: (req.revenueStatus as string | null) ?? null,
    reportingCurrency: (req.reportingCurrency as string | null) ?? null,
    turnover: turnover
      ? { amount: Number(turnover.amount), currency: (turnover.currency as string | null) ?? null, year: (turnover.year as number | null) ?? null }
      : null,
    profit: profit
      ? { amount: Number(profit.amount), currency: (profit.currency as string | null) ?? null, year: (profit.year as number | null) ?? null }
      : null,
    auditedAvailability: (req.auditedAvailability as string | null) ?? null,
    auditedYears: (req.auditedYears as number[] | undefined) ?? [],
    securityAvailable: req.securityAvailable === true ? true : req.securityAvailable === false ? false : null,
    pledged: sec ? ((sec.pledged as string | null) ?? null) : null,
    existingFinancing: req.existingFinancing === true,
    refinanceTargets: ((req.refinanceTargets as unknown[] | undefined) ?? []).length,
    vessel: vessel ? { type: (vessel.type as string | null) ?? null, activity: (vessel.activity as string | null) ?? null } : null,
  };
}
