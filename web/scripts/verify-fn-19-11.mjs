/**
 * Static verification for Changes 19-11-26 / 05 Legal Entity Financing (FN00-FN18, FN00A).
 *
 * Run: node scripts/verify-fn-19-11.mjs   (behavioural coverage: npx vitest run tests/fn-19-11.test.ts)
 */
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src");

function readSrc(rel) {
  const p = join(src, rel);
  return existsSync(p) ? readFileSync(p, "utf8") : "";
}
function has(rel, patterns) {
  const text = readSrc(rel);
  return patterns.every((p) => (typeof p === "string" ? text.includes(p) : p.test(text)));
}
function hasNone(rel, patterns) {
  const text = readSrc(rel);
  return patterns.every((p) => (typeof p === "string" ? !text.includes(p) : !p.test(text)));
}

const D = "components/questionnaire/financing/";
const CFG = "lib/questionnaire/financing-config.ts";
const VAL = "lib/questionnaire/validate-financing.ts";
const HELP = "lib/questionnaire/financing-helpers.ts";

const checks = [
  {
    id: "FN00",
    name: "Quick Check (64) before authority (65) and entity (66); website first; no Other purpose; project structures; preliminary notice; 30-day refresh; anonymous aggregate API",
    ok:
      has("lib/questionnaire/flows.ts", ["[0, 1, 64, 65, 66, 2, 12, 13, 14, 39, 4, 5, 40]"]) &&
      has(D + "FinancingQuickCheck.tsx", ["Review website", "Continue without a website", "Save Quick Check", "Widen search", "Select all", "Done", "FutureProviderOptIn", "FINANCE_QC_PURPOSES"]) &&
      has(CFG, ["These are preliminary results. The full assessment may show fewer options, including none.", "FINANCE_QC_PURPOSES", "FINANCE_QC_REFRESH_DAYS = 30"]) &&
      has("lib/quick-check/financing.ts", ["suppressSmall", "runFinancingQuickCheck"]) &&
      has("app/api/public/quick-check/route.ts", ['route === "financing"', "runFinancingQuickCheck"]),
  },
  {
    id: "FN00A",
    name: "Contact and authority first: officer declaration (entity-appropriate), accepted authority bound to entity/representative/capacity/signatory, specified email and authorisation wording, server enforced",
    ok:
      has(D + "FinancingContactStep.tsx", ["Authority to act", "Limited authorisation", "Resend signing link", "financeAuthorityMatches", "Pending", "Declined", "Expired"]) &&
      has("lib/services/authority.ts", ["assertFinancingAuthority", "financingAuthorityMatches", "FINANCE_FULL_QUESTIONNAIRE_PAGES"]) &&
      has("lib/authority/wording.ts", ["FN-AUTH-2026-11-19-DRAFT", "Financing assessment", "borrowing, granting security, transferring funds or accepting a provider's terms."]) &&
      has("app/api/applications/[id]/authority/route.ts", ['"financing"']),
  },
  {
    id: "FN01",
    name: "Only Private limited company, Partnership and LLP; legacy private-company labels canonicalised; server-enforced for restored drafts; no Change applicant type / referral questions",
    ok:
      has(CFG, ["Limited liability partnership (LLP)", "canonicalFinanceEntityType", "FINANCE_SCOPE_MESSAGE"]) &&
      has("lib/services/financing-rules.ts", ["FINANCING_SCOPE", "assertFinancingServerRules"]) &&
      has("lib/services/applications.ts", ["assertFinancingServerRules"]) &&
      hasNone(D + "FinancingSteps.tsx", [/Change applicant type/, /payment agent/i]),
  },
  {
    id: "FN02",
    name: "Shared industry catalogue (multi, no Other); website statuses; one editable description; meaningful text; shared licence rules; offices/employees conditional",
    ok:
      has(D + "FinancingSteps.tsx", ["Review website information", "Business activity description", "IndustryMultiSelect", "licenceState"]) &&
      has(CFG, ["isMeaningfulActivityText", "No website / not applicable"]) &&
      has(VAL, ["finance-activity-confirmed-for", "licence-authority", "other_countries", "operating-countries"]) &&
      hasNone(D + "FinancingSteps.tsx", [/industry-other/]),
  },
  {
    id: "FN03",
    name: "Same ten purposes on both sides with stable ids; distinct Maritime / vessel finance; Other needs explanation and creates no capability",
    ok:
      has(CFG, ["maritime_vessel_finance", "Shipping finance, including vessel acquisition", "FINANCE_PURPOSES"]) &&
      has("lib/questionnaire/financing-typed.ts", ['purposeKey !== "other"']) &&
      has("lib/matching/contract/financing.ts", ["evaluateMaritimePurpose"]),
  },
  {
    id: "FN04",
    name: "Positive finite amount with thousands separators; EUR/GBP/USD/Other with structured ISO code; filler rejected; specific-date only; repayment term or not-yet-sure",
    ok:
      has(HELP, ["resolveFinanceCurrency", "formatThousands", "positiveAmount", "currencyChoiceError"]) &&
      has(D + "FinancingSteps.tsx", ["I am not yet sure of the repayment term", "FINANCE_USE_EXAMPLES", "MoneyInput"]) &&
      has(VAL, ["finance-term-unknown", "finance-date", "isMeaningfulNarrative"]),
  },
  {
    id: "FN05",
    name: "Business and project branches by purpose (business stage / project stage / vessel); only Project finance has a structure; stale answers never leak",
    ok:
      has(CFG, ["financeBranch", "financeStageLabel", "Vessel purchase or maritime project stage", "FINANCE_STRUCTURE_NOTE"]) &&
      has(D + "FinancingSteps.tsx", ["Brief project or business update", "Vessel / investment details (optional)", "finance-structure"]) &&
      has("lib/questionnaire/financing-typed.ts", ["branch === \"maritime\"", "structureApplies"]),
  },
  {
    id: "FN06",
    name: "Revenue status and reporting currency required independently; turnover optional with year; profit-only fixed; pre-revenue/zero/unknown distinct",
    ok:
      has(VAL, ["finance-revenue-year", "Select the financial year for these figures.", "finance-report-currency"]) &&
      has(HELP, ["turnoverApplies", "activeFinancialYear", "activeProfit"]) &&
      has(CFG, ["before expenses, not profit"]) &&
      hasNone(VAL, [/Needs clarification/]),
  },
  {
    id: "FN07",
    name: "Audited availability Yes/No/Not yet sure; rolling year checkboxes (no date ranges); at least one year; latest derived from the explicit set",
    ok:
      has(CFG, ["completedFinancialYears", "fyEndMonth"]) &&
      has(D + "FinancingSteps.tsx", ["Available audited financial years", "auditYearKey"]) &&
      has(HELP, ["activeAuditedYears"]) &&
      hasNone(D + "FinancingSteps.tsx", [/Period start/, /Period end/, /Latest available period/]),
  },
  {
    id: "FN08",
    name: "Financing and security step; No hides facilities (UI + server); repeatable facilities with own amount/currency/date; refinancing targets; Yes->No keeps inactive history",
    ok:
      has(D + "FinancingSteps.tsx", ["Does the company have existing financing?", "Final repayment date is not yet known", "Add facility", "Which facilities would be refinanced"]) &&
      has(VAL, ["validateFacilities", "Refinancing is selected but no existing financing is declared"]) &&
      has(HELP, ["activeFinanceFacilities", "activeRefinanceTargets"]),
  },
  {
    id: "FN09",
    name: "Security Yes/No conditional branch; owner, value (unknown vs zero), valuation currency, pledge status Yes/No/Partly/Not sure; No deactivates everything",
    ok:
      has(D + "FinancingSteps.tsx", ["Are guarantees or assets available to support the financing?", "Are these assets already pledged or committed as security?"]) &&
      has(VAL, ["finance-security-owner", "finance-pledged", "valuation currency"]) &&
      has(CFG, ["Partly"]),
  },
  {
    id: "FN10",
    name: "Optional current banking with several institutions and optional country; no previous/closed prompts; not exclusions",
    ok:
      has(D + "FinancingSteps.tsx", ["Current banking relationships (optional)", "Add institution", "FINANCE_BANKING_ANSWERS"]) &&
      has(CFG, ["Prefer not to say"]) &&
      has(HELP, ["activeBanks"]) &&
      hasNone(D + "FinancingSteps.tsx", [/closed/i]),
  },
  {
    id: "FN11",
    name: "Ownership by legal form: effective ownership % (company), partner/member interest (partnership/LLP), fixed interests Yes/No, control basis, entity holders, 75% coverage",
    ok:
      has(D + "FinancingOwnership.tsx", ["Effective beneficial ownership of the applicant (%)", "Effective partner / member interest (%)", "Basis of control", "Same as nationality"]) &&
      has(VAL, ["FINANCE_OWNERSHIP_KEYS.fixedInterests", "FINANCE_COVERAGE_TARGET", "ownership-clarification"]) &&
      has(HELP, ["percentagesApply", "activeEntityHolders"]),
  },
  {
    id: "FN12",
    name: "Group Yes/No with optional name only; same-institution and personal-account preferences removed from UI, typed record and matching",
    ok:
      has(D + "FinancingOwnership.tsx", ["Is the entity part of a group?", "Group name (optional)"]) &&
      hasNone(D + "FinancingOwnership.tsx", [/same institution/i, /personal account/i]) &&
      has("lib/questionnaire/financing-typed.ts", ["sameInstitution: null"]) &&
      has(CFG, ["group-same-institution", "group-ubo-personal"]),
  },
  {
    id: "FN13",
    name: "No onboarding preference controls or matching input; contact collected once under FN00A; optional relationship language",
    ok:
      has(D + "FinancingSteps.tsx", ["Relationship language", "Preferred relationship-manager language (optional)"]) &&
      has("lib/questionnaire/financing-typed.ts", ["onboardingMethods: []"]) &&
      hasNone(D + "FinancingSteps.tsx", [/Onboarding preferences/]),
  },
  {
    id: "FN14",
    name: "Compact editable review of every section; active facts only; exclusions last with locked server-side copy; Check results",
    ok:
      has(D + "FinancingSummary.tsx", ["Entity details", "Ownership and group", "Edit {title}", "reviewing does not submit anything"]) &&
      has("components/QuestionnaireWizard.tsx", ["finance-exclusions", "Institutions to exclude (optional)", "Add any financial institutions you do not want included in your matching results."]) &&
      has("lib/services/exclusions.ts", ["lockExclusions", "applyExclusionLock"]),
  },
  {
    id: "FN15",
    name: "Active-field validation in UI and server (first error focus, validate again at Check results); restored drafts obey the same rules",
    ok:
      has("components/QuestionnaireWizard.tsx", ["validateFinancingAll", "FINANCE_VALIDATED_STEPS", "focusFirstFieldError"]) &&
      has("lib/services/financing-rules.ts", ["validateFinancingAll", 'stage === "confirm"']) &&
      has(VAL, ["validateFinancingAll"]),
  },
  {
    id: "FN16",
    name: "Corporate manual review gate (G04) for financing; review parties incl. existing lenders; material change returns the revision to review; Admin DOCX financing fields",
    ok:
      has("lib/services/manual-review.ts", ['"financing"']) &&
      has("lib/questionnaire/financing-typed.ts", ["financingReviewParties", "existing_lender"]) &&
      has("lib/services/financing-rules.ts", ["financingMaterialChanged"]) &&
      has("lib/services/applications.ts", ["returnToReviewOnMaterialChange", "financingMaterialChanged"]) &&
      has("lib/documents/financing-profile.ts", ["financingProfileFields"]) &&
      has("lib/documents/docx-profile.ts", ["financingProfileFields"]),
  },
  {
    id: "FN17",
    name: "Deterministic financing offering evaluator: direct lending only, per-tab records, currencies kept apart, maritime explicit, audited years, pledge status, complete list",
    ok: has("lib/matching/financing-offering.ts", [
      "matchFinancingOffering",
      "matchAllFinancingOfferings",
      "effectivePolicySource",
      "maritime.security.",
      "evaluateAuditedYears",
      "applicantFinancingFromTyped",
    ]),
  },
  {
    id: "FN18",
    name: "Shared basket and fees reused (first non-bank free, later EUR 50, bank EUR 250, max three); results carry the introduction fee",
    ok:
      has("lib/commercial/introduction-fees.ts", ["FEE_BANK_MINOR", "FEE_NON_BANK_MINOR", "priceBasket"]) &&
      has("lib/services/basket.ts", ["confirmBasket"]) &&
      has("lib/matching/financing-offering.ts", ["introductionFeeMinor"]),
  },
];

let failed = 0;
for (const c of checks) {
  const status = c.ok ? "OK  " : "FAIL";
  if (!c.ok) failed += 1;
  console.log(`${status} ${c.id}  ${c.name}`);
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
