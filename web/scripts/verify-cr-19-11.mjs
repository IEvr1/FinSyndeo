/**
 * Static verification for Changes 19-11-26 / 04 Financial Institution Correspondent Account (CR00-CR11, CR00A).
 *
 * Run: node scripts/verify-cr-19-11.mjs   (behavioural coverage: npx vitest run tests/cr-19-11.test.ts)
 * Supersedes scripts/verify-correspondent-changes.mjs (older wording checks intentionally differ now).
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

const D = "components/questionnaire/correspondent/";
const CFG = "lib/questionnaire/correspondent-config.ts";
const VAL = "lib/questionnaire/validate-correspondent.ts";
const TYPED = "lib/questionnaire/correspondent-typed.ts";

const checks = [
  {
    id: "CR00",
    name: "Website-first Quick Check (page 70): Review website / Continue with manual details, two-choice scope, anonymous aggregate API, 30-day refresh, scope Select all / Done / Widen / Stop",
    ok:
      has(CFG, ["[0, 1, 70, 71, 72, 30, 31, 32, 33, 39, 4, 40]", "Operating account — own funds + dedicated client-funds account", "These are preliminary results."]) &&
      has(D + "CorrespondentQuickCheck.tsx", ["Review website", "Continue with manual details", "Save Quick Check", "Widen search", "Select all", "Stop", "Authorisation jurisdiction is the same as incorporation"]) &&
      has("lib/quick-check/correspondent.ts", ["runCorrespondentQuickCheck", "buildTypedData", "aggregateProviders"]) &&
      has("app/api/public/quick-check/route.ts", ["runCorrespondentQuickCheck", '"correspondent"']),
  },
  {
    id: "CR00A",
    name: "Main contact and authority (page 71): director declaration; others upload or e-sign; accepted authority bound to applicant/representative/signatory; server gate",
    ok:
      has(D + "CorrespondentContactStep.tsx", ["Authority to act", "Limited authorisation", "Resend signing link", "coAuthorityMatches", 'service: "correspondent"']) &&
      has("lib/authority/wording.ts", ["CR-AUTH-2026-11-19-DRAFT", "Correspondent / Payment Account", "operational tools introductions"]) &&
      has("lib/services/authority.ts", ["assertCorrespondentAuthority", "correspondentAuthorityMatches", "CORRESPONDENT_AUTHORITY_WORDING_VERSION"]) &&
      has("app/api/applications/[id]/authority/route.ts", ['"correspondent"']),
  },
  {
    id: "CR01",
    name: "Institution category dropdown (approved labels, shared ids, no default); authorisation jurisdiction; MSB+Canada, CASP/VASP and MiCA branches; explicit provider mapping",
    ok:
      has(CFG, ["Investment firm / forex broker", "Investment Fund / Private Debt Fund", "Virtual asset service provider (VASP)", "CO_PROVIDER_TYPE_MAP", "providerAcceptsInstitutionType"]) &&
      has(D + "CorrespondentSteps.tsx", ["CO_INSTITUTION_CATEGORIES.map", "Authorisation jurisdiction is the same as incorporation", "Canadian MSB", "MiCA status"]) &&
      has(VAL, ["isMsbCanada", "micaApplies", "isCrypto"]) &&
      hasNone(D + "CorrespondentSteps.tsx", ["service-card-grid"]),
  },
  {
    id: "CR02",
    name: "Required searchable regions (8 shared ids, no overlap); specific countries removed; operator question separate from nested processing",
    ok:
      has(CFG, ["European Union (EU)", "Latin America and Caribbean (LATAM)", "regionOverlaps", "Only our institution will operate it", "Our clients will also have direct access"]) &&
      has(D + "shared.tsx", ["Where are your underlying clients based?"]) &&
      hasNone(D + "CorrespondentSteps.tsx", ["Specific underlying client countries", "Broad regions"]) &&
      has(TYPED, ["underlyingIndustryIds", "underlyingIndustryAmbiguous"]),
  },
  {
    id: "CR03",
    name: "Operating baseline + client-funds scope; client-funds-only structures; clearing retired; concise labels; safeguarding needs explicit confirmation",
    ok:
      has(CFG, ["CO_RETIRED_SERVICES", "Card issuing for your clients", "Fixed-term deposits (own funds)", "activeStructures"]) &&
      has(D + "ServicesFlowsStep.tsx", ["Yes, add the client-funds account", "co-highrisk-notes", "Client-funds account structures"]) &&
      hasNone(CFG, ["BaaS is not synonymous", "not merchant acquiring"]),
  },
  {
    id: "CR04",
    name: "CurrencyGrid (EUR/GBP, USD/Multicurrency, Other incl. CHF); Good to have saved = displayed = validated; per-currency per-account schedules; new bands",
    ok:
      has(D + "shared.tsx", ["CurrencyGrid", 'checked={value === "preferred"}', "Expected activity", "CO_COUNT_RANGES", "amountBandLabel"]) &&
      hasNone(D + "shared.tsx", ['value !== "required"']) &&
      has(CFG, ["Up to 50,000", "Over 1 million", '"1–10"', "CO_AMOUNT_LIMITS"]) &&
      hasNone(D + "ServicesFlowsStep.tsx", ["Whose money will be held"]),
  },
  {
    id: "CR05",
    name: "MLRO label, unchecked 'MLRO is based in [country of incorporation]' shortcut for both arrangements; incorporation change clears it; DDQ removed",
    ok:
      has(D + "CorrespondentSteps.tsx", ["MLRO is based in", "CO_MLRO_SHORTCUT_FOR_KEY"]) &&
      has(VAL, ["The incorporation country changed"]) &&
      hasNone(D + "CorrespondentSteps.tsx", [/DDQ/, /Wolfsberg/]),
  },
  {
    id: "CR06",
    name: "Named UBOs: full name, past DOB, %, Directly/Indirectly (+optional intermediary), nationalities/residence; corporate shareholder names; listed/partnership/non-share branches; group preferences",
    ok:
      has(D + "OwnershipStep.tsx", ["How is this ownership held?", "Shareholder legal name", "Stock exchange", "Intermediary company, nominee or trustee details"]) &&
      has(CFG, ["Association, foundation, trust or other non-share structure", "Listed company (PLC)", "Partnership / LLP"]) &&
      has(VAL, ["isPastDate", "CO_UBO_COVERAGE_TARGET", "Direct beneficial owners and corporate shareholders"]) &&
      has(TYPED, ["correspondentReviewParties", "dateOfBirth"]),
  },
  {
    id: "CR07",
    name: "No onboarding step; eight numbered steps; compact active review rows; exclusions at the end; Check results",
    ok:
      has(CFG, ["Page 5 (Contact and onboarding) is retired", "CO_RETIRED_PAGES"]) &&
      has("lib/questionnaire/correspondent-summary.ts", ["correspondentSummary", "Main contact and authority"]) &&
      has("components/QuestionnaireWizard.tsx", ["co-exclusions", "Institutions to exclude (optional)", "validateCorrespondentAll"]) &&
      has(TYPED, ["onboardingMethods = []"]),
  },
  {
    id: "CR08",
    name: "Results groups (accounts / tools), tools free, compare up to 3, shared basket/fees engine, independent introduction states",
    ok:
      has("components/applicant/ResultsFlow.tsx", ["Correspondent account providers", "Operational tools and infrastructure providers", "prev.length >= 3 ? prev"]) &&
      has("app/api/applications/[id]/matches/route.ts", ['group: klass === "tools"']) &&
      has("lib/matching/correspondent-coverage.ts", ["groupResults"]) &&
      has("lib/commercial/introduction-fees.ts", ["FEE_TOOLS_MINOR"]),
  },
  {
    id: "CR09",
    name: "New-provider notifications on results (unchecked, Save preference, restored state, server-confirmed); alert decision + deduplicated email; typed values",
    ok:
      has(D + "ResultsNotification.tsx", ["Email me when new providers match my requirements", "Save preference", "data.saved !== true"]) &&
      has("lib/services/provider-alerts.ts", ["decideNewProviderAlert", "newProviderAlertKey", "notifyNewProviderMatches"]) &&
      has("components/applicant/ResultsFlow.tsx", ["ResultsNotification"]),
  },
  {
    id: "CR10",
    name: "Optional Yes/No tools question; list only for Yes; separate tools matching (capability subset, location, types, pending applicants)",
    ok:
      has(CFG, ["Core banking or payments software", "Business verification (KYB)", "activeTools"]) &&
      has(D + "ServicesFlowsStep.tsx", ["Do you need any tools or infrastructure for your institution’s operations?"]) &&
      has("lib/matching/correspondent-coverage.ts", ["matchToolsOffering", "acceptsPendingApplicants"]),
  },
  {
    id: "CR11",
    name: "Manual corporate gate applies to institution route; server re-validation; deterministic evaluator (accounts, rails, limits, regions, access, structures, high-risk, pending licence); DOCX",
    ok:
      has("lib/services/manual-review.ts", ['"institution"']) &&
      has("lib/services/correspondent-rules.ts", ["assertCorrespondentServerRules"]) &&
      has("lib/services/applications.ts", ["assertCorrespondentServerRules"]) &&
      has("lib/matching/correspondent-coverage.ts", ["matchCorrespondentOffering", "bandVsLimit", "applyCorrespondentDeclarations", "Non-EU Forex"]) &&
      has("lib/matching/index.ts", ["applyCorrespondentDeclarations"]) &&
      has("lib/documents/correspondent-profile.ts", ["correspondentProfileFields"]) &&
      has("lib/documents/docx-profile.ts", ["correspondentProfileFields"]),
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
