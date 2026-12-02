/**
 * FN00 — Financing Quick Check (server-side, aggregate only).
 *
 * Uses the same answer schema as the full assessment (legal form, incorporation country, industries, primary
 * financing purpose, amount, actual currency, preliminary structures) against active, approved providers through the
 * same matching predicates. Unknown essential support stays "unconfirmed" and is counted as possible. Never returns
 * provider identity. Terms, project facts and collateral are never guessed from the Quick Check.
 */

import { criteria, evaluateMatches, fixtureProfile } from "@/lib/matching";
import { classifyInstitution } from "@/lib/commercial/introduction-fees";
import { industryLabel, resolveIndustryId } from "@/lib/catalogues/industries";
import { canonicalFinanceEntityType, financePurposeFromValue } from "@/lib/questionnaire/financing-config";
import type { QuickCheckProvider } from "./private-banking";

const C = criteria as {
  expandCountries: (list: string[]) => string[];
  capability: (family: string, label: string) => string | null;
  version: string;
};

export type FinancingQuickCheckAnswers = {
  jurisdiction?: string;
  entityType?: string;
  industries?: string[];
  /** Stable purpose id (Quick Check never offers "other"). */
  purpose?: string;
  amount?: number | null;
  /** Actual ISO currency code (Other has already been resolved to a real code). */
  currency?: string;
  /** Preliminary structures (project finance only; several allowed). */
  structures?: string[];
  scopeTypes?: string[];
  scopeCountries?: string[];
};

function req(key: string, value: unknown, level: "essential" | "preferred" = "essential") {
  return { key, value, level };
}

export function buildFinancingQuickCheckTypedData(a: FinancingQuickCheckAnswers): Record<string, unknown> {
  const purpose = financePurposeFromValue(a.purpose ?? "");
  const labels: string[] = purpose && purpose.key !== "other" ? [purpose.label] : [];
  if (purpose?.key === "maritime_vessel_finance") labels.push("Maritime / vessel finance", "Shipping finance");
  const caps = [
    ...new Set(
      labels.flatMap((l) => {
        const id = C.capability("finance", l);
        return id ? [id] : [];
      })
    ),
  ].map((id) => req(`finance.capability.${id}`, id));

  const ids = [...new Set((a.industries ?? []).map((i) => resolveIndustryId(i) ?? "").filter(Boolean))];
  return {
    schemaVersion: C.version,
    route: "financing",
    applicant: {
      kind: "entity",
      name: "Quick Check",
      jurisdiction: a.jurisdiction ?? "",
      entityType: canonicalFinanceEntityType(a.entityType ?? "") || null,
      persons: [],
      shareholders: [],
      group: null,
    },
    business: { industries: ids, industry: ids.length ? industryLabel(ids[0]) : "", permissionRequired: false, permissions: [] },
    counterparties: [],
    context: { quickCheck: true },
    requirements: {
      finance: {
        capabilities: caps,
        purpose: purpose?.key ?? "",
        amount: a.amount ?? null,
        financingCurrency: a.currency ?? null,
        currencies: a.currency ? [req(`finance.currency.${a.currency}`, a.currency)] : [],
        structure: null,
        structurePreliminary: purpose?.key === "project_finance" ? (a.structures ?? []) : [],
        // Quick Check never guesses terms, project facts or collateral.
        termYears: null,
        securityAvailable: null,
        onboardingMethods: [],
      },
    },
  };
}

function suppressSmall(n: number): number | "suppressed" {
  return n > 0 && n < 3 ? "suppressed" : n;
}

export type FinancingQuickCheckAggregate = {
  noOptions: boolean;
  byInstitutionType: Record<string, number | "suppressed">;
  locations: Array<{ country: string; count: number | "suppressed" }>;
  locationsByType: Record<string, Array<{ country: string; count: number }>>;
};

export function runFinancingQuickCheck(a: FinancingQuickCheckAnswers, providers: QuickCheckProvider[]): FinancingQuickCheckAggregate {
  const eligible = providers.filter((p) => p.active && p.approved);
  const typed = buildFinancingQuickCheckTypedData(a);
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
