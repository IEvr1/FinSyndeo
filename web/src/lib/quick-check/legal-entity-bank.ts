/**
 * CB00 — Corporate Business bank account Quick Check (server-side, aggregate only).
 *
 * Builds the same typed record the full assessment would build from the preliminary answers and runs the same
 * matching predicates. Unknown monthly volumes, unconfirmed support and unresolved conditions count as "possible"
 * (conditional), never as confirmed. Personal/corporate due diligence stays in the manual review of the full case.
 * Never returns provider identity.
 */

import { evaluateMatches, fixtureProfile } from "@/lib/matching";
import { classifyInstitution } from "@/lib/commercial/introduction-fees";
import { buildTypedData } from "@/lib/questionnaire/buildTypedData";
import { aggregateProviders, type QuickCheckAggregate, type QuickCheckProvider } from "./private-banking";
import type { QuestionnaireValues } from "@/lib/questionnaire/types";
import { LE_CURRENCIES, LE_REMOTE_KEY, LE_STRUCTURES } from "@/lib/questionnaire/legal-entity-bank-config";

export type CorporateQuickCheckAnswers = {
  entityType?: string;
  jurisdiction?: string;
  industries?: string[];
  currencies?: string[];
  multicurrency?: boolean;
  accounts?: string[];
  virtualIbans?: boolean;
  baas?: boolean;
  scopeTypes?: string[];
  scopeCountries?: string[];
};

export function buildCorporateQuickCheckValues(a: CorporateQuickCheckAnswers): QuestionnaireValues {
  const structure = LE_STRUCTURES.find((s) => s.label === a.entityType) ?? LE_STRUCTURES[0];
  const values: QuestionnaireValues = {
    applicant: "company",
    "account-type": "bank",
    "entity-type": structure.label,
    "company-name": "Quick Check",
    incorporation: a.jurisdiction ?? "",
    "registration-notissued": true,
    "le-industries": a.industries ?? [],
    "le-acct:client_funds": (a.accounts ?? []).includes("client_funds"),
    "le-curr-multi": a.multicurrency === true,
    [LE_REMOTE_KEY]: "none",
  };
  const others: string[] = [];
  for (const raw of a.currencies ?? []) {
    const code = String(raw).toUpperCase();
    if ((LE_CURRENCIES as readonly string[]).includes(code)) {
      values[`le-curr:${code}`] = true;
      values[`le-curr-level:${code}`] = "required";
    } else if (/^[A-Z]{3}$/.test(code)) {
      others.push(code);
      values[`le-curr-level:${code}`] = "required";
    }
  }
  values["le-curr-other"] = others;
  if (a.virtualIbans) {
    values["le-viban"] = "Yes";
    values["le-viban-level"] = "required";
  }
  if (a.baas) {
    values["le-baas"] = "Yes";
    values["le-baas-level"] = "required";
  }
  return values;
}

export function runCorporateQuickCheck(a: CorporateQuickCheckAnswers, providers: QuickCheckProvider[]): QuickCheckAggregate {
  const eligibleProviders = providers.filter((p) => p.active && p.approved);
  const typed = buildTypedData(buildCorporateQuickCheckValues(a), {}) as Record<string, unknown>;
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
    result.matches.filter((m) => m.status === "eligible" || m.status === "conditional").map((m) => String(m.provider))
  );

  const scopeTypes = a.scopeTypes ?? [];
  const scopeCountries = a.scopeCountries ?? [];
  const inScope = eligibleProviders.filter((p) => {
    if (!shown.has(p.id)) return false;
    if (scopeTypes.length && !scopeTypes.includes(classifyInstitution({ institutionType: p.legalName }))) return false;
    if (scopeCountries.length && !scopeCountries.includes(p.country)) return false;
    return true;
  });
  return aggregateProviders(inScope);
}
