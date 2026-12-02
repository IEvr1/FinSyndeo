/**
 * MC01 — Merchant acquiring Quick Check (server-side, aggregate only).
 *
 * Uses the same answer schema as the full questionnaire (channels, methods needed, markets, currencies, overall
 * monthly volume, industries, licence status/jurisdiction) against active, approved providers through the same
 * matching predicates. Unknown essential support stays "unconfirmed" and is counted as possible. Never returns
 * provider identity. Cards-only volume/count are never derived from the overall estimate.
 */

import { criteria, evaluateMatches, fixtureProfile } from "@/lib/matching";
import { classifyInstitution } from "@/lib/commercial/introduction-fees";
import { industryLabel, resolveIndustryId } from "@/lib/catalogues/industries";
import { MERCHANT_QC_VOLUME_BANDS } from "@/lib/questionnaire/merchant-config";
import type { QuickCheckProvider } from "./private-banking";

const C = criteria as {
  expandCountries: (list: string[]) => string[];
  capability: (family: string, label: string) => string | null;
  currencyCodes: (chosen: string[], other?: string) => string[];
  version: string;
};

export type MerchantQuickCheckAnswers = {
  jurisdiction?: string;
  entityType?: string;
  industries?: string[];
  licenceStatus?: string;
  licenceJurisdiction?: string;
  channels?: { online?: boolean; pos?: boolean };
  /** Method ids: cards, ewallets, wire, local_a2a, open_banking, crypto. */
  methods?: string[];
  localCurrencies?: string[];
  markets?: Array<{ kind?: string; name?: string }>;
  volumeBand?: string;
  scopeTypes?: string[];
  scopeCountries?: string[];
};

function req(key: string, value: unknown, level: "essential" | "preferred" = "essential") {
  return { key, value, level };
}

/** Methods the legacy capability catalogue can express; wires and open banking stay unconfirmed (never inferred). */
const METHOD_CAPABILITY_LABEL: Record<string, string | null> = {
  cards: null, // expressed through the channels
  ewallets: "Alternative payment methods (APMs)",
  open_banking: "Alternative payment methods (APMs)",
  local_a2a: "Local payment methods in local currencies",
  crypto: "Crypto payments accepted from customers",
  wire: null,
};

/** Optimistic monthly volume (top of the band) so a band that merely overlaps a limit is never excluded. */
export function quickCheckVolumeEur(band: string | undefined): number | null {
  const b = MERCHANT_QC_VOLUME_BANDS.find((x) => x.id === band);
  if (!b || b.id === "unknown") return null;
  return b.maxEur ?? 5_000_001;
}

export function buildMerchantQuickCheckTypedData(a: MerchantQuickCheckAnswers): Record<string, unknown> {
  const labels: string[] = [];
  if (a.channels?.online) labels.push("Online card payments");
  if (a.channels?.pos) labels.push("In-person card payments / POS");
  for (const m of a.methods ?? []) {
    const label = METHOD_CAPABILITY_LABEL[m];
    if (label) labels.push(label);
  }
  const caps = [
    ...new Set(
      labels.flatMap((l) => {
        const id = C.capability("merchant", l);
        if (id === "online_pos") return ["online", "pos"];
        return id ? [id] : [];
      })
    ),
  ].map((id) => req(`merchant.capability.${id}`, id));

  const ids = [...new Set((a.industries ?? []).map((i) => resolveIndustryId(i) ?? "").filter(Boolean))];
  const countries = (a.markets ?? []).filter((m) => m.kind === "country" && m.name).map((m) => String(m.name));
  const volume = quickCheckVolumeEur(a.volumeBand);
  return {
    schemaVersion: C.version,
    route: "merchant",
    applicant: {
      kind: "entity",
      name: "Quick Check",
      jurisdiction: a.jurisdiction ?? "",
      entityType: a.entityType ?? null,
      persons: [],
      shareholders: [],
      group: null,
    },
    business: {
      industries: ids,
      industry: ids.length ? industryLabel(ids[0]) : "",
      permissionRequired: a.licenceStatus === "Yes",
      permissions: [],
    },
    counterparties: [],
    context: { quickCheck: true },
    requirements: {
      merchant: {
        capabilities: caps,
        cardCountries: C.expandCountries(countries),
        chargeCurrencies: C.currencyCodes(a.localCurrencies ?? [], "").map((x: string) =>
          req(`merchant.charge.currency.${x}`, x)
        ),
        // Overall monthly estimate only: it is NOT a card volume and never prefills one.
        overallMonthlyVolumeEur: volume,
        fixedRequirements: { onboarding: "remote", language: "English" },
      },
    },
  };
}

function suppressSmall(n: number): number | "suppressed" {
  return n > 0 && n < 3 ? "suppressed" : n;
}

export type MerchantQuickCheckAggregate = {
  noOptions: boolean;
  byInstitutionType: Record<string, number | "suppressed">;
  locations: Array<{ country: string; count: number | "suppressed" }>;
  locationsByType: Record<string, Array<{ country: string; count: number }>>;
};

export function runMerchantQuickCheck(
  a: MerchantQuickCheckAnswers,
  providers: QuickCheckProvider[]
): MerchantQuickCheckAggregate {
  const eligible = providers.filter((p) => p.active && p.approved);
  const typed = buildMerchantQuickCheckTypedData(a);
  const list = eligible.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.legalName,
    country: p.country,
    approved: p.approved,
    agreement: p.agreementSigned,
    active: p.active,
    introEligible: true,
  }));
  const profiles: Record<string, Record<string, unknown>> = {};
  for (const p of list) profiles[p.id] = fixtureProfile(p);

  const result = evaluateMatches(typed, list, profiles);
  const shown = new Set(
    result.matches.filter((m) => m.status === "eligible" || m.status === "conditional").map((m) => String(m.provider))
  );

  const scopeTypes = a.scopeTypes ?? [];
  const scopeCountries = a.scopeCountries ?? [];
  const inScope = eligible.filter((p) => {
    if (!shown.has(p.id)) return false;
    const klass = classifyInstitution({ institutionType: p.legalName });
    if (scopeTypes.length && !scopeTypes.includes(klass)) return false;
    if (scopeCountries.length && !scopeCountries.includes(p.country)) return false;
    return true;
  });

  const typeCounts = new Map<string, number>();
  const countryCounts = new Map<string, number>();
  const pairCounts = new Map<string, Map<string, number>>();
  for (const p of inScope) {
    const klass = classifyInstitution({ institutionType: p.legalName });
    typeCounts.set(klass, (typeCounts.get(klass) ?? 0) + 1);
    countryCounts.set(p.country, (countryCounts.get(p.country) ?? 0) + 1);
    const m = pairCounts.get(klass) ?? new Map<string, number>();
    m.set(p.country, (m.get(p.country) ?? 0) + 1);
    pairCounts.set(klass, m);
  }

  const byInstitutionType: Record<string, number | "suppressed"> = {};
  for (const [k, n] of typeCounts) byInstitutionType[k] = suppressSmall(n);

  // Cautious aggregates: the location list is disclosed only for groups large enough not to identify a provider.
  const safeToList = inScope.length >= 3;
  const locations = safeToList
    ? [...countryCounts.entries()]
        .filter(([, n]) => n >= 3)
        .map(([country, count]) => ({ country, count }))
        .sort((x, y) => x.country.localeCompare(y.country))
    : [];
  const locationsByType: Record<string, Array<{ country: string; count: number }>> = {};
  if (safeToList) {
    for (const [klass, m] of pairCounts) {
      locationsByType[klass] = [...m.entries()].filter(([, n]) => n >= 3).map(([country, count]) => ({ country, count }));
    }
  }
  return { noOptions: inScope.length === 0, byInstitutionType, locations, locationsByType };
}
