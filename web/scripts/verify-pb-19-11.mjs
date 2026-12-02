/**
 * Static verification for Changes 19-11-26 / 01 Individual Private Banking (PB01-PB11).
 * Supersedes scripts/verify-pb-aligned.mjs (older "Final Aligned" document).
 *
 * Run: node scripts/verify-pb-19-11.mjs   (behavioural coverage: npx vitest run tests/pb-19-11.test.ts)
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

const STEPS = "components/questionnaire/private-banking/PrivateBankingSteps.tsx";
const QC = "components/questionnaire/private-banking/PrivateBankingQuickCheck.tsx";
const CFG = "lib/questionnaire/private-banking-config.ts";
const VAL = "lib/questionnaire/validate-private-banking.ts";

const checks = [
  {
    id: "PB01",
    name: "Quick Check: country order, placement bands, CurrencyGrid, preliminary copy, fees, 30-day refresh, scope filters",
    ok:
      has(QC, [
        "Preliminary results",
        "Save Quick Check",
        "Refresh results",
        "Select all",
        "Widen search",
        "PbCountryBlock",
        "PbCurrencyBlock",
      ]) &&
      has("components/questionnaire/private-banking/PbCountryBlock.tsx", [
        "Nationality / nationalities",
        "Country of residence",
        "Country / countries of tax residence",
        "I also live in",
        "is one of my countries of tax residence",
      ]) &&
      has(CFG, ["€50,000 to under €250,000", "Over €5 million", "Not yet known", "PB_MIN_PLACEMENT_EUR = 50_000"]) &&
      has("app/api/public/quick-check/route.ts", [
        "These are preliminary results. The full assessment may show fewer options, including none.",
        "runPrivateQuickCheck",
      ]) &&
      has("components/questionnaire/private-banking/shared.tsx", ["CurrencyGrid"]),
  },
  {
    id: "PB02",
    name: "Main contact + written authority gates the full questionnaire (server-enforced)",
    ok:
      has(STEPS, ["Who is completing this assessment?", "On behalf of a client", "RepresentativeAuthorityPanel"]) &&
      has("lib/services/authority.ts", ["assertRepresentativeAuthority", "pending", "expired", "tokenHash"]) &&
      has("lib/services/applications.ts", ["assertRepresentativeAuthority"]) &&
      has(VAL, ["Written authority from the client must be accepted"]) &&
      has("lib/authority/wording.ts", ["It does not authorise opening or operating an"]),
  },
  {
    id: "PB03",
    name: "Personal details: DOB, separate applicant email, name rules",
    ok: has(STEPS, ["Tell us about yourself.", "Date of birth", "md:grid-cols-2"]) && has(VAL, ["isPastDate", "isAcceptableName"]),
  },
  {
    id: "PB04",
    name: "Banking needs: services, EUR 50k minimum, no liquid assets, Multicurrency/Other, optional relationships",
    ok:
      has(CFG, ["Savings / fixed deposits", "Other additional service", "No preference"]) &&
      has(STEPS, ["What other services would you like from the institution?", "Current banking relationships (optional)", "Institution name(s)"]) &&
      hasNone(STEPS, ["liquid assets"]) &&
      hasNone("components/questionnaire/private-banking/PrivateBankingSummary.tsx", ["Liquid assets"]) &&
      has("lib/questionnaire/buildTypedData.ts", ["assets: null"]),
  },
  {
    id: "PB05",
    name: "Funding methods, per-currency incoming/outgoing states, bands in selected currency",
    ok:
      has(STEPS, ["How will you fund the account?", "Main countries funds come from", "Main countries funds are sent to", "amountBandLabel"]) &&
      has(CFG, ["Own funds from a crypto wallet", "Expected activity", "No activity expected", "Above 100"]),
  },
  {
    id: "PB06",
    name: "FX (conditional) and independent own-wallet crypto activity",
    ok:
      has(STEPS, ["Do you want to convert funds into crypto and send them to your own wallet?", "Add another currency pair", "pbFxApplies"]) &&
      has(VAL, ["Source and target currencies must differ"]),
  },
  {
    id: "PB07",
    name: "Progress saved + retry; exclusions last, locked on first Check results",
    ok:
      has("components/QuestionnaireWizard.tsx", ["Progress saved.", "Retry save", "Institution exclusions (optional)", "Check results"]) &&
      has("lib/services/exclusions.ts", ["lockExclusions", "applyExclusionLock", "providerExcluded"]) &&
      has("lib/services/applications.ts", ["lockExclusions", "applyExclusionLock", "providerExcluded"]),
  },
  {
    id: "PB08",
    name: "PB screening path (low risk opens immediately; outage blocks auto-clearance); messages",
    ok:
      has("lib/services/pb-screening.ts", [
        "More information needed",
        "We're unable to proceed with this request.",
        "Currently, we do not have a provider that meets your requirements.",
        "Required-source outages",
      ]) &&
      has("lib/services/manual-review.ts", ["isPrivateBankingRoute", "recordPbClearance"]),
  },
  {
    id: "PB09",
    name: "Anonymous results: reference, type/country, fee, sort/filter, compare, basket, requested state",
    ok:
      has("components/applicant/ResultsFlow.tsx", ["Add to basket", "Introduction requested on", "All institution types", "Compare selected"]) &&
      hasNone("app/api/applications/[id]/matches/route.ts", ["providerCode:"]),
  },
  {
    id: "PB10",
    name: "Basket, fees, server-side confirmation, disclaimer",
    ok:
      has("components/applicant/ResultsFlow.tsx", ["Your basket", "Remove introduction", "Confirm free introduction", "No payment required", "Continue to payment", "Back to solutions", "Track my introductions"]) &&
      has("lib/services/basket.ts", ["confirmBasket", "priceBasket", "confirmPaidIntroduction", "does not guarantee application acceptance"]),
  },
  {
    id: "PB11",
    name: "30-day renewals, delivery labels, remedies",
    ok:
      has("components/applicant/ResultsFlow.tsx", ["Each introduction becomes available again", "Sending unsuccessful", "Preparing introduction"]) &&
      has("lib/services/basket.ts", ["remedyFailedIntroduction", "introductionsView"]) &&
      has("lib/services/introductions.ts", ["delivery_failed", "can no longer be sent"]),
  },
];

let failed = 0;
console.log("Private Banking 19-11-26 — static verification\n");
for (const c of checks) {
  console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.id} — ${c.name}`);
  if (!c.ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} static checks pass.`);
process.exit(failed ? 1 : 0);
