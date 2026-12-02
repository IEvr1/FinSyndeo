/**
 * MC13 — match applicant requirements to verified Merchant acquiring offerings.
 *
 * Pure, deterministic and free of I/O so it can run against approved provider offer revisions (provider_offer_revisions)
 * once their data is published. Rules:
 *  - only approved, active offerings with a verified delivering entity, relevant authorisation/territory and a current
 *    agreement are considered at all;
 *  - eligibility (essential checks) is evaluated before any ranking; a failed essential excludes; an unresolved
 *    essential asks one targeted clarification; Good to have only changes the fit score;
 *  - blank or inferred support is never a confirmed pass; processing currencies, settlement currencies, markets and
 *    method shares are kept separate; open banking, local payments and wire transfers are distinct methods;
 *  - the complete eligible list is returned (three is the introduction-opportunity limit, never a results cap).
 */

import { REGION_CATALOGUE } from "@/lib/catalogues/regions";
import { countryToCode } from "@/lib/questionnaire/merchant-helpers";

export type Support = "yes" | "no" | "unknown";
export type Outcome = "Pass" | "Fail" | "Unresolved" | "Not applicable";

export type MerchantOffering = {
  id: string;
  institutionType: "bank" | "non_bank";
  approved: boolean;
  active: boolean;
  /** Verified delivering entity with relevant authorisation. */
  deliveringEntityVerified: boolean;
  /** Territories the entity is authorised to serve (country names or region labels). Empty = not confirmed. */
  authorisedTerritories: string[];
  agreementCurrent: boolean;
  eligibility: {
    legalForms: string[];
    incorporationCountries: { allow?: string[]; deny?: string[] };
    /** Industry id -> support. Every applicable industry must be supported. */
    industries: Record<string, Support>;
    /** Licence jurisdictions accepted for licensed activities. */
    licenceJurisdictions?: string[] | "any";
  };
  /** Fixed route requirements. */
  remoteOnboarding: Support;
  english: Support;
  channels: { online: Support; pos: Support; posCountries?: string[]; maxTerminals?: number };
  salesModels: { own: Support; marketplace: Support };
  fulfilment?: { maxDaysBand: string[] | "any" };
  gateways?: { verified: boolean; compatible: string[] };
  methods: Partial<
    Record<
      "cards" | "ewallets" | "wire" | "local_a2a" | "open_banking" | "crypto",
      {
        supported: Support;
        currencies?: string[] | "any";
        /** Countries in which this method is available (undefined = no country restriction). */
        countries?: string[];
        localMethods?: string[];
      }
    >
  >;
  markets: { countries: string[] | "all"; blockedCountries?: string[] };
  cards?: {
    minMonthlyVolumeEur?: number;
    maxMonthlyVolumeEur?: number;
    maxMonthlyCount?: number;
    historyMonthsRequired?: number;
    newMerchant?: Support | "case_by_case";
    /** Monthly chargeback ratio limit (%): comparable only with a monthly applicant ratio. */
    maxChargebackRatioPercent?: number;
    pciRequired?: boolean;
  };
  settlement: {
    /** Currency -> payout rails the provider can use. */
    fiat: Record<string, string[]>;
    /** Approved asset/network pairs. When `pairsKnown` is false only separate lists exist and no pair can be assumed. */
    cryptoPairs: Array<{ asset: string; network: string }>;
    pairsKnown: boolean;
    supportsSplit: Support;
    /** Crypto acceptance from customers and crypto settlement are separate capabilities. */
    cryptoSettlement: Support;
  };
  euSubsidiary: {
    policy: "none" | "parent_only" | "subsidiary_only" | "both" | "case_by_case";
    conditionsConfirmed: boolean;
  };
  /** Optional free text systems the provider supports (CRM etc.); affects fit only. */
  supportedSystems?: string[];
  /** Good-to-have (preferred) features for fit. */
  preferred?: Record<string, boolean>;
};

export type CheckResult = {
  key: string;
  outcome: Outcome;
  essential: boolean;
  note?: string;
  /** A single targeted clarification question when unresolved (never provider-identifying). */
  ask?: string;
};

export type MerchantMatch = {
  offeringId: string;
  institutionType: "bank" | "non_bank";
  status: "eligible" | "conditional" | "unsupported";
  checks: CheckResult[];
  clarifications: string[];
  /** Entity the provider can serve (EU subsidiary option). */
  servesEntity: "parent" | "subsidiary" | "both" | null;
  /** Preference scoring starts only after essential checks. */
  fit: number | null;
  /** Estimated average ticket from monthly volume / count (an estimate only). */
  averageTicketEstimateEur: number | null;
};

/** Applicant requirements, as emitted by buildTypedData for the merchant route. */
export type ApplicantMerchant = {
  legalForm: string;
  incorporationCountry: string;
  industries: string[];
  licenceJurisdiction?: string | null;
  licenceRequired: boolean;
  channels: { online: boolean; pos: boolean };
  pos?: { storeCountries: string[]; countriesNotDecided: boolean; terminals: number | null } | null;
  salesModel: string;
  fulfilment: string;
  gateway?: { name: string; level: "essential" | "preferred" | "not_required" } | null;
  crmSystem?: string | null;
  markets: Array<{ kind: "country" | "region"; name: string; sharePercent: number; countries: string[] }>;
  methods: Array<{
    id: "cards" | "ewallets" | "wire" | "local_a2a" | "open_banking" | "crypto";
    sharePercent: number;
    currencies: string[];
    local?: Array<{ name: string; currencies: string[] }> | null;
  }>;
  cards?: { monthlyVolumeEur: number | null; monthlyCount: number | null; unknown: boolean } | null;
  history: {
    status: string;
    months: number | null;
    chargebacks: Array<{ month: string; unavailable: boolean; ratioPercent: number | null }>;
  };
  settlement: {
    type: string;
    mode: string | null;
    split: { fiat: number; crypto: number } | null;
    fiat: Array<{ currency: string; rails: string[]; notSure: boolean }>;
    cryptoPairs: Array<{ asset: string; network: string }>;
    walletReady: string | null;
  };
  euSubsidiary: { includeInAssessment: boolean } | null;
  pciKnown?: boolean;
};

const norm = (s: string) => s.trim().toLowerCase();
const inList = (list: string[] | undefined, v: string) => !!list?.some((x) => norm(x) === norm(v));

function check(
  list: CheckResult[],
  key: string,
  outcome: Outcome,
  opts: { essential?: boolean; note?: string; ask?: string } = {}
) {
  list.push({ key, outcome, essential: opts.essential ?? true, note: opts.note, ask: opts.ask });
}

function supportOutcome(s: Support | undefined): Outcome {
  return s === "yes" ? "Pass" : s === "no" ? "Fail" : "Unresolved";
}

/** Country name or ISO alpha-2 code -> ISO code (null when unrecognised). */
function asCode(x: string): string | null {
  const t = x.trim();
  return /^[A-Za-z]{2}$/.test(t) ? t.toUpperCase() : countryToCode(t);
}

/** Codes covered by a territory list: region labels expand through the versioned catalogue; names/codes map to codes. */
export function codesCovered(territories: string[] | undefined): Set<string> {
  const out = new Set<string>();
  for (const t of territories ?? []) {
    const region = REGION_CATALOGUE.find((r) => norm(r.label) === norm(t));
    if (region) region.countryCodes.forEach((c) => out.add(c.toUpperCase()));
    else {
      const c = asCode(t);
      if (c) out.add(c);
    }
  }
  return out;
}

export function territoryCoversCountries(territories: string[], countries: string[]): Outcome {
  if (!territories.length) return "Unresolved";
  const covered = codesCovered(territories);
  const codes = countries.map((c) => asCode(c) ?? c.toUpperCase());
  const hit = codes.filter((c) => covered.has(c));
  if (hit.length === codes.length) return "Pass";
  return hit.length === 0 ? "Fail" : "Unresolved";
}
export function matchMerchantOffering(offering: MerchantOffering, a: ApplicantMerchant): MerchantMatch {
  const checks: CheckResult[] = [];
  let servesEntity: MerchantMatch["servesEntity"] = null;

  // 0. The offering itself must be usable: approved, active, verified entity/authorisation, current agreement.
  const usable =
    offering.approved && offering.active && offering.deliveringEntityVerified && offering.agreementCurrent;
  check(checks, "offering.usable", usable ? "Pass" : "Fail", {
    note: usable ? undefined : "Offering is not approved, active, verified and covered by a current agreement.",
  });

  // 1. Fixed route requirements: remote onboarding and English.
  check(checks, "onboarding.remote", supportOutcome(offering.remoteOnboarding), { ask: "Is fully remote onboarding available?" });
  check(checks, "onboarding.english", supportOutcome(offering.english), { ask: "Is onboarding available in English?" });

  // 2. Legal form, incorporation, industry and licence are matched separately from customer markets.
  check(checks, "legalForm", offering.eligibility.legalForms.length === 0 ? "Unresolved" : inList(offering.eligibility.legalForms, a.legalForm) ? "Pass" : "Fail");
  const inc = offering.eligibility.incorporationCountries;
  const denied = inList(inc.deny, a.incorporationCountry);
  const allowed = !inc.allow?.length || inList(inc.allow, a.incorporationCountry);
  check(checks, "incorporation", denied || !allowed ? "Fail" : "Pass");
  for (const id of a.industries) {
    const s = offering.eligibility.industries[id];
    check(checks, `industry.${id}`, supportOutcome(s));
  }
  if (a.licenceRequired) {
    const j = offering.eligibility.licenceJurisdictions;
    if (!a.licenceJurisdiction) check(checks, "licence.jurisdiction", "Unresolved", { ask: "Which jurisdiction issued the licence?" });
    else if (j === "any") check(checks, "licence.jurisdiction", "Pass");
    else if (!j) check(checks, "licence.jurisdiction", "Unresolved");
    else check(checks, "licence.jurisdiction", inList(j, a.licenceJurisdiction) ? "Pass" : "Fail");
  }

  // 3. Territory: the authorised territory must cover the markets that carry a positive share.
  const marketCountries = [...new Set(a.markets.flatMap((m) => m.countries))];
  if (offering.markets.countries === "all") {
    const blockedSet = codesCovered(offering.markets.blockedCountries);
    const blocked = marketCountries.filter((c) => blockedSet.has(asCode(c) ?? c.toUpperCase()));
    check(checks, "markets.territory", blocked.length ? (blocked.length === marketCountries.length ? "Fail" : "Unresolved") : "Pass");
  } else {
    check(checks, "markets.territory", territoryCoversCountries(offering.markets.countries, marketCountries));
  }
  check(checks, "authorisation.territory", offering.authorisedTerritories.length ? "Pass" : "Unresolved");

  // 4. Channels: Online / POS, POS geography and terminal conditions, sales model, fulfilment.
  if (a.channels.online) check(checks, "channel.online", supportOutcome(offering.channels.online));
  if (a.channels.pos) {
    check(checks, "channel.pos", supportOutcome(offering.channels.pos));
    if (a.pos?.countriesNotDecided || !a.pos?.storeCountries.length) {
      check(checks, "pos.countries", "Unresolved", { ask: "In which countries will the physical stores be?" });
    } else if (!offering.channels.posCountries?.length) {
      check(checks, "pos.countries", "Unresolved");
    } else {
      const served = codesCovered(offering.channels.posCountries);
      const missing = a.pos.storeCountries.filter((c) => !served.has(asCode(c) ?? c.toUpperCase()));
      check(checks, "pos.countries", missing.length ? "Fail" : "Pass");
    }
    if (a.pos?.terminals != null && offering.channels.maxTerminals != null) {
      check(checks, "pos.terminals", a.pos.terminals <= offering.channels.maxTerminals ? "Pass" : "Fail");
    }
  }
  if (a.salesModel === "marketplace" || a.salesModel === "both") {
    check(checks, "salesModel.marketplace", supportOutcome(offering.salesModels.marketplace));
  } else if (a.salesModel === "own") {
    check(checks, "salesModel.own", supportOutcome(offering.salesModels.own));
  }
  if (offering.fulfilment && offering.fulfilment.maxDaysBand !== "any" && a.fulfilment) {
    check(checks, "fulfilment", offering.fulfilment.maxDaysBand.includes(a.fulfilment) ? "Pass" : "Fail");
  }

  // 5. Gateway: a verified compatibility is required only when the applicant marks it Must keep.
  if (a.gateway?.name && a.gateway.level === "essential") {
    if (!offering.gateways?.verified) check(checks, "gateway.compatible", "Unresolved", { ask: "Is your existing gateway supported?" });
    else check(checks, "gateway.compatible", inList(offering.gateways.compatible, a.gateway.name) ? "Pass" : "Fail");
  }

  // 6. Methods: each requested method and its actual currencies; shares never imply every method in every market.
  for (const m of a.methods) {
    const def = offering.methods[m.id];
    check(checks, `method.${m.id}`, supportOutcome(def?.supported));
    if (!def || def.supported !== "yes") continue;
    const requested = m.id === "local_a2a" ? (m.local ?? []).flatMap((l) => l.currencies) : m.currencies;
    if (requested.length && def.currencies && def.currencies !== "any") {
      const missing = requested.filter((c) => !inList(def.currencies as string[], c));
      check(checks, `method.${m.id}.currencies`, missing.length ? "Fail" : "Pass", { note: missing.join(", ") || undefined });
    } else if (requested.length && !def.currencies) {
      check(checks, `method.${m.id}.currencies`, "Unresolved");
    }
    if (m.id === "local_a2a" && def.localMethods?.length) {
      const names = (m.local ?? []).map((l) => l.name).filter(Boolean);
      const missing = names.filter((n) => !inList(def.localMethods, n));
      check(checks, "method.local_a2a.names", missing.length ? "Fail" : "Pass", { note: missing.join(", ") || undefined });
    }
    if (def.countries?.length && marketCountries.length) {
      const served = codesCovered(def.countries);
      const covered = marketCountries.filter((c) => served.has(asCode(c) ?? c.toUpperCase()));
      if (covered.length === marketCountries.length) check(checks, `method.${m.id}.markets`, "Pass");
      else if (covered.length === 0) check(checks, `method.${m.id}.markets`, "Fail");
      else {
        // The allocations are independent, so they cannot say how much of this method is for the uncovered markets.
        check(checks, `method.${m.id}.markets`, "Unresolved", {
          ask: "Will you accept this payment method from customers in every selected market, or only some?",
        });
      }
    }
  }

  // 7. Cards: volume/count and history apply only to card requirements, only against comparable metrics.
  const cardsRequested = a.methods.some((m) => m.id === "cards");
  let averageTicketEstimateEur: number | null = null;
  if (cardsRequested) {
    const lim = offering.cards;
    const vol = a.cards?.unknown ? null : (a.cards?.monthlyVolumeEur ?? null);
    const cnt = a.cards?.unknown ? null : (a.cards?.monthlyCount ?? null);
    if (vol != null && cnt != null && cnt > 0) averageTicketEstimateEur = vol / cnt;
    if (lim?.maxMonthlyVolumeEur != null) {
      check(checks, "cards.volume.max", vol == null ? "Unresolved" : vol <= lim.maxMonthlyVolumeEur ? "Pass" : "Fail");
    }
    if (lim?.minMonthlyVolumeEur != null) {
      check(checks, "cards.volume.min", vol == null ? "Unresolved" : vol >= lim.minMonthlyVolumeEur ? "Pass" : "Fail");
    }
    if (lim?.maxMonthlyCount != null) {
      check(checks, "cards.count.max", cnt == null ? "Unresolved" : cnt <= lim.maxMonthlyCount ? "Pass" : "Fail");
    }
    const status = a.history.status;
    if (status === "never") {
      if (lim?.historyMonthsRequired) {
        const nm = lim.newMerchant;
        check(checks, "cards.history.newMerchant", nm === "yes" ? "Pass" : nm === "no" ? "Fail" : "Unresolved");
      }
    } else if (lim?.historyMonthsRequired) {
      check(
        checks,
        "cards.history.months",
        a.history.months == null ? "Unresolved" : a.history.months >= lim.historyMonthsRequired ? "Pass" : "Fail"
      );
    }
    if (lim?.maxChargebackRatioPercent != null && status !== "never") {
      const rows = a.history.chargebacks;
      // Comparable only when every applicable month has a monthly ratio (same unit, definition and period).
      if (!rows.length || rows.some((r) => r.unavailable || r.ratioPercent == null)) {
        check(checks, "cards.chargeback", "Unresolved", { ask: "Can chargeback figures be provided for the recent months?" });
      } else {
        check(checks, "cards.chargeback", rows.every((r) => (r.ratioPercent ?? 0) <= (lim.maxChargebackRatioPercent ?? 0)) ? "Pass" : "Fail");
      }
    }
    if (lim?.pciRequired) check(checks, "cards.pci", a.pciKnown ? "Pass" : "Unresolved", { ask: "What is your PCI DSS status?" });
  }

  // 8. Settlement: fiat per required currency (rail the applicant can receive); crypto as one approved asset+network pair.
  const s = a.settlement;
  const fiatRequired = s.type === "bank" || s.type === "both";
  const cryptoRequired = s.type === "crypto" || s.type === "both";

  let fiatOutcome: Outcome = "Not applicable";
  if (fiatRequired) {
    const perCurrency: Outcome[] = s.fiat.map((f) => {
      const allowedRails = offering.settlement.fiat[f.currency.toUpperCase()];
      if (!allowedRails || !allowedRails.length) return "Fail";
      if (f.notSure || !f.rails.length) return "Unresolved";
      return f.rails.some((r) => allowedRails.includes(r)) ? "Pass" : "Fail";
    });
    fiatOutcome = !perCurrency.length ? "Unresolved" : perCurrency.includes("Fail") ? "Fail" : perCurrency.includes("Unresolved") ? "Unresolved" : "Pass";
  }
  let cryptoOutcome: Outcome = "Not applicable";
  if (cryptoRequired) {
    if (offering.settlement.cryptoSettlement !== "yes") cryptoOutcome = offering.settlement.cryptoSettlement === "no" ? "Fail" : "Unresolved";
    else if (!s.cryptoPairs.length) cryptoOutcome = "Unresolved";
    else if (!offering.settlement.pairsKnown) cryptoOutcome = "Unresolved"; // separate lists cannot establish a pair
    else {
      const ok = s.cryptoPairs.map((p) =>
        offering.settlement.cryptoPairs.some((q) => norm(q.asset) === norm(p.asset) && norm(q.network) === norm(p.network))
      );
      cryptoOutcome = ok.some(Boolean) ? "Pass" : "Fail";
    }
    if (cryptoOutcome === "Pass" && s.walletReady === "No") cryptoOutcome = "Fail";
    if (cryptoOutcome === "Pass" && s.walletReady !== "Yes") cryptoOutcome = "Unresolved";
  }

  if (s.type === "both") {
    if (s.mode === "both_required") {
      // AND: two complete compatible routes on the same offering.
      check(checks, "settlement.fiat", fiatOutcome);
      check(checks, "settlement.crypto", cryptoOutcome);
      if (s.split) check(checks, "settlement.split", supportOutcome(offering.settlement.supportsSplit));
    } else {
      // OR: one complete compatible route is enough.
      const anyPass = fiatOutcome === "Pass" || cryptoOutcome === "Pass";
      const anyUnresolved = fiatOutcome === "Unresolved" || cryptoOutcome === "Unresolved";
      check(checks, "settlement.either", anyPass ? "Pass" : anyUnresolved ? "Unresolved" : "Fail");
    }
  } else if (fiatRequired) {
    check(checks, "settlement.fiat", fiatOutcome);
  } else if (cryptoRequired) {
    check(checks, "settlement.crypto", cryptoOutcome);
  }

  // 9. EU subsidiary: the option is released only for the entity the provider can serve; nothing is inferred.
  const pol = offering.euSubsidiary.policy;
  if (a.euSubsidiary?.includeInAssessment) {
    if (pol === "subsidiary_only" || pol === "both") {
      check(checks, "euSubsidiary", offering.euSubsidiary.conditionsConfirmed || pol === "both" ? "Pass" : "Unresolved");
      servesEntity = pol === "both" ? "both" : "subsidiary";
    } else if (pol === "case_by_case") {
      check(checks, "euSubsidiary", "Unresolved", { ask: "Confirm the conditions for an EU subsidiary acting as payment agent." });
      servesEntity = null;
    } else {
      check(checks, "euSubsidiary", "Fail", { note: "Provider does not accept an EU subsidiary arrangement." });
    }
  } else {
    if (pol === "subsidiary_only") {
      check(checks, "euSubsidiary.parent", "Fail", { note: "Provider contracts with the EU subsidiary only." });
    } else {
      servesEntity = "parent";
    }
  }

  const essential = checks.filter((c) => c.essential);
  const failed = essential.some((c) => c.outcome === "Fail");
  const unresolved = essential.filter((c) => c.outcome === "Unresolved");
  const status: MerchantMatch["status"] = failed ? "unsupported" : unresolved.length ? "conditional" : "eligible";

  // Preference scoring starts only after the essential checks (never for an excluded offering).
  let fit: number | null = null;
  if (!failed) {
    let score = 60;
    if (a.crmSystem && offering.supportedSystems) score += inList(offering.supportedSystems, a.crmSystem) ? 10 : -5;
    if (a.gateway?.name && a.gateway.level === "preferred") {
      score += inList(offering.gateways?.compatible, a.gateway.name) ? 10 : 0;
    }
    for (const v of Object.values(offering.preferred ?? {})) if (v) score += 2;
    score -= unresolved.length * 5;
    fit = Math.max(0, Math.min(100, score));
  }

  const clarifications = unresolved.map((c) => c.ask ?? `Confirm ${c.key}`);
  return {
    offeringId: offering.id,
    institutionType: offering.institutionType,
    status,
    checks,
    clarifications: [...new Set(clarifications)],
    servesEntity,
    fit,
    averageTicketEstimateEur,
  };
}

/** Evaluate every offering and return the COMPLETE eligible list (no cap at three), best fit first. */
export function matchAllMerchantOfferings(offerings: MerchantOffering[], a: ApplicantMerchant) {
  const all = offerings.map((o) => matchMerchantOffering(o, a));
  const eligible = all.filter((m) => m.status === "eligible").sort((x, y) => (y.fit ?? 0) - (x.fit ?? 0));
  const conditional = all.filter((m) => m.status === "conditional").sort((x, y) => (y.fit ?? 0) - (x.fit ?? 0));
  return { all, eligible, conditional };
}

/** Maps the typed merchant record (buildTypedData) onto the evaluator's applicant input. */
export function applicantMerchantFromTyped(typed: Record<string, unknown>): ApplicantMerchant {
  type M = Record<string, unknown>;
  const applicant = (typed.applicant ?? {}) as M;
  const business = (typed.business ?? {}) as M;
  const req = ((typed.requirements ?? {}) as M).merchant as M;
  const online = (req.online ?? null) as M | null;
  const pos = (req.pos ?? null) as M | null;
  const settlement = (req.settlement ?? {}) as M;
  const fiat = (settlement.fiat ?? null) as { receiving?: Array<{ currency: string; rails: string[]; notSure: boolean }> } | null;
  const crypto = (settlement.crypto ?? null) as { pairs?: Array<{ asset: string; network: string }>; walletReady?: string | null } | null;
  const perms = (business.permissions as Array<M> | undefined) ?? [];
  const agent = (req.euPaymentAgent ?? null) as M | null;
  void online;
  return {
    legalForm: String(applicant.entityType ?? ""),
    incorporationCountry: String(applicant.jurisdiction ?? ""),
    industries: (business.industries as string[] | undefined) ?? [],
    licenceRequired: business.permissionRequired === true,
    licenceJurisdiction: perms.length ? String(perms[0].jurisdiction ?? "") || null : null,
    channels: ((req.channels as { online: boolean; pos: boolean }) ?? { online: false, pos: false }),
    pos: pos
      ? {
          storeCountries: (pos.storeCountries as string[]) ?? [],
          countriesNotDecided: pos.countriesNotDecided === true,
          terminals: (pos.terminals as number | null) ?? null,
        }
      : null,
    salesModel: String(req.salesModel ?? ""),
    fulfilment: String(req.fulfilment ?? ""),
    gateway: req.gateway
      ? { name: String(req.gateway), level: (req.gatewayLevel as "essential" | "preferred" | "not_required") ?? "not_required" }
      : null,
    crmSystem: online ? ((online.crmSystem as string | null) ?? null) : null,
    markets: ((req.markets as ApplicantMerchant["markets"] | undefined) ?? []).map((m) => ({
      kind: m.kind,
      name: m.name,
      sharePercent: Number((m as unknown as { sharePercent: number }).sharePercent),
      countries: m.countries,
    })),
    methods: ((req.paymentMethods as Array<M> | undefined) ?? []).map((m) => ({
      id: m.id as ApplicantMerchant["methods"][number]["id"],
      sharePercent: Number(m.sharePercent ?? 0),
      currencies: (m.currencies as string[]) ?? [],
      local: (m.local as Array<{ name: string; currencies: string[] }> | null) ?? null,
    })),
    cards: req.cards
      ? {
          monthlyVolumeEur: ((req.cards as M).monthlyVolumeEur as number | null) ?? null,
          monthlyCount: ((req.cards as M).monthlyCount as number | null) ?? null,
          unknown: (req.cards as M).unknown === true,
        }
      : null,
    history: {
      status: String(req.historyStatus ?? ""),
      months: (req.historyMonths as number | null) ?? null,
      chargebacks: ((req.chargebacks as Array<M> | undefined) ?? []).map((c) => ({
        month: String(c.month),
        unavailable: c.unavailable === true,
        ratioPercent: (c.ratioPercent as number | null) ?? null,
      })),
    },
    settlement: {
      type: String(req.settlementType ?? ""),
      mode: (settlement.mode as string | null) ?? null,
      split: (settlement.split as { fiat: number; crypto: number } | null) ?? null,
      fiat: fiat?.receiving ?? [],
      cryptoPairs: crypto?.pairs ?? [],
      walletReady: crypto?.walletReady ?? null,
    },
    euSubsidiary: agent ? { includeInAssessment: agent.includeInAssessment === true } : null,
    pciKnown: Boolean(req.pci),
  };
}
