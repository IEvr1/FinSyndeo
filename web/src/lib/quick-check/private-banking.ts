/**
 * PB01 — Private Banking Quick Check (server-side, aggregate only).
 *
 * Uses only preliminary answers against active, approved providers via the same matching predicates as the full
 * assessment. Overlapping placement bands and unknown essential support stay "unconfirmed" (counted as possible).
 * Personal screening and eligibility decisions are reserved for the full assessment. Never returns provider identity.
 */

import { criteria, evaluateMatches, fixtureProfile } from "@/lib/matching";
import { classifyInstitution } from "@/lib/commercial/introduction-fees";
import {
  PB_BASELINE_ACCOUNT,
  PB_MIN_PLACEMENT_EUR,
  PB_QC_SERVICES,
  PB_SERVICES,
  PB_WEALTH_SOURCES,
  placementBandById,
} from "@/lib/questionnaire/private-banking-config";

const C = criteria as {
  expandCountries: (list: string[]) => string[];
  capability: (family: string, label: string) => string | null;
  source: (label: string) => string;
  version: string;
};

export type PrivateQuickCheckAnswers = {
  residence?: string;
  nationalities?: string[];
  taxResidences?: string[];
  currencies?: string[];
  multicurrency?: boolean;
  placementBand?: string;
  services?: string[];
  wealth?: string;
  scopeTypes?: string[];
  scopeCountries?: string[];
};

export type QuickCheckProvider = {
  id: string;
  code: string;
  legalName: string;
  country: string;
  approved: boolean;
  agreementSigned: boolean;
  active: boolean;
};

function req(key: string, value: unknown, level: "essential" | "preferred" = "essential") {
  return { key, value, level };
}

/** Optimistic placement (upper edge of the band) so a band that merely overlaps a threshold is never excluded. */
export function quickCheckPlacementEur(bandId: string | undefined): number | null {
  const band = placementBandById(String(bandId ?? ""));
  if (!band || band.min === null) return null;
  if (band.max === null) return Math.max(band.min + 1, PB_MIN_PLACEMENT_EUR);
  return band.maxExclusive ? band.max - 1 : band.max;
}

export function buildQuickCheckTypedData(a: PrivateQuickCheckAnswers): Record<string, unknown> {
  const baselineId = C.capability("private", PB_BASELINE_ACCOUNT.matchLabel);
  const allowed = new Set<string>(PB_QC_SERVICES.map((s) => s.id));
  const serviceCaps = (a.services ?? [])
    .filter((id) => allowed.has(id))
    .flatMap((id) => {
      const s = PB_SERVICES.find((x) => x.id === id);
      const capId = s ? C.capability("private", s.matchLabel) : null;
      return capId ? [req(`private.capability.${capId}`, capId, "essential")] : [];
    });
  const currencies = (a.currencies ?? []).map((c) => req(`private.currency.${c}`, c, "essential"));
  const wealthDef = PB_WEALTH_SOURCES.find((w) => w.id === a.wealth);
  const wealthLabel = wealthDef ? C.source(wealthDef.label) : null;
  return {
    schemaVersion: C.version,
    route: "individual",
    applicant: {
      kind: "individual",
      name: "Quick Check",
      jurisdiction: a.residence ?? "",
      personal: {
        name: "",
        surname: "",
        nationalities: C.expandCountries(a.nationalities ?? []),
        residence: a.residence ?? "",
        taxResidence: C.expandCountries(a.taxResidences ?? []),
      },
      persons: [],
      shareholders: [],
      group: null,
    },
    business: null,
    counterparties: [],
    context: { quickCheck: true },
    requirements: {
      private: {
        capabilities: [...(baselineId ? [req(`private.capability.${baselineId}`, baselineId, "essential")] : []), ...serviceCaps],
        accountImplicit: true,
        currencies,
        reportCurrency: "EUR",
        placement: quickCheckPlacementEur(a.placementBand),
        placementCurrency: "EUR",
        assets: null,
        wealthSources: wealthLabel ? [wealthLabel] : [],
        fundSources: [],
        incoming: [],
        outgoing: [],
      },
    },
  };
}

function suppressSmall(n: number): number | "suppressed" {
  if (n > 0 && n < 3) return "suppressed";
  return n;
}

export type QuickCheckAggregate = {
  noOptions: boolean;
  byInstitutionType: Record<string, number | "suppressed">;
  locations: Array<{ country: string; count: number | "suppressed" }>;
  locationsByType: Record<string, Array<{ country: string; count: number }>>;
};

export function runPrivateQuickCheck(a: PrivateQuickCheckAnswers, providers: QuickCheckProvider[]): QuickCheckAggregate {
  const eligibleProviders = providers.filter((p) => p.active && p.approved);
  const typed = buildQuickCheckTypedData(a);
  const list = eligibleProviders.map((p) => ({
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
    result.matches
      .filter((m) => m.status === "eligible" || m.status === "conditional")
      .map((m) => String(m.provider))
  );

  const scopeTypes = a.scopeTypes ?? [];
  const scopeCountries = a.scopeCountries ?? [];
  const inScope = eligibleProviders.filter((p) => {
    if (!shown.has(p.id)) return false;
    const klass = classifyInstitution({ institutionType: p.legalName });
    if (scopeTypes.length && !scopeTypes.includes(klass)) return false;
    if (scopeCountries.length && !scopeCountries.includes(p.country)) return false;
    return true;
  });

  return aggregateProviders(inScope);
}

/** Aggregate-only disclosure shared by every Quick Check route: small groups are suppressed, no identities. */
export function aggregateProviders(inScope: QuickCheckProvider[]): QuickCheckAggregate {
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

  // Country list is disclosed only when the whole result set is large enough to avoid identifying a provider.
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
      locationsByType[klass] = [...m.entries()]
        .filter(([, n]) => n >= 3)
        .map(([country, count]) => ({ country, count }));
    }
  }

  return { noOptions: inScope.length === 0, byInstitutionType, locations, locationsByType };
}

