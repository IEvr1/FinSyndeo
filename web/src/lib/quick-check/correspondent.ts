/**
 * CR00 — Financial institution / Correspondent Quick Check (server-side, aggregate only).
 *
 * Builds the same typed record the full assessment would build from the preliminary answers (same keys, same
 * validators' active-branch helpers, same matching predicates). Unknown essentials count as "possible"
 * (conditional), never as confirmed. Corporate due diligence stays in the manual review of the full case.
 * Never returns provider identity.
 */

import { classifyInstitution } from "@/lib/commercial/introduction-fees";
import { evaluateMatches, fixtureProfile } from "@/lib/matching";
import { buildTypedData } from "@/lib/questionnaire/buildTypedData";
import {
  CO_ACCOUNT_SCOPES,
  CO_CLIENT_TYPES,
  CO_CURRENCIES,
  CO_MULTICURRENCY_KEY,
  CO_MULTICURRENCY_LEVEL_KEY,
  CO_OTHER_CURRENCY_PICKER,
  CO_QC_KEYS,
  CO_SCOPE_OPERATING,
  coClientTypeKey,
  coCurrKey,
  coCurrLevelKey,
  isInstitutionCategoryId,
  setAccountScope,
} from "@/lib/questionnaire/correspondent-config";
import { resolveRegionId } from "@/lib/catalogues/regions";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";
import { aggregateProviders, type QuickCheckAggregate, type QuickCheckProvider } from "./private-banking";

export type CorrespondentQuickCheckAnswers = {
  /** Shared institution id (never a label). */
  category?: string;
  /** Country of incorporation and (separately) authorisation. */
  jurisdiction?: string;
  authorisationJurisdiction?: string;
  /** Regulatory status label; Pending authorisation is never an active licence. */
  status?: string;
  accountScope?: string;
  clientTypes?: string[];
  regions?: string[];
  currencies?: string[];
  multicurrency?: boolean;
  scopeTypes?: string[];
  scopeCountries?: string[];
};

export function buildCorrespondentQuickCheckValues(a: CorrespondentQuickCheckAnswers): {
  values: QuestionnaireValues;
  pickers: CountryPickers;
} {
  const values: QuestionnaireValues = {
    applicant: "institution",
    "co-institution-category": isInstitutionCategoryId(String(a.category ?? "")) ? String(a.category) : "",
    "company-name": "Quick Check",
    incorporation: a.jurisdiction ?? "",
    "registration-notissued": true,
    "fi-status": a.status ?? "",
  };
  if (a.authorisationJurisdiction && a.authorisationJurisdiction !== a.jurisdiction) {
    values[CO_QC_KEYS.authSame] = false;
    values[CO_QC_KEYS.authCountry] = a.authorisationJurisdiction;
  }
  const scope = CO_ACCOUNT_SCOPES.some((s) => s.id === a.accountScope) ? String(a.accountScope) : CO_SCOPE_OPERATING;
  setAccountScope((k, v) => {
    values[k] = v;
  }, scope as typeof CO_SCOPE_OPERATING);
  for (const t of CO_CLIENT_TYPES) values[coClientTypeKey(t.id)] = (a.clientTypes ?? []).includes(t.id);
  values["co-regions"] = (a.regions ?? []).map((r) => resolveRegionId(r) ?? "").filter(Boolean);

  const pickers: CountryPickers = {};
  const others: string[] = [];
  for (const raw of a.currencies ?? []) {
    const code = String(raw).toUpperCase();
    if ((CO_CURRENCIES as readonly string[]).includes(code)) {
      values[coCurrKey(code)] = true;
    } else if (/^[A-Z]{3}$/.test(code)) {
      others.push(code);
    } else continue;
    // The Quick Check asks for what the applicant needs: every chosen currency is a Must-have.
    values[coCurrLevelKey(code)] = "required";
  }
  pickers[CO_OTHER_CURRENCY_PICKER] = others;
  if (a.multicurrency) {
    values[CO_MULTICURRENCY_KEY] = true;
    values[CO_MULTICURRENCY_LEVEL_KEY] = "required";
  }
  return { values, pickers };
}

export function runCorrespondentQuickCheck(
  a: CorrespondentQuickCheckAnswers,
  providers: QuickCheckProvider[]
): QuickCheckAggregate {
  const eligibleProviders = providers.filter((p) => p.active && p.approved);
  const { values, pickers } = buildCorrespondentQuickCheckValues(a);
  const typed = buildTypedData(values, pickers) as Record<string, unknown>;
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
