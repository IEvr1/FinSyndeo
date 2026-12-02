/**
 * G07 — Static verification for 19-11-26 shared package (Doc 00 / G01–G08).
 */
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (...p) => join(root, "src", ...p);

function read(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

const checks = [];
function check(id, ok, detail) {
  checks.push({ id, ok, detail });
}

const industries = read(src("lib/catalogues/industries.ts"));
const regions = read(src("lib/catalogues/regions.ts"));
const currencies = read(src("lib/catalogues/currencies.ts"));
const fees = read(src("lib/commercial/introduction-fees.ts"));
const review = read(src("lib/services/manual-review.ts"));
const docx = read(src("lib/documents/docx-profile.ts"));
const extract = read(src("lib/integrations/website-extract.ts"));
const quick = read(src("app/api/public/quick-check/route.ts"));
const selector = read(src("components/questionnaire/ApplicantRouteSelector.tsx"));
const schema = read(src("lib/db/schema.ts"));
const apps = read(src("lib/services/applications.ts"));
const matches = read(src("app/api/applications/[id]/matches/route.ts"));
const adminReview = read(src("app/admin/corporate-review/page.tsx"));
const exportApi = read(join(root, "src/app/api/admin/profile-export/route.ts"));

check("G01-scope-crypto-route", selector.includes("crypto") && !selector.includes("Both bank and merchant"), "Route selector has crypto; combined bank+merchant removed");
check("G01-currency-grid", currencies.includes("MULTICURRENCY") && currencies.includes("OTHER_FIAT"), "Multicurrency + Other fiat helpers present");
check("G02-quick-check-api", quick.includes("aggregates") && quick.includes("preliminary"), "Public Quick Check aggregate API present");
check("G02-no-provider-ids", quick.includes("Never returns provider") || quick.includes("never include"), "Quick Check contract forbids provider identity");
check("G03-website-extract", extract.includes("assertPublicHttpUrl") && extract.includes("Firecrawl"), "Shared website extract with SSRF guard; Firecrawl gated");
check("G03-provenance", read(src("lib/catalogues/provenance.ts")).includes("website_extracted"), "Fact provenance labels present");
check("G04-manual-review", review.includes("approved_release") && schema.includes("manual_review_decisions"), "Manual review service + table");
check("G04-results-gate", apps.includes("requiresManualResultsRelease") && matches.includes("gated"), "Corporate results gated server-side");
check("G04-admin-queue", adminReview.includes("Corporate results release"), "Admin corporate review queue page");
check("G05-docx", docx.includes("packProfileDocx") && exportApi.includes("packProfileDocx"), "DOCX export + Admin API");
check("G06-fees", fees.includes("FEE_BANK_MINOR = 25000") && fees.includes("FEE_NON_BANK_MINOR = 5000"), "Bank €250 / non-bank €50 fee model");
check("G06-tools-free", fees.includes("tools") && fees.includes("consumesFreeNonBank"), "Tools free + free non-bank entitlement");
check("G08-no-other-industry", !industries.match(/label:\s*"Other"/) && industries.includes("cbd_products"), "Industry catalogue without Other; includes CBD");
check("G08-regions", regions.includes("Europe outside the EU and UK") && regions.includes("REGION_CATALOGUE"), "Agreed eight-region catalogue");

const failed = checks.filter((c) => !c.ok);
for (const c of checks) {
  console.log(`${c.ok ? "OK" : "FAIL"}  ${c.id} — ${c.detail}`);
}
console.log(`\n${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exit(1);
