/**
 * Doc 05 typed-record builder for Legal Entity Financing (FN00–FN18).
 * Emits only ACTIVE answers: hidden branches (No existing financing, No security, unselected purposes/structures,
 * audited No, corporate No), retired onboarding methods and the removed cross-service preferences never become
 * requirements. Currencies stay in separate scopes: financing, reporting, facility and valuation.
 */

import { industryLabel } from "@/lib/catalogues/industries";
import {
  FINANCE_CONTACT_KEYS,
  FINANCE_QC_KEYS,
  FINANCE_QC_PICKER,
  FINANCE_TIMELINES,
  financeBranch,
  financeLegalFormId,
  financePurposeFromValue,
  canonicalFinanceEntityType,
  financeStageLabel,
  isPartnershipForm,
} from "./financing-config";
import {
  activeAuditedYears,
  activeBanks,
  activeEntityHolders,
  activeFinanceFacilities,
  activeFinancialYear,
  activeProfit,
  activeRefinanceTargets,
  activeTurnover,
  bool,
  exclusionEntries,
  existingFinancingYes,
  financeCapacityLabel,
  financeFyEndMonth,
  financeIndustryIds,
  financePersons,
  financeWebsiteStatus,
  financeWebsiteUsable,
  isOfficerCapacity,
  num,
  ownershipCoverage,
  percentagesApply,
  personNationalities,
  positiveAmount,
  quickCheckStructures,
  resolveFinanceCurrency,
  securityYes,
  str,
  structureApplies,
  timelineIsSpecificDate,
  turnoverApplies,
} from "./financing-helpers";
import { licenceState } from "./merchant-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

type Req = (key: string, value: unknown, level?: "essential" | "preferred") => unknown;
type Helpers = {
  cap: (family: string, labels: string[]) => unknown;
  req: Req;
};

function financeUse(values: QuestionnaireValues, purposeKey: string): string {
  return purposeKey ? str(values["finance-use"]) : "";
}

/** The currently active financing facts (also used by Quick Check, DOCX and Review). */
export function applyFinancing(
  base: Record<string, unknown>,
  values: QuestionnaireValues,
  pickers: CountryPickers,
  h: Helpers
) {
  const purposeMeta = financePurposeFromValue(str(values["finance-purpose"]));
  const purposeKey = purposeMeta?.key ?? "";
  const purposeLabel = purposeMeta?.label ?? "";
  const branch = financeBranch(purposeKey);
  const entityType = canonicalFinanceEntityType(str(values["entity-type"])) || str(values["entity-type"]);
  const form = financeLegalFormId(entityType);
  const partnership = isPartnershipForm(entityType);
  const pct = percentagesApply(values);

  const ids = financeIndustryIds(values, pickers);
  const lic = licenceState(values, ids);
  const websiteStatus = financeWebsiteStatus(values);
  const websiteUsable = financeWebsiteUsable(values);

  const financingCurrency = resolveFinanceCurrency(values["finance-currency"], values["finance-currency-other"]);
  const reportingCurrency = resolveFinanceCurrency(values["finance-report-currency"], values["finance-report-currency-other"]);
  const termUnknown = bool(values["finance-term-unknown"]);
  const timeline = str(values["finance-timeline"]);
  const facilities = activeFinanceFacilities(values);
  const auditedYears = activeAuditedYears(values);
  const turnover = activeTurnover(values);
  const profit = activeProfit(values);
  const financialYear = activeFinancialYear(values);
  const targets = activeRefinanceTargets(values);
  const secYes = securityYes(values);
  const existing = existingFinancingYes(values);

  // "Other" never creates a capability requirement: it needs targeted review and cannot confirm a match by itself.
  const matchLabels: string[] = purposeLabel && purposeKey !== "other" ? [purposeLabel] : [];
  if (purposeKey === "maritime_vessel_finance") matchLabels.push("Maritime / vessel finance", "Shipping finance");

  const securityValueUnknown = secYes && (bool(values["finance-security-value-unknown"]) || str(values["finance-security-value"]) === "");

  const applicant = base.applicant as Record<string, unknown>;
  applicant.entityType = entityType;
  applicant.legalFormId = form || null;
  applicant.incorporationDate = str(values["incorporation-date"]) || null;
  applicant.registration = bool(values["registration-notissued"]) ? null : str(values.registration) || null;
  // FN12: only the optional group name survives. Cross-service and personal-account preferences are never active.
  applicant.group = {
    member: str(values.group) === "Yes",
    name: str(values.group) === "Yes" ? str(values["group-name"]) || null : null,
    sameInstitution: null,
  };
  applicant.persons = financePersons(values).map((p, i) => ({
    id: `person-${i + 1}`,
    name: str(p.fullName),
    dateOfBirth: str(p.dob) || null,
    roles: [pct ? "beneficial_owner" : "control_person"],
    ownershipPct: pct ? num(p.ownership) : null,
    holding: str(p.holding) || null,
    chain: str(p.holding) === "Indirectly" ? str(p.chain) || null : null,
    basisOfControl: pct ? null : str(p.basis) || null,
    nationalities: personNationalities(p, pickers),
    residence: str(p.residence) || null,
  }));
  applicant.shareholders = activeEntityHolders(values).map((e) => ({
    legalName: str(e.legalName),
    jurisdiction: str(e.jurisdiction) || null,
    // An entity holding and a natural person's effective ownership are separate records.
    interestPct: pct ? num(e.interest) : null,
  }));

  const business = base.business as Record<string, unknown>;
  business.industries = ids;
  business.industryLabels = ids.map(industryLabel);
  business.industry = ids.length ? industryLabel(ids[0]) : "";
  business.otherIndustry = "";
  business.activity = str(values.activity);
  business.website = websiteUsable ? str(values.website) : null;
  business.websiteStatus = websiteStatus || null;
  business.permissionRequired = lic.mode === "required" || (lic.mode === "conditional" && str(values.licence) === "Yes");
  business.licenceClarification = lic.clarification;
  business.permissions = lic.needsDetails
    ? [
        {
          name: str(values["licence-name"]),
          reference: str(values["licence-number"]),
          regulator: str(values["licence-authority"]),
          jurisdiction: str(values["licence-jurisdiction"]),
          holder: bool(values["licence-holder-different"]) ? str(values["licence-holder"]) || null : null,
          verified: false,
        },
      ]
    : [];
  business.office = str(values.offices || values["office-status"]);
  business.employees = str(values.employees);
  business.euAgent = null;

  const officer = isOfficerCapacity(values);
  const ctx = base.context as Record<string, unknown>;
  const K = FINANCE_CONTACT_KEYS;
  ctx.contact = {
    name: str(values[K.name]),
    email: str(values[K.email]),
    capacity: financeCapacityLabel(values),
    authority: officer ? values[K.declaration] === true : str(values[K.authorityStatus]) === "accepted",
    signatory: !officer && str(values[K.signatoryName]) ? { name: str(values[K.signatoryName]), email: str(values[K.signatoryEmail]) } : null,
  };

  const structure = structureApplies(values) ? str(values["finance-structure"]) || null : null;
  const finance = {
    capabilities: h.cap("finance", matchLabels),
    // "Other" never produces a confirmed match by itself: it carries its explanation for targeted review.
    otherCapability: purposeKey === "other" ? str(values["finance-other-text"]) || null : null,
    currencies: financingCurrency ? [h.req(`finance.currency.${financingCurrency}`, financingCurrency)] : [],
    financingCurrency: financingCurrency || null,
    amount: positiveAmount(values["finance-amount"]),
    purpose: purposeKey,
    purposeLabel,
    branch,
    useOfFunds: financeUse(values, purposeKey),
    timeline,
    timelineLabel: FINANCE_TIMELINES.find((t) => t.value === timeline)?.label ?? null,
    requiredDate: timelineIsSpecificDate(timeline) ? str(values["finance-date"]) || null : null,
    termYears: termUnknown ? null : num(values["finance-term"]),
    termUnknown,
    stage: str(values["finance-stage"]) || null,
    stageLabel: financeStageLabel(purposeKey),
    // Purpose-specific facts: obsolete ones are inactive and never exported.
    projectLocation: branch === "project" || branch === "maritime" ? str(values["finance-project-country"]) || null : null,
    projectUpdate: str(values["finance-update"]) || null,
    structure,
    structurePreliminary: structure === null ? [] : quickCheckStructures(pickers),
    vessel:
      branch === "maritime"
        ? {
            type: str(values["finance-vessel-type"]) || null,
            activity: str(values["finance-vessel-activity"]) || null,
            intendedUse: str(values["finance-vessel-use"]) || null,
            proposedOwner: str(values["finance-vessel-owner"]) || null,
          }
        : null,
    // FN06: reporting currency is its own scope; figures keep the declared currency and one financial year.
    revenueStatus: str(values["finance-revenue-status"]) || null,
    reportingCurrency: reportingCurrency || null,
    financialYearEndMonth: financeFyEndMonth(values),
    turnover:
      turnover === null
        ? null
        : { amount: turnover, currency: reportingCurrency || null, year: financialYear ? Number(financialYear) : null },
    profit:
      profit === null
        ? null
        : { amount: profit, currency: reportingCurrency || null, year: financialYear ? Number(financialYear) : null },
    turnoverApplicable: turnoverApplies(values),
    // FN07: stated availability only; the latest year is derived from the explicit set.
    auditedAvailability: str(values["finance-audited"]) || null,
    auditedYears,
    latestAuditedYear: auditedYears.length ? Math.max(...auditedYears) : null,
    existingFinancing: existing,
    facilities: facilities.map((f) => ({
      index: f.index,
      lender: f.lender,
      type: f.type,
      outstanding: f.amount,
      currency: f.currency || null,
      finalRepaymentDate: f.maturity,
      finalRepaymentDateUnknown: f.maturityUnknown,
    })),
    refinanceTargets: targets.map((i) => ({ index: i, lender: facilities.find((f) => f.index === i)?.lender ?? null })),
    securityAvailable: secYes,
    security: secYes
      ? {
          description: str(values["finance-security-details"]),
          owner: str(values["finance-security-owner"]) || null,
          value: securityValueUnknown ? null : num(values["finance-security-value"]),
          valueUnknown: securityValueUnknown,
          valuationCurrency: securityValueUnknown
            ? null
            : resolveFinanceCurrency(values["finance-security-currency"], values["finance-security-currency-other"]) || null,
          pledged: str(values["finance-pledged"]) || null,
          // A stated value is not a verified valuation or proof of title.
          verified: false,
        }
      : null,
    existingBanking: activeBanks(values),
    ownership: {
      legalForm: form || null,
      mode: partnership ? (pct ? "fixed_interests" : "control_basis") : "beneficial_ownership",
      coveragePct: pct ? ownershipCoverage(financePersons(values)) : null,
      clarification: str(values["ownership-clarification"]) || null,
    },
    websiteStatus: websiteStatus || null,
    website: websiteUsable ? str(values.website) : null,
    // FN13: onboarding methods are not collected and never match. FN12: cross-service options never exist.
    onboardingMethods: [],
    relationshipLanguage:
      str(values["relationship-manager-language"]) && str(values["relationship-manager-language"]) !== "No preference"
        ? str(values["relationship-manager-language"])
        : null,
    relationshipLanguageOther:
      str(values["relationship-manager-language"]) === "Other" ? str(values["relationship-manager-language-other"]) || null : null,
  };
  (base.requirements as Record<string, unknown>).finance = finance;

  // Search scope, exclusions (PB07 lock engine) and Quick Check metadata travel with the typed record.
  base.searchScope = {
    types: pickers[FINANCE_QC_PICKER.scopeTypes] ?? [],
    countries: pickers[FINANCE_QC_PICKER.scopeCountries] ?? [],
  };
  base.exclusions = exclusionEntries(pickers);
  base.quickCheck = {
    mode: str(values[FINANCE_QC_KEYS.mode]) || null,
    runAt: str(values[FINANCE_QC_KEYS.runAt]) || null,
    savedAt: str(values[FINANCE_QC_KEYS.savedAt]) || null,
    notifyFutureProviders: bool(values[FINANCE_QC_KEYS.notify]),
    preliminaryStructures: quickCheckStructures(pickers),
  };
}

/**
 * FN16.1: parties prepared for manual SOPHIMA review. Provenance, relationship and uncertainty are kept; no automated
 * applicant screening is performed. Directors are obtained from reliable public sources elsewhere (no director
 * questions are added).
 */
export function financingReviewParties(values: QuestionnaireValues, pickers: CountryPickers): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const at = new Date().toISOString();
  const partnership = isPartnershipForm(str(values["entity-type"]));
  const pct = percentagesApply(values);
  for (const p of financePersons(values)) {
    out.push({
      id: `person-${p.id}`,
      kind: "individual",
      name: str(p.fullName),
      roles: [pct ? "beneficial_owner" : "control_person"],
      country: str(p.residence),
      nationalities: personNationalities(p, pickers),
      relationship: pct
        ? `${str(p.holding) || "?"} ${partnership ? "partner/member interest" : "beneficial owner"} (${p.ownership ?? "?"}%)`
        : `control: ${str(p.basis) || "basis not stated"}`,
      source: "declared",
      recordedAt: at,
    });
  }
  for (const e of activeEntityHolders(values)) {
    out.push({
      id: `holder-${e.id}`,
      kind: "entity",
      name: str(e.legalName),
      roles: [partnership ? "entity_partner_member" : "entity_shareholder"],
      country: str(e.jurisdiction),
      relationship: pct ? `entity holding (${e.interest ?? "?"}%)` : "entity partner/member (no fixed interest)",
      source: "declared",
      recordedAt: at,
    });
  }
  // Declared counterparties: existing lenders are disclosed relationships (not screened automatically).
  for (const f of activeFinanceFacilities(values)) {
    if (!f.lender) continue;
    out.push({
      id: `lender-${f.index}`,
      kind: "entity",
      name: f.lender,
      roles: ["existing_lender"],
      country: null,
      relationship: `existing ${f.type || "financing"} facility`,
      source: "declared",
      recordedAt: at,
    });
  }
  return out;
}
