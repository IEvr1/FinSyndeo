/**
 * Legal Entity Financing validation (Doc 05: FN00–FN15).
 *
 * Journey: Quick Check (64) → Contact and authority (65) → Entity details (66) → Business activity (2) → Financing
 * need (12) → Business and project (13) → Financing and security (14) → Current banking (39) → Ownership and control
 * (4) → Relationship language (5) → Review (40). Only ACTIVE fields are validated: hidden branches (No existing
 * financing, No security, unselected purposes/structures, audited No, corporate No, …) never raise errors, and the
 * same rules run in the browser and on the server (`assertFinancingServerRules`).
 */

import { industryById } from "@/lib/catalogues/industries";
import { licenceState } from "./merchant-helpers";
import { MERCHANT_LICENCE_ANSWERS, MERCHANT_OFFICE_STATUS } from "./merchant-config";
import {
  FINANCE_AUDIT_AVAILABILITY,
  FINANCE_BANKING_ANSWERS,
  FINANCE_BANKS_KEY,
  FINANCE_BUSINESS_STAGES,
  FINANCE_CAPACITIES,
  FINANCE_CONTACT_KEYS,
  FINANCE_COVERAGE_TARGET,
  FINANCE_FLOW_PAGES,
  FINANCE_HOLDING_OPTIONS,
  FINANCE_LANGUAGES,
  FINANCE_OWNERSHIP_KEYS,
  FINANCE_PLEDGE_STATUS,
  FINANCE_PROJECT_STAGES,
  FINANCE_QC_PICKER,
  FINANCE_REVENUE_STATUS,
  FINANCE_SCOPE_MESSAGE,
  FINANCE_STRUCTURES,
  FINANCE_TIMELINES,
  FINANCE_WEBSITE_STATUS,
  auditYearKey,
  facilityKey,
  financeBranch,
  financePurposeFromValue,
  financeStageLabel,
  isMeaningfulActivityText,
  isMeaningfulNarrative,
  isPartnershipForm,
  refinanceTargetKey,
  FINANCE_QC_PURPOSES,
} from "./financing-config";
import {
  activeAuditedYears,
  activeEntityHolders,
  activeFinanceFacilities,
  activeProfit,
  activeTurnover,
  applicableFinancialYears,
  bool,
  currencyChoiceError,
  existingFinancingYes,
  facilityCount,
  financeEntityTypeOf,
  financeIndustryIds,
  financeNeedsAuthorityRoute,
  financePersons,
  financeWebsiteStatus,
  meaningful,
  normaliseFinanceCapacity,
  num,
  ownershipCoverage,
  parseJsonList,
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
import { isPastDate, isValidEmail } from "./pb-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

export { activeAuditedYears, activeFinanceFacilities };

export type FinanceValidationResult = {
  message: string;
  fields: Record<string, string>;
  firstField?: string;
};

function result(fields: Record<string, string>): FinanceValidationResult | null {
  const keys = Object.keys(fields);
  if (!keys.length) return null;
  const firstField = keys[0];
  const message =
    keys.length === 1
      ? fields[firstField]
      : `Please complete ${keys.length} required items below. First: ${fields[firstField]}`;
  return { message, fields, firstField };
}

/* ─── FN00 Quick Check (page 64) ────────────────────────────────────────── */

export function validateFinancingQuickCheck(values: QuestionnaireValues, pickers: CountryPickers): FinanceValidationResult | null {
  const fields: Record<string, string> = {};
  if (!str(values["company-name"])) fields["company-name"] = "Please enter the legal name (or review the website).";
  const et = financeEntityTypeOf(values);
  if (!et.raw) fields["entity-type"] = "Please select the legal form.";
  else if (!et.allowed) fields["entity-type"] = FINANCE_SCOPE_MESSAGE;
  if (!str(values.incorporation)) fields.incorporation = "Please select the incorporation country.";

  const ids = financeIndustryIds(values, pickers);
  if (!ids.length) fields[FINANCE_QC_PICKER.industries] = "Select at least one industry.";

  const purpose = financePurposeFromValue(str(values["finance-purpose"]));
  if (!purpose || !FINANCE_QC_PURPOSES.some((p) => p.key === purpose.key)) {
    fields["finance-purpose"] = "Please select the primary financing purpose.";
  }
  if (!positiveAmount(values["finance-amount"])) fields["finance-amount"] = "Please enter a positive amount.";
  const curErr = currencyChoiceError(values["finance-currency"], values["finance-currency-other"], "financing currency");
  if (curErr) fields["finance-currency"] = curErr;

  if (purpose?.key === "project_finance") {
    const picked = quickCheckStructures(pickers);
    if (!picked.length) fields[FINANCE_QC_PICKER.structures] = "Select at least one preliminary financing structure.";
    else if (picked.some((s) => !(FINANCE_STRUCTURES as readonly string[]).includes(s))) {
      fields[FINANCE_QC_PICKER.structures] = "Choose from the listed financing structures.";
    }
  }
  return result(fields);
}

/* ─── FN00A Contact and authority (page 65) ─────────────────────────────── */

export function validateFinancingContact(values: QuestionnaireValues): FinanceValidationResult | null {
  const fields: Record<string, string> = {};
  const K = FINANCE_CONTACT_KEYS;

  if (!str(values["company-name"])) fields["company-name"] = "Please enter the applicant legal name.";
  if (!str(values.incorporation)) fields.incorporation = "Please select the incorporation country.";
  if (!str(values.registration) && !bool(values["registration-notissued"])) {
    fields.registration = "Please enter the registration number or official identifier, or mark that none is issued.";
  }

  if (!str(values[K.name])) fields[K.name] = "Please enter the main contact name.";
  if (!isValidEmail(str(values[K.email]))) fields[K.email] = "Please enter a valid contact email.";

  const cap = normaliseFinanceCapacity(values[K.capacity], values[K.capacityOther]);
  if (!cap.capacity || !(FINANCE_CAPACITIES as readonly string[]).includes(cap.capacity)) {
    fields[K.capacity] = "Please select your capacity in relation to the entity.";
  } else if (cap.capacity === "Other" && !meaningful(cap.other)) {
    fields[K.capacityOther] = "Please describe your capacity.";
  }

  if (values[K.privacyAck] !== true) fields[K.privacyAck] = "Please acknowledge the Privacy Notice to continue.";

  if (cap.capacity) {
    if (!financeNeedsAuthorityRoute(values)) {
      if (values[K.declaration] !== true) {
        fields[K.declaration] = "Please confirm your authority to act for the entity.";
      }
    } else {
      if (!str(values[K.signatoryName])) {
        fields[K.signatoryName] = "Enter the name of the authorised signatory who will sign the authorisation.";
      }
      if (!isValidEmail(str(values[K.signatoryEmail]))) {
        fields[K.signatoryEmail] = "Enter the authorised signatory's email address.";
      }
      if (str(values[K.authorityStatus]) !== "accepted") {
        fields["finance-authority"] =
          "Authority must be accepted before the questionnaire is unlocked. Upload an authority document or send the limited authorisation for signing.";
      }
    }
  }
  return result(fields);
}

/* ─── FN01 Entity details (page 66) ─────────────────────────────────────── */

export function validateFinancingEntityStep(values: QuestionnaireValues): FinanceValidationResult | null {
  const fields: Record<string, string> = {};
  if (!str(values["company-name"])) fields["company-name"] = "Please enter the registered entity name.";
  if (!str(values.incorporation)) fields.incorporation = "Please select the incorporation jurisdiction.";
  const date = str(values["incorporation-date"]);
  if (!date) fields["incorporation-date"] = "Please enter the incorporation date.";
  else if (!isPastDate(date)) fields["incorporation-date"] = "Enter a valid incorporation date in the past.";
  if (!str(values.registration) && !bool(values["registration-notissued"])) {
    fields.registration = "Please enter the registration identifier or mark the exception.";
  }
  if (bool(values["registration-notissued"]) && !meaningful(str(values["registration-exception-reason"]))) {
    fields["registration-exception-reason"] = "Please explain the identifier exception.";
  }
  const et = financeEntityTypeOf(values);
  if (!et.raw) fields["entity-type"] = "Please select the legal entity type.";
  else if (!et.allowed) fields["entity-type"] = FINANCE_SCOPE_MESSAGE;
  return result(fields);
}

/** Back-compatible alias used by older call sites (entity details). */
export const validateFinancingEntity = validateFinancingEntityStep;

/* ─── FN02 Business activity (page 2) ───────────────────────────────────── */

export function validateFinancingBusinessStep(
  values: QuestionnaireValues,
  pickers: CountryPickers = {}
): FinanceValidationResult | null {
  const fields: Record<string, string> = {};

  const status = financeWebsiteStatus(values);
  if (!FINANCE_WEBSITE_STATUS.some((s) => s.value === status)) {
    fields["website-status"] = "Please indicate whether a company website is available.";
  } else if (status === "available") {
    const url = str(values.website);
    if (!/^https?:\/\/\S+\.\S+/i.test(url)) fields.website = "Please enter a valid website URL.";
    else {
      const confirmedFor = str(values["finance-activity-confirmed-for"]);
      if (confirmedFor && confirmedFor !== url) {
        fields.activity = "The website changed. Please review the updated description before continuing.";
      }
    }
  }

  const ids = financeIndustryIds(values, pickers);
  const unknown = (pickers[FINANCE_QC_PICKER.industries] ?? []).some((id) => !industryById(id));
  if (!ids.length) fields[FINANCE_QC_PICKER.industries] = "Select at least one industry.";
  else if (unknown) fields[FINANCE_QC_PICKER.industries] = "One selected industry is no longer in the catalogue. Please reselect.";

  if (!fields.activity && !isMeaningfulActivityText(str(values.activity))) {
    fields.activity =
      "Please describe the business: products or services, customers and how revenue is earned (a single letter or filler text is not accepted).";
  }

  const lic = licenceState(values, ids);
  if (lic.asksRequirement && !MERCHANT_LICENCE_ANSWERS.some((a) => a.value === str(values.licence))) {
    fields.licence = "Please indicate whether a licence or authorisation is required.";
  }
  if (lic.needsDetails) {
    if (!str(values["licence-name"])) fields["licence-name"] = "Please enter the licence or authorisation name.";
    if (!str(values["licence-number"])) fields["licence-number"] = "Please enter the licence reference or number.";
    if (!str(values["licence-authority"])) fields["licence-authority"] = "Please enter the issuing authority.";
    if (!str(values["licence-jurisdiction"])) fields["licence-jurisdiction"] = "Please enter the licence jurisdiction.";
    if (bool(values["licence-holder-different"]) && !str(values["licence-holder"])) {
      fields["licence-holder"] = "Enter the legal name of the actual licence holder.";
    }
  }

  const offices = str(values.offices || values["office-status"]);
  if (!MERCHANT_OFFICE_STATUS.some((o) => o.value === offices)) {
    fields.offices = "Please indicate where the company has offices, or that it has no physical offices.";
  } else if (offices === "other_countries") {
    const countries = pickers["operating-countries"] ?? pickers["office-countries"] ?? [];
    if (!countries.length) fields["operating-countries"] = "Please select the other operating countries.";
  }
  if (!str(values.employees)) fields.employees = "Please enter the number of employees.";
  return result(fields);
}

/* ─── FN03–FN04 Financing need (page 12) ───────────────────────────────── */

export function validateFinancingNeed(values: QuestionnaireValues): FinanceValidationResult | null {
  const fields: Record<string, string> = {};
  const purpose = financePurposeFromValue(str(values["finance-purpose"]));
  if (!purpose) fields["finance-purpose"] = "Please select one primary financing purpose.";
  if (purpose?.key === "other" && !isMeaningfulNarrative(str(values["finance-other-text"]), 12)) {
    fields["finance-other-text"] = "Please explain the other financing purpose.";
  }

  if (!positiveAmount(values["finance-amount"])) fields["finance-amount"] = "Please enter a positive financing amount.";
  const curErr = currencyChoiceError(values["finance-currency"], values["finance-currency-other"], "financing currency");
  if (curErr) fields["finance-currency"] = curErr;

  if (!isMeaningfulNarrative(str(values["finance-use"]), 12)) {
    fields["finance-use"] =
      "Please briefly explain how the funds will be used (a single letter, filler text or whitespace is not accepted).";
  }

  const timeline = str(values["finance-timeline"]);
  if (!FINANCE_TIMELINES.some((t) => t.value === timeline)) {
    fields["finance-timeline"] = "Please indicate when you need the financing.";
  } else if (timelineIsSpecificDate(timeline)) {
    const date = str(values["finance-date"]);
    if (!date) fields["finance-date"] = "Please enter the specific date.";
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00Z`).getTime())) {
      fields["finance-date"] = "Enter a valid date.";
    }
  }

  if (!bool(values["finance-term-unknown"])) {
    const term = num(values["finance-term"]);
    if (term === null || !(term > 0) || !Number.isFinite(term)) {
      fields["finance-term"] = "Enter a positive repayment term in years, or select that you are not yet sure.";
    }
  }
  return result(fields);
}

/* ─── FN05–FN07 Business and project (page 13) ─────────────────────────── */

export function validateFinancingProject(values: QuestionnaireValues, now = new Date()): FinanceValidationResult | null {
  const fields: Record<string, string> = {};
  const purposeKey = financePurposeFromValue(str(values["finance-purpose"]))?.key ?? "";
  const branch = financeBranch(purposeKey);

  const stage = str(values["finance-stage"]);
  const stageOptions: readonly string[] = branch === "business" || branch === "general" ? FINANCE_BUSINESS_STAGES : FINANCE_PROJECT_STAGES;
  if (!stageOptions.includes(stage)) {
    fields["finance-stage"] = `Please select the ${financeStageLabel(purposeKey).toLowerCase()}.`;
  }
  if ((branch === "project" || branch === "maritime") && !str(values["finance-project-country"])) {
    fields["finance-project-country"] = "Please indicate the project / asset location.";
  }
  if (structureApplies(values)) {
    const s = str(values["finance-structure"]);
    if (!(FINANCE_STRUCTURES as readonly string[]).includes(s)) {
      fields["finance-structure"] = "Please choose the primary financing structure, or Open to discussion.";
    }
  }

  // FN06 financial status
  const status = str(values["finance-revenue-status"]);
  if (!(FINANCE_REVENUE_STATUS as readonly string[]).includes(status)) {
    fields["finance-revenue-status"] = "Please select the revenue status.";
  }
  const repErr = currencyChoiceError(values["finance-report-currency"], values["finance-report-currency-other"], "financial reporting currency");
  if (repErr) fields["finance-report-currency"] = repErr;

  const turnoverRaw = turnoverApplies(values) ? str(values["finance-revenue"]) : "";
  const profitRaw = str(values["finance-profit"]);
  if (turnoverRaw !== "") {
    const t = activeTurnover(values);
    // A deliberate zero is valid; negative or non-numeric is not. Missing (blank) is a different state.
    if (t === null || t < 0) fields["finance-revenue"] = "Enter a valid turnover amount (0 is allowed), or leave it blank.";
  }
  if (profitRaw !== "") {
    const p = activeProfit(values);
    if (p === null) fields["finance-profit"] = "Enter a valid profit or loss figure, or leave it blank.";
  }
  if (turnoverRaw !== "" || profitRaw !== "") {
    // FN06.4: the year is required for turnover OR profit/loss; a profit-only answer needs no dummy turnover.
    const year = str(values["finance-revenue-year"]);
    const years = applicableFinancialYears(values, now).map(String);
    if (!year) fields["finance-revenue-year"] = "Select the financial year for these figures.";
    else if (!years.includes(year)) fields["finance-revenue-year"] = "Select one of the listed financial years.";
  }

  // FN07 audited statements
  const audited = str(values["finance-audited"]);
  if (!FINANCE_AUDIT_AVAILABILITY.some((a) => a.value === audited)) {
    fields["finance-audited"] = "Please indicate whether audited financial statements could be provided if a lender requests them.";
  } else if (audited === "Yes" && !activeAuditedYears(values, now).length) {
    fields["finance-audit-years"] = "Select at least one available audited financial year.";
  }
  return result(fields);
}

/* ─── FN08–FN09 Financing and security (page 14) ───────────────────────── */

function validateFacilities(values: QuestionnaireValues, fields: Record<string, string>) {
  const count = facilityCount(values);
  let any = false;
  for (let i = 0; i < count; i += 1) {
    const lender = str(values[facilityKey(i, "lender")]);
    const type = str(values[facilityKey(i, "type")]);
    const amountStr = str(values[facilityKey(i, "amount")]);
    const currency = str(values[facilityKey(i, "currency")]);
    const maturity = str(values[facilityKey(i, "maturity")]);
    if (!lender && !type && !amountStr && !currency && !maturity) continue;
    any = true;
    const n = i + 1;
    if (!lender) fields[facilityKey(i, "lender")] = `Facility ${n}: enter the lender name.`;
    if (!type) fields[facilityKey(i, "type")] = `Facility ${n}: enter the financing type.`;
    if (amountStr === "") {
      fields[facilityKey(i, "amount")] = `Facility ${n}: enter the outstanding amount (0 is allowed).`;
    } else {
      const a = num(amountStr);
      if (a === null || a < 0) fields[facilityKey(i, "amount")] = `Facility ${n}: enter a valid outstanding amount.`;
    }
    const cErr = currencyChoiceError(values[facilityKey(i, "currency")], values[facilityKey(i, "currency-other")], "facility currency");
    if (cErr) fields[facilityKey(i, "currency")] = `Facility ${n}: ${cErr}`;
    if (!bool(values[facilityKey(i, "maturity-unknown")]) && !maturity) {
      fields[facilityKey(i, "maturity")] = `Facility ${n}: enter the final repayment date or mark it as not yet known.`;
    } else if (maturity && !/^\d{4}-\d{2}-\d{2}$/.test(maturity)) {
      fields[facilityKey(i, "maturity")] = `Facility ${n}: enter a valid final repayment date.`;
    }
  }
  if (!any) fields["finance-facilities"] = "Add at least one existing facility, or select No for existing financing.";
}

export function validateFinancingSecurity(values: QuestionnaireValues): FinanceValidationResult | null {
  const fields: Record<string, string> = {};
  const existing = str(values["finance-existing"]);
  if (existing !== "Yes" && existing !== "No") {
    fields["finance-existing"] = "Please indicate whether the company has existing financing.";
  }
  if (existing === "Yes") validateFacilities(values, fields);
  const purposeKey = financePurposeFromValue(str(values["finance-purpose"]))?.key ?? "";
  if (purposeKey === "refinancing" && existing === "No") {
    fields["finance-existing"] =
      "Refinancing is selected but no existing financing is declared. Please reconcile these answers: add the facility to be refinanced or change the financing purpose.";
  }

  const security = str(values["finance-security"]);
  if (security !== "Yes" && security !== "No") {
    fields["finance-security"] = "Please indicate whether guarantees or assets are available to support the financing.";
  }
  if (security === "Yes") {
    if (!isMeaningfulNarrative(str(values["finance-security-details"]), 8)) {
      fields["finance-security-details"] = "Describe the assets or guarantees (a single letter or filler text is not accepted).";
    }
    if (!meaningful(str(values["finance-security-owner"]))) {
      fields["finance-security-owner"] = "Say who owns or provides the security.";
    }
    const valueRaw = str(values["finance-security-value"]);
    if (valueRaw !== "" && !bool(values["finance-security-value-unknown"])) {
      const v = num(valueRaw);
      if (v === null || v < 0) fields["finance-security-value"] = "Enter an estimated value (0 is allowed), or mark it as unknown.";
      else {
        const cErr = currencyChoiceError(values["finance-security-currency"], values["finance-security-currency-other"], "valuation currency");
        if (cErr) fields["finance-security-currency"] = cErr;
      }
    }
    const pledged = str(values["finance-pledged"]);
    if (!(FINANCE_PLEDGE_STATUS as readonly string[]).includes(pledged)) {
      fields["finance-pledged"] = "Please indicate whether these assets are already pledged or committed as security.";
    }
  }
  return result(fields);
}

/* ─── FN10 Current banking (page 39) ───────────────────────────────────── */

export function validateFinancingBanking(values: QuestionnaireValues): FinanceValidationResult | null {
  const fields: Record<string, string> = {};
  const answer = str(values["finance-existing-banking"]);
  // The page is optional and may be skipped. A stale legacy answer never blocks.
  if (answer && !(FINANCE_BANKING_ANSWERS as readonly string[]).includes(answer)) return null;
  if (answer === "Yes") {
    for (const b of parseJsonList<{ id: string; name?: string; country?: string }>(values[FINANCE_BANKS_KEY])) {
      if (!str(b.name) && str(b.country)) fields[`finance-bank-${b.id}-name`] = "Enter the institution name or remove this row.";
    }
  }
  return result(fields);
}

/* ─── FN11–FN12 Ownership and control (page 4) ─────────────────────────── */

export function validateFinancingOwnership(values: QuestionnaireValues, pickers: CountryPickers = {}): FinanceValidationResult | null {
  const fields: Record<string, string> = {};
  const entityType = str(values["entity-type"]);
  const partnership = isPartnershipForm(entityType);
  const pct = percentagesApply(values);

  // FN12.2: group Yes/No; the optional group name never blocks.
  const group = str(values.group);
  if (group !== "Yes" && group !== "No") fields.group = "Please indicate whether the entity is part of a group.";

  const fixed = str(values[FINANCE_OWNERSHIP_KEYS.fixedInterests]);
  if (partnership && fixed !== "Yes" && fixed !== "No") {
    fields[FINANCE_OWNERSHIP_KEYS.fixedInterests] = "Please indicate whether partners or members hold fixed interests.";
  }

  const corporate = str(values.corporate);
  const holderLabel = partnership ? "partners or members" : "shareholders";
  if (corporate !== "Yes" && corporate !== "No") {
    fields.corporate = `Please indicate whether any ${holderLabel} are legal entities.`;
  }

  let entityTotal = 0;
  if (corporate === "Yes") {
    const holders = activeEntityHolders(values);
    if (!holders.length) fields[FINANCE_OWNERSHIP_KEYS.entityHolders] = "Add at least one legal-entity holder, or answer No.";
    for (const h of holders) {
      if (!meaningful(str(h.legalName))) fields[`finance-holder-${h.id}-name`] = "Enter the legal name.";
      if (!str(h.jurisdiction)) fields[`finance-holder-${h.id}-jurisdiction`] = "Select the incorporation country.";
      if (pct) {
        const p = num(h.interest);
        if (p === null || p <= 0 || p > 100) {
          fields[`finance-holder-${h.id}-interest`] = partnership
            ? "Partner / member interest (%) must be above 0 and up to 100."
            : "Shareholding in the applicant company (%) must be above 0 and up to 100.";
        } else entityTotal += p;
      }
    }
    if (entityTotal > 100) fields[FINANCE_OWNERSHIP_KEYS.entityHolders] = "Entity holdings cannot exceed 100% in total.";
  }

  const persons = financePersons(values);
  if (!persons.length) {
    fields[FINANCE_OWNERSHIP_KEYS.persons] =
      pct || !partnership
        ? "Add at least one natural person who ultimately owns or controls the applicant."
        : "Add the relevant natural persons and their basis of control.";
  }
  let directTotal = 0;
  for (const p of persons) {
    if (!meaningful(str(p.fullName))) fields[`finance-person-${p.id}-name`] = "Enter the full name.";
    if (!isPastDate(str(p.dob))) fields[`finance-person-${p.id}-dob`] = "Enter a valid date of birth in the past.";
    if (!personNationalities(p, pickers).length) fields[`finance-person-${p.id}-nat`] = "Select nationality or nationalities.";
    if (!str(p.residence)) fields[`finance-person-${p.id}-res`] = "Select country of residence.";
    if (!(FINANCE_HOLDING_OPTIONS as readonly string[]).includes(str(p.holding))) {
      fields[`finance-person-${p.id}-holding`] = "Choose Directly or Indirectly.";
    }
    if (pct) {
      const o = num(p.ownership);
      if (o === null || o <= 0 || o > 100) {
        fields[`finance-person-${p.id}-pct`] = partnership
          ? "Effective partner / member interest (%) must be above 0 and up to 100."
          : "Effective beneficial ownership of the applicant (%) must be above 0 and up to 100.";
      } else if (str(p.holding) !== "Indirectly") directTotal += o;
    } else if (!meaningful(str(p.basis))) {
      // No invented percentages: relevant persons and their basis of control instead.
      fields[`finance-person-${p.id}-basis`] = "Describe the basis of control (for example managing partner, decision-maker).";
    }
  }
  if (pct && persons.length) {
    const coverage = ownershipCoverage(persons);
    if (coverage > 100) fields[FINANCE_OWNERSHIP_KEYS.persons] = "Ownership percentages cannot exceed 100% in total.";
    if (directTotal + entityTotal > 100 + 1e-9) {
      fields[FINANCE_OWNERSHIP_KEYS.persons] = "Direct holdings and entity holdings cannot exceed 100% together.";
    }
    if (coverage < FINANCE_COVERAGE_TARGET && !meaningful(str(values["ownership-clarification"]))) {
      fields["ownership-clarification"] =
        `Ownership coverage is below ${FINANCE_COVERAGE_TARGET}%. Describe the unconfirmed structure for SOPHIMA review, or add further owners.`;
    }
  }
  return result(fields);
}

/* ─── FN13 Relationship language (page 5) ──────────────────────────────── */

export function validateFinancingLanguage(values: QuestionnaireValues): FinanceValidationResult | null {
  const fields: Record<string, string> = {};
  const lang = str(values["relationship-manager-language"]);
  if (lang && !(FINANCE_LANGUAGES as readonly string[]).includes(lang) && lang !== "Not specified") {
    // Legacy language values stay as Other with their text preserved; never blocks.
    return null;
  }
  if (lang === "Other" && !meaningful(str(values["relationship-manager-language-other"]))) {
    fields["relationship-manager-language-other"] = "Please specify the other language.";
  }
  return result(fields);
}

/* ─── dispatch ──────────────────────────────────────────────────────────── */

export function validateFinancingFields(
  step: number,
  values: QuestionnaireValues,
  pickers: CountryPickers = {}
): FinanceValidationResult | null {
  switch (step) {
    case 64:
      return validateFinancingQuickCheck(values, pickers);
    case 65:
      return validateFinancingContact(values);
    case 66:
      return validateFinancingEntityStep(values);
    case 2:
      return validateFinancingBusinessStep(values, pickers);
    case 12:
      return validateFinancingNeed(values);
    case 13:
      return validateFinancingProject(values);
    case 14:
      return validateFinancingSecurity(values);
    case 39:
      return validateFinancingBanking(values);
    case 4:
      return validateFinancingOwnership(values, pickers);
    case 5:
      return validateFinancingLanguage(values);
    default:
      return null;
  }
}

export function validateFinancingStep(step: number, values: QuestionnaireValues, pickers: CountryPickers = {}): string | null {
  return validateFinancingFields(step, values, pickers)?.message ?? null;
}

/** Pages validated in the full questionnaire (Quick Check is advisory and reuses the same answers). */
const ACTIVE_FULL_PAGES = [65, 66, 2, 12, 13, 14, 39, 4, 5] as const;

/** FN15.1: every active page is re-validated at Check results, in the browser and again on the server. */
export function validateFinancingAll(
  values: QuestionnaireValues,
  pickers: CountryPickers
): { step: number; result: FinanceValidationResult } | null {
  for (const step of ACTIVE_FULL_PAGES) {
    const r = validateFinancingFields(step, values, pickers);
    if (r) return { step, result: r };
  }
  return null;
}

export const FINANCE_VALIDATED_PAGES: readonly number[] = [1, ...FINANCE_FLOW_PAGES];

/** Convenience used by tests/UI: the resolved financing currency for a field pair. */
export { resolveFinanceCurrency, securityYes, existingFinancingYes, refinanceTargetKey, auditYearKey };
