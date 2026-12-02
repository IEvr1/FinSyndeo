import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (...p) => join(root, "src", ...p);
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");

const checks = [];
const check = (id, ok, detail) => checks.push({ id, ok, detail });

const config = read(src("lib/provider-apply/config.ts"));
const apply = read(src("components/provider-apply/ProviderApplyContent.tsx"));
const offers = read(src("components/provider-apply/product-offer-fields.tsx"));
const industries = read(src("lib/catalogues/industries.ts"));
const fees = read(src("lib/commercial/introduction-fees.ts"));

check("PR01-website", apply.includes("Retrieve institution details") && apply.includes("website"), "Website retrieve + manual entry");
check("PR01-types", config.includes("CASP") && config.includes("Investment Fund / Private Debt Fund") && !config.includes("Fund Manager/AIFM"), "Institution catalogue");
check("PR03-families", config.includes('crypto: "Crypto') && config.includes("Operational software") && config.includes("FAMILY_ORDER"), "Seven product families incl. crypto + tools");
check("PR03-selector", apply.includes("FAMILY_ORDER") && apply.includes("FAMILIES"), "Product family selector wired");
check("PR08-shipping", config.includes("Shipping / vessel finance"), "Financing tabs include Shipping / vessel finance");
check("PR09-crypto-services", config.includes("Custody / wallets") && config.includes("Fiat-to-crypto"), "CASP/VASP commercial services");
check("PR10-tools", config.includes("Core banking or payments software") && fees.includes("tools"), "Tools family + free tools pricing");
check("PR04-g08", industries.includes("cbd_products") && industries.includes("arms_defence"), "Higher-risk G08 industries available");
check("G08-no-other", !industries.match(/label:\s*"Other"/), "No generic Other industry");

const failed = checks.filter((c) => !c.ok);
for (const c of checks) console.log(`${c.ok ? "OK  " : "FAIL"} ${c.id} — ${c.detail}`);
console.log(`\n${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exit(1);
