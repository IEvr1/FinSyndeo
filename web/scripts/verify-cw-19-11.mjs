import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (...p) => join(root, "src", ...p);
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");

const checks = [];
const check = (id, ok, detail) => checks.push({ id, ok, detail });

const config = read(src("lib/questionnaire/crypto-config.ts"));
const validate = read(src("lib/questionnaire/validate-crypto.ts"));
const helpers = read(src("lib/questionnaire/crypto-helpers.ts"));
const ui = read(src("components/questionnaire/crypto/CryptoSteps.tsx"));
const wizard = read(src("components/QuestionnaireWizard.tsx"));
const selector = read(src("components/questionnaire/ApplicantRouteSelector.tsx"));
const flows = read(src("lib/questionnaire/flows.ts"));
const review = read(src("lib/services/manual-review.ts"));

check("CW01-route", selector.includes("crypto") && flows.includes("CRYPTO_FLOW"), "Company crypto route selectable + CRYPTO_FLOW");
check("CW01-qc", config.includes("quickCheck: 80") && ui.includes("Review website"), "Quick Check page 80 + website review");
check("CW02-contact", config.includes("contact: 81") && ui.includes("Privacy Notice"), "Contact and authority step");
check("CW03-entity-business", config.includes("entity: 82") && config.includes("business: 83"), "Entity + business activity pages");
check("CW04-services", config.includes("Wallets and custody") && validate.includes("validateCryptoWallet"), "Six wallet services + validation");
check("CW05-assets-fiat", config.includes("CRYPTO_ASSETS") && config.includes("Fiat deposits"), "Optional assets + fiat by operation");
check("CW06-funding", config.includes("CRYPTO_FUNDING_SOURCES") && validate.includes("validateCryptoFunding"), "Funding sources");
check("CW07-ownership", config.includes("ownership: 88") && validate.includes("validateCryptoOwnership"), "Ownership step");
check("CW08-review-gate", wizard.includes("CryptoSummary") && review.includes('"crypto"'), "Review UI + corporate G04 route");
check("CW09-11-shared", wizard.includes("isCryptoFlow") && validate.includes("validateCryptoAll"), "Wizard wired + full revalidation");

const failed = checks.filter((c) => !c.ok);
for (const c of checks) console.log(`${c.ok ? "OK  " : "FAIL"} ${c.id} — ${c.detail}`);
console.log(`\n${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exit(1);
