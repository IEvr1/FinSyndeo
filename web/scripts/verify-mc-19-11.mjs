/**
 * Static verification for Changes 19-11-26 / 03 Legal Entity Merchant Acquiring (MC01-MC13).
 *
 * Run: node scripts/verify-mc-19-11.mjs   (behavioural coverage: npx vitest run tests/mc-19-11.test.ts)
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

const D = "components/questionnaire/merchant/";
const CFG = "lib/questionnaire/merchant-config.ts";
const VAL = "lib/questionnaire/validate-merchant.ts";
const HELP = "lib/questionnaire/merchant-helpers.ts";

const checks = [
  {
    id: "MC01",
    name: "Selector has no combined option; Quick Check page (61) before contact (62) and entity (63); 30-day refresh, scope, anonymous aggregate API",
    ok:
      hasNone("components/questionnaire/ApplicantRouteSelector.tsx", [/value:\s*"both"/]) &&
      has("lib/questionnaire/flows.ts", ["[0, 1, 61, 62, 63, 2, 7, 8, 9, 11, 4, 40]"]) &&
      has(D + "MerchantQuickCheck.tsx", ["Review website", "Continue without a website", "Save Quick Check", "Widen search", "Select all", "Done", "FutureProviderOptIn"]) &&
      has(CFG, ["Your full questionnaire, screening and provider checks may reduce the number of solutions significantly, or leave none."]) &&
      has("lib/quick-check/merchant.ts", ["suppressSmall", "overallMonthlyVolumeEur"]) &&
      has("app/api/public/quick-check/route.ts", ['route === "merchant"', "runMerchantQuickCheck"]),
  },
  {
    id: "MC02",
    name: "Contact and authority first: director declaration + privacy ack; other capacities need accepted authority bound to entity/representative/signatory; server enforced",
    ok:
      has(D + "MerchantContactStep.tsx", ["Authority to act", "Limited authorisation", "Resend signing link", "authorityViewMatches"]) &&
      has(VAL, ["merchant-authority", "Director"]) &&
      has("lib/services/authority.ts", ["assertMerchantAuthority", "merchantAuthorityMatches", "MERCHANT_FULL_QUESTIONNAIRE_PAGES"]) &&
      has("lib/authority/wording.ts", ["Merchant Acquiring", "MC-AUTH-2026-11-19-DRAFT", "Authorisation request for"]),
  },
  {
    id: "MC03",
    name: "One editable business description; Review website information; meaningful text; shared industry catalogue; licence details by activity",
    ok:
      has(D + "MerchantSteps.tsx", ["Review website information", "Business activity description", "IndustryMultiSelect"]) &&
      hasNone(D + "MerchantSteps.tsx", ["website-summary-confirmed", "Website summary"]) &&
      has(HELP, ["isMeaningfulActivity", "licenceState"]) &&
      has(VAL, ["licence-holder", "licence-authority"]),
  },
  {
    id: "MC04",
    name: "Online/POS independent fields; company website for checkout only when usable; CRM field for Forex/gambling; no How-do-customers-pay/MOTO",
    ok:
      has(D + "ChannelsStep.tsx", ["Use the company website for checkout", "MERCHANT_CRM_LABEL", "MERCHANT_FULFILMENT_LABEL_ACCOUNT_CREDIT", "terminal-preference"]) &&
      hasNone(D + "ChannelsStep.tsx", ["MERCHANT_MOTO", "MERCHANT_PAY_PATTERNS"]) &&
      has(HELP, ["checkoutSameAsWebsite", "companyWebsiteUsable"]),
  },
  {
    id: "MC05",
    name: "Compact independent markets and method rows; ISO currency picker rejecting invalid codes; one card EUR volume + count",
    ok:
      has(D + "MarketSchedule.tsx", ["Add country / region", "Customer markets", "Payment methods", "MERCHANT_CARD_VOLUME_EUR_KEY", "IsoCurrencyPicker"]) &&
      has(D + "IsoCurrencyPicker.tsx", ["isKnownIsoCurrencyCode"]) &&
      has("lib/catalogues/currencies.ts", ["ISO_4217_FIAT_CODES", "isKnownIsoCurrencyCode"]) &&
      has(VAL, ["validateMarketRows", "validateMethodRows"]) &&
      has(HELP, ["marketAllocations"]),
  },
  {
    id: "MC06",
    name: "Short history: up to six applicable months, former-processor last month, unavailable never zero, optional explanation",
    ok:
      has(D + "HistoryStep.tsx", ["Mark all figures unavailable", "MERCHANT_RATIO_HELP", "MERCHANT_PCI_OPTIONAL_HELPER", "Last month in which card payments were processed"]) &&
      has(HELP, ["applicableHistoryMonths", "monthsBackFrom"]) &&
      has(CFG, ["A ratio of 0.5 means 0.5%.", "Optional, if known."]),
  },
  {
    id: "MC07",
    name: "Pricing and Contact/onboarding pages removed from flow, validation, review and matching inputs; fixed remote + English",
    ok:
      hasNone("lib/questionnaire/flows.ts", ["[0, 1, 2, 7, 8, 9, 10, 11"]) &&
      has(VAL, ["retired (MC07)"]) &&
      hasNone(D + "MerchantSteps.tsx", ["PricingStep"]) &&
      has("lib/questionnaire/merchant-typed.ts", ["fixedRequirements"]) &&
      has("lib/questionnaire/buildTypedData.ts", ['relationshipLanguage = "English"']),
  },
  {
    id: "MC08",
    name: "Own legal-name bank account gate (page + server); no destination card/ack/bank-name; Both required vs Either; linked crypto pairs; per-currency rails",
    ok:
      has(D + "SettlementStep.tsx", ["MERCHANT_OWN_BANK_BLOCK", "MERCHANT_BANKING_SEPARATE", "What can your {code} account receive?", "Add asset and network"]) &&
      has("lib/services/merchant-rules.ts", ["OWN_BANK_REQUIRED", "validateMerchantAll"]) &&
      has("lib/services/applications.ts", ["assertMerchantServerRules"]) &&
      hasNone(D + "SettlementStep.tsx", ["MERCHANT_BANK_ASSIST", "Settlement bank name"]),
  },
  {
    id: "MC09",
    name: "Group information first; entity shareholders; UBO name/DOB/%/direct-indirect; Association branch; 75% coverage without double counting",
    ok:
      has(D + "MerchantSteps.tsx", ["Group information", "Shareholder entity", "Effective beneficial ownership of the applicant (%)", "Same as nationality", "Persons with ultimate control"]) &&
      has(VAL, ["UBO_COVERAGE_TARGET", "Direct holdings and entity shareholdings"]) &&
      has("lib/questionnaire/merchant-typed.ts", ["merchantReviewParties", "requiresSeparateConfirmation"]),
  },
  {
    id: "MC10",
    name: "EU payment agent section only for non-EU Forex/Gambling; Yes reveals name/country; opt-in stored and shown in review",
    ok:
      has(HELP, ["euAgentState"]) &&
      has(CFG, ["Include these options in my assessment.", "Some providers may consider a merchant account for the EU subsidiary acting as payment agent for its parent company, subject to their eligibility criteria."]) &&
      has(D + "MerchantSummary.tsx", ["Include subsidiary options"]),
  },
  {
    id: "MC11",
    name: "Review rows + exclusions before Check results (shared lock); server validates all pages; DOCX profile; G04 gate reused",
    ok:
      has("components/QuestionnaireWizard.tsx", ["merchant-exclusions", "validateMerchantAll", "Add any financial institution that you do not want included in matching."]) &&
      has("lib/documents/merchant-profile.ts", ["merchantProfileFields"]) &&
      has("lib/documents/docx-profile.ts", ["merchantProfileFields"]) &&
      has("lib/services/manual-review.ts", ['"merchant"']),
  },
  {
    id: "MC12",
    name: "Anonymous results basket reused (shared fees/basket/checkout); acquiring capability summary from approved offers; no-provider message",
    ok:
      has("lib/services/acquiring-summary.ts", ["acquiringSummaryFor", "summariseOffering"]) &&
      has("components/applicant/ResultsFlow.tsx", ["We currently have no provider able to meet these requirements.", "Acquiring capabilities"]) &&
      has("lib/commercial/introduction-fees.ts", ["FEE_BANK_MINOR", "FEE_NON_BANK_MINOR"]),
  },
  {
    id: "MC13",
    name: "Deterministic acquiring offering evaluator: eligibility before ranking, separate currencies, pairs, split, AND/OR settlement, EU subsidiary, complete list",
    ok:
      has("lib/matching/merchant-offering.ts", ["matchMerchantOffering", "matchAllMerchantOfferings", "settlement.split", "settlement.either", "euSubsidiary", "pairsKnown"]),
  },
];

let failed = 0;
for (const c of checks) {
  const status = c.ok ? "OK  " : "FAIL";
  if (!c.ok) failed += 1;
  console.log(`${status} ${c.id} - ${c.name}`);
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
