/**
 * Static verification for Changes 19-11-26 / 02 Legal Entity Business Bank Account (CB00-CB11, CB07A).
 * Supersedes scripts/verify-le-bank-aligned.mjs (older "Aligned" document).
 *
 * Run: node scripts/verify-cb-19-11.mjs   (behavioural coverage: npx vitest run tests/cb-19-11.test.ts)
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

const UI = "components/questionnaire/legal-entity-bank";
const CFG = "lib/questionnaire/legal-entity-bank-config.ts";
const VAL = "lib/questionnaire/validate-legal-entity-bank.ts";
const TYPED = "lib/questionnaire/legal-entity-bank-typed.ts";

const checks = [
  {
    id: "CB00",
    name: "Quick Check: website first, Review website, identity facts, six-industry account choice, EUR-equivalent monthly, preliminary results",
    ok:
      has(`${UI}/LegalEntityBankQuickCheck.tsx`, ["Preliminary results", "Save Quick Check", "Widen search", "Select all", "Done"]) &&
      has(`${UI}/WebsiteSection.tsx`, ["Review website information", "Continue without a website"]) &&
      has(`${UI}/SubsidiaryEntries.tsx`, ["Review website", "Add subsidiary", "Remove", "Subsidiary website"]) &&
      has(`${UI}/AccountBlocks.tsx`, ["AccountChoice", "UnderlyingFacilities"]) &&
      has(CFG, ["Company operating account plus dedicated client-funds account", "Individual virtual IBANs for your underlying clients", "Banking as a Service (BaaS) for your client offering"]) &&
      has("lib/integrations/website-review.ts", ["isPrivateAddress", "redirect: \"manual\"", "registry"]) &&
      has("app/api/public/website-review/route.ts", ["reviewWebsite"]) &&
      has("app/api/public/quick-check/route.ts", ["runCorporateQuickCheck"]),
  },
  {
    id: "CB01",
    name: "Entity details after contact/authority; Trust fields; Other clarification; Escape closes country lists; one open at a time",
    ok:
      has("lib/questionnaire/flows.ts", ["0, 1, 26, 27, 28, 2, 3, 39, 4, 5, 40"]) &&
      has(`${UI}/LegalEntityBankSteps.tsx`, ["Administration or trustee jurisdictions", "How is this structure owned and controlled?"]) &&
      has("components/questionnaire/CountrySearchSelect.tsx", ["Escape", "subscribeOpenCountryPicker"]) &&
      has("components/questionnaire/CountryMultiSelect.tsx", ["Escape", "subscribeOpenCountryPicker"]) &&
      has(VAL, ["entity-type-clarification"]),
  },
  {
    id: "CB02",
    name: "Single editable description, confirmation bound to URL, licensing clarification, not verified authorisation",
    ok:
      has(CFG, ["activityConfirmed", "le-activity-confirmed-url", "No website / not applicable"]) &&
      has(`${UI}/WebsiteSection.tsx`, ["invalidates the old confirmation"]) &&
      has(VAL, ["licence-clarification", "le-activity-confirmed"]) &&
      has(TYPED, ["verified: false"]),
  },
  {
    id: "CB03",
    name: "Currencies (Other/CHF, Multicurrency), per account/currency/direction schedules, client-funds description, counterparties, facilities",
    ok:
      has(CFG, ["le-curr-other", "le-curr-multi", "leCounterpartyKey", "leClientDescKey", "LE_CF_STRUCTURES"]) &&
      has(VAL, ["clientQuestion", "Choose Expected activity, No activity expected or Not yet known"]) &&
      has(`${UI}/LegalEntityBankSteps.tsx`, ["LE_FLOW_STATES", "counterparties (optional)", "Explanation (optional)"]) &&
      has("lib/matching/le-bank-coverage.ts", ["applyBankProviderDeclarations", "multicurrency"]),
  },
  {
    id: "CB04",
    name: "Current banking optional rows; exclusions last, locked server-side (reuses PB07 lock)",
    ok:
      has(`${UI}/LegalEntityBankSteps.tsx`, ["Current banking relationships (optional)", "Not provided"]) &&
      has("components/QuestionnaireWizard.tsx", ["Institutions to exclude (optional)", "Your exclusion list is locked when you select Check results"]) &&
      has("lib/services/applications.ts", ["lockExclusions", "applyExclusionLock"]) &&
      has(TYPED, ["not_provided", "base.exclusions"]),
  },
  {
    id: "CB05",
    name: "UBO identity, Directly/Indirectly, listed PLC branch, control alternative, partnership/LLP reuse",
    ok:
      has(CFG, ["LE_HOLDING_OPTIONS", "listedPlc", "controlMode"]) &&
      has(VAL, ["Choose Directly or Indirectly", "plc-ticker", "decision-making basis"]) &&
      has(`${UI}/LegalEntityBankSteps.tsx`, ["Official listing webpage (optional)", "Intermediary entity, nominee or trustee (optional)"]),
  },
  {
    id: "CB06",
    name: "Foundation/Association/Trust roles, entity-held roles with look-through, group request, UBO personal-account request",
    ok:
      has(CFG, ["LE_ASSOCIATION_ROLES", "Protector / guardian", "Actual ultimate control", "uboPersonalRequestApplies"]) &&
      has(VAL, ["not the ultimate natural person", "Add a Protector row"]) &&
      has(TYPED, ["entityHolders", "isUltimateNaturalPerson: false"]),
  },
  {
    id: "CB07A",
    name: "Main contact + corporate authority (upload or e-signature), wording, resend, resume link",
    ok:
      has(`${UI}/LegalEntityBankAuthority.tsx`, ["Send secure signing link", "Resend signing link", "Preview authorisation and email"]) &&
      has("lib/authority/wording.ts", ["Authorisation request for", "corporateAuthorityWording", "decideAuthorityRequest"]) &&
      has("lib/services/authority.ts", ["notifyRepresentativeAccepted", "signatureNeedsVerification"]) &&
      has("lib/db/schema.ts", ["subject_identifier"]) &&
      existsSync(join(root, "drizzle", "0003_cb_corporate_authority.sql")),
  },
  {
    id: "CB07",
    name: "One remote preference, language list, compact review, exclusions last, Check results",
    ok:
      has(CFG, ["Remote is a must-have", "Remote is preferred", "No preference", "LE_LANGUAGES"]) &&
      has(TYPED, ["onboardingFromRemotePreference"]) &&
      has("components/QuestionnaireWizard.tsx", ["Check results"]),
  },
  {
    id: "CB08",
    name: "Corporate manual review gate unchanged; two-account partial coverage; explicit provider declarations",
    ok:
      has("lib/services/applications.ts", ["requiresManualResultsRelease", "enterUnderReview"]) &&
      has("lib/matching/le-bank-coverage.ts", ["Partial coverage", "applyBankProviderDeclarations"]),
  },
  {
    id: "CB09-CB11",
    name: "Shared results, basket, tracking (reused from PB09-PB11, authority checked on confirmation)",
    ok:
      has("lib/services/basket.ts", ["assertRepresentativeAuthority"]) &&
      has("lib/commercial/introduction-fees.ts", ["RENEWAL_DAYS"]),
  },
];

let failed = 0;
for (const c of checks) {
  const status = c.ok ? "ok  " : "FAIL";
  if (!c.ok) failed += 1;
  console.log(`${status} ${c.id} ${c.name}`);
}
if (failed) {
  console.error(`\n${failed} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll CB static checks passed.");
