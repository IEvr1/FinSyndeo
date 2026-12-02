/**
 * CR11.1-2 — Correspondent / Payment Account fields for the complete Admin-only DOCX profile (G05).
 * Built from the saved ACTIVE typed record only (retired fields, inactive branches and inactive history never appear).
 * Prepares the applicant, named natural owners and control parties, entity shareholders and provenance for the manual
 * SOPHIMA review. Directors are not asked; where approved public sources provide them they are added by the reviewer.
 * Export approves nothing and generates no risk score.
 */

import type { DocxField } from "./docx-profile";

type M = Record<string, unknown>;

const asM = (v: unknown): M => (v && typeof v === "object" && !Array.isArray(v) ? (v as M) : {});
const asList = (v: unknown): M[] => (Array.isArray(v) ? (v as M[]) : []);
const txt = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

export function isCorrespondentTyped(typed: M): boolean {
  return typed.route === "institution" && Boolean(asM(asM(typed.requirements).correspondent).crVersion);
}

function scheduleLine(s: M): string {
  const part = (label: string, d: M) => {
    const state = txt(d.state);
    if (state === "none") return `${label}: no activity`;
    if (state === "unknown") return `${label}: not yet known`;
    const amount = d.amountMin != null ? `${txt(d.amountMin)}–${d.amountMax != null ? txt(d.amountMax) : "open"} ${txt(s.currency)}` : "—";
    const count = d.countMin != null ? `${txt(d.countMin)}–${d.countMax != null ? txt(d.countMax) : "open"} payments` : "—";
    const countries = (d.countries as string[] | undefined)?.join(", ");
    return `${label}: ${amount}/month, ${count}/month${countries ? `, countries ${countries}` : ""}${d.purpose ? `, purpose ${txt(d.purpose)}` : ""}`;
  };
  return `${txt(s.currency)} — ${part("incoming", asM(s.incoming))}; ${part("outgoing", asM(s.outgoing))}`;
}

export function correspondentProfileFields(typed: M): DocxField[] {
  const out: DocxField[] = [];
  const add = (section: DocxField["section"], label: string, value: unknown, source = "Declared") => {
    const t = Array.isArray(value) ? value.map(txt).filter(Boolean).join("; ") : txt(value);
    if (t) out.push({ section, label, value: t, source });
  };
  const applicant = asM(typed.applicant);
  const ctx = asM(typed.context);
  const contact = asM(ctx.contact);
  const r = asM(asM(typed.requirements).correspondent);
  const lookup = asM(typed.lookup);

  add("overview", "Institution category", r.institutionCategoryLabel);
  add("overview", "Registered legal name", applicant.name);
  add("overview", "Incorporation country", applicant.jurisdiction);
  add("overview", "Registration number", applicant.registration);
  add("overview", "Website", applicant.website);
  if (applicant.websiteUnavailable) add("overview", "Website unavailable", asM(applicant.websiteUnavailable).reason);
  add(
    "overview",
    "Website lookup",
    lookup.status && lookup.status !== "not_run" ? `${txt(lookup.status)} · ${txt(lookup.source)} · ${txt(lookup.at)} (suggestions only; nothing verified)` : "",
    "Lookup"
  );

  add("ownership", "Main contact", `${txt(contact.name)} <${txt(contact.email)}>`);
  add("ownership", "Capacity", contact.capacity);
  add("ownership", "Authority state", contact.authority === true ? "Accepted / declared" : "Not accepted");

  add("regulatory", "Regulatory status (stated, not verified)", r.status);
  add("regulatory", "Authorisation jurisdiction", r.authorisationJurisdiction);
  add("regulatory", "Regulator / authority", r.authority);
  add("regulatory", "Licence / registration reference", r.permission);
  add("regulatory", "Public register URL", r.registerLink);
  add("regulatory", "Permitted activities", r.permittedActivities);
  add("regulatory", "Operating model", r.operatingModel);
  const msb = asM(r.msbCanada);
  if (Object.keys(msb).length) {
    add("regulatory", "Canadian MSB", `staffed office: ${txt(msb.office)} · director in Canada: ${txt(msb.director)} · Bank of Canada PSP: ${txt(msb.bankOfCanada)}`);
  }
  const casp = asM(r.casp);
  if (Object.keys(casp).length) {
    add("regulatory", "Crypto services", casp.services);
    add("regulatory", "Crypto-assets / networks", casp.assets);
    add("regulatory", "EU crypto activity", casp.euActivity === true ? "Yes" : "No");
    if (casp.mica) add("regulatory", "MiCA status", casp.mica);
    add("regulatory", "Self-hosted wallets · Travel Rule · blockchain screening", `${txt(casp.wallets)} · ${txt(casp.travelRule)} · ${txt(casp.chainScreening)}`);
  }

  add("business", "Underlying client types", r.underlyingTypes);
  add("business", "Client industries and activities", r.underlyingDescription);
  add("business", "Shared industry ids", [...((r.underlyingIndustryIds as string[]) ?? []), ...((r.underlyingIndustryIdsInferred as string[]) ?? []).map((x) => `${x} (inferred)`)]);
  add("business", "Underlying client regions", r.underlyingRegionLabels);
  add("business", "Nested institution processing", r.nestedProcessing);
  add("business", "Nested details", r.nestedProcessingDetails);
  add("business", "Direct client access (who operates the account)", r.directClientAccess);
  add("business", "Access details", r.directClientAccessDetails);

  add("solutions", "Account scope", r.clientFundsAccount === true ? "Operating account — own funds + dedicated client-funds account" : "Operating account — own funds");
  add("solutions", "Client-funds structures", r.accountStructures);
  add("solutions", "Requested services", asList(r.capabilities).map((c) => txt(c.value)));
  add("solutions", "Other service", r.otherCapability);
  add("solutions", "Forex / gambling underlying clients", r.highRiskUnderlying);
  add("solutions", "Forex / gambling requirements", r.highRiskNotes);
  add(
    "solutions",
    "Currencies",
    asList(r.currencies).map((c) => `${txt(c.value)} (${c.level === "essential" ? "Must-have" : "Good to have"})`)
  );
  const multi = asM(r.multicurrency);
  if (multi.requested === true) add("solutions", "Multicurrency", `${multi.level === "essential" ? "Must-have" : "Good to have"} (balances: ${((multi.currencies as string[]) ?? []).join(", ")})`);
  add("solutions", "Payment rails (apply to every selected account)", asList(r.rails).map((x) => `${txt(x.label)} (${x.level === "essential" ? "Must-have" : "Good to have"})`));
  const tools = asM(r.tools);
  if (tools.requested === true) {
    add("solutions", "Operational tools and infrastructure", asList(tools.capabilities).map((t) => txt(t.label)));
  }

  for (const s of asList(r.operationalSchedules)) add("financial", `Operating account ${txt(s.currency)}`, scheduleLine(s));
  for (const s of asList(r.clientFundsSchedules)) add("financial", `Client-funds account ${txt(s.currency)}`, scheduleLine(s));

  add("regulatory", "MLRO", `${txt(r.mlro)}${r.mlroCountry ? ` · based in ${txt(r.mlroCountry)}${r.mlroCountryFromIncorporation === true ? " (country of incorporation, explicitly confirmed)" : ""}` : ""}`);
  add("regulatory", "Documented AML/KYC controls", r.aml);
  add("regulatory", "Independent AML review", `${txt(r.audit)}${r.auditYear ? ` (${txt(r.auditYear)})` : ""}`);
  add("business", "Reason for the relationship", r.relationshipReason);
  add(
    "business",
    "Existing correspondent / payment relationships",
    asList(r.existingProviders).map((p) => [txt(p.name), txt(p.country), txt(p.status)].filter(Boolean).join(" · "))
  );

  add("ownership", "Ownership model", applicant.ownershipModel);
  const listing = asM(applicant.listing);
  if (Object.keys(listing).length) add("ownership", "Listing", `${txt(listing.exchange)} · ${txt(listing.ticker)}${listing.url ? ` · ${txt(listing.url)}` : ""}`);
  for (const sh of asList(applicant.shareholders)) {
    add("ownership", "Shareholder entity", `${txt(sh.name)} · ${txt(sh.jurisdiction)} · ${txt(sh.shareholdingPct)}%`);
  }
  for (const p of asList(applicant.persons)) {
    const roles = Array.isArray(p.roles) ? (p.roles as string[]).join(", ").replace(/_/g, " ") : "Person";
    add(
      "ownership",
      roles,
      `${txt(p.fullName)} · born ${txt(p.dateOfBirth)} · ${p.ownershipPct != null ? `${txt(p.ownershipPct)}% ${txt(p.holding)}${p.intermediary ? ` (${txt(p.intermediary)})` : ""} · ` : ""}${p.role ? `${txt(p.role)} · ` : ""}nationalities ${((p.nationalities as string[]) ?? []).join(", ")} · residence ${txt(p.residence)}`
    );
  }
  add("ownership", "Ownership / control clarification", r.ownershipClarification);
  const group = asM(applicant.group);
  add("ownership", "Part of a group", group.member === true ? `Yes${group.name ? ` (${txt(group.name)})` : ""}` : "No");
  if (group.member === true) {
    add("ownership", "Serve other group companies", group.sameInstitution);
    add("ownership", "Personal account for a beneficial owner", group.uboPersonalAccount);
  }

  // Related parties for the manual review, with provenance, relationship and time (no automated screening).
  for (const p of asList(typed.reviewParties)) {
    add("supporting", `Review party — ${txt(p.name)}`, `${txt(p.relationship)} · ${txt(p.country)} · source ${txt(p.source)} · recorded ${txt(p.recordedAt)}`);
  }
  add("other", "Institution exclusions (locked at Check results)", typed.exclusions);
  return out;
}
