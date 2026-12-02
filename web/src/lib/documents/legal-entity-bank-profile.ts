/**
 * CB08 / G05 — Admin DOCX fields for the corporate Business bank account route.
 * Only active answers are exported (inactive branches are already absent from the typed record). Admin-only:
 * includes named owners and control parties for manual review. Provenance (website source, declared vs verified)
 * stays visible; nothing here is presented as verified.
 */

import type { DocxField } from "./docx-profile";

type R = Record<string, unknown>;

function obj(v: unknown): R {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as R) : {};
}
function arr(v: unknown): R[] {
  return Array.isArray(v) ? (v as R[]) : [];
}
function text(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (Array.isArray(v)) return v.map(String).join("; ");
  return String(v);
}

export function isLegalEntityBankTyped(typed: R): boolean {
  const bank = obj(obj(typed.requirements).bank);
  return typed.route === "bank" && typeof bank.leVersion === "string";
}

export function legalEntityBankProfileFields(typed: R): DocxField[] {
  const fields: DocxField[] = [];
  const push = (section: DocxField["section"], label: string, value: unknown, source?: string) => {
    const rendered = text(value);
    if (!rendered) return;
    fields.push({ section, label, value: rendered, source });
  };

  const applicant = obj(typed.applicant);
  const business = obj(typed.business);
  const ownership = obj(applicant.ownership);
  const bank = obj(obj(typed.requirements).bank);
  const contact = obj(obj(typed.context).contact);
  const trust = obj(applicant.trust);

  push("overview", "Legal structure", applicant.legalStructureLabel, "Declared");
  push("overview", "Structure explanation", applicant.structureExplanation, "Declared");
  if (applicant.trust) {
    push("overview", "Trust established in", trust.establishedIn, "Declared");
    push("overview", "Trust governing law", trust.governingLaw, "Declared");
    push("overview", "Administration / trustee jurisdictions", trust.administrationJurisdictions, "Declared");
  }

  push("business", "Industries", business.industries, "Declared");
  push("business", "Website status", business.websiteStatus, "Declared");
  const review = obj(business.websiteReview);
  if (Object.keys(review).length) {
    push("business", "Website source URL", review.sourceUrl, "Website retrieval");
    push("business", "Website retrieval status / time", `${text(review.retrievedAt)} — ${text(review.retrievalStatus)}`, "Website retrieval");
    push("business", "Description confirmed by applicant", review.confirmed ? "Yes" : "No");
  }
  push("business", "Website reason", business.websiteReason, "Declared");
  push("business", "Employees", business.employees, "Declared");
  push("business", "Offices", `${text(business.officeMode)} ${text(business.officeCountries)}`.trim(), "Declared");

  push("regulatory", "Authorisation status", business.licenceStatus, "Declared — not verified");
  push("regulatory", "Licensing clarification", business.licenceClarification, "Declared");
  for (const p of arr(business.permissions)) {
    push(
      "regulatory",
      "Licence",
      `${text(p.name)} · ref ${text(p.number)} · ${text(p.authority)} · ${text(p.jurisdiction)}${p.holder ? ` · holder ${text(p.holder)}` : ""}`,
      "Declared — not verified"
    );
  }
  push("regulatory", "EU payment agent", business.euAgent, "Declared");

  for (const p of arr(applicant.persons)) {
    push(
      "ownership",
      `Natural person ${text(p.id)}`,
      [
        text(p.fullName),
        p.dateOfBirth ? `born ${text(p.dateOfBirth)}` : "",
        text(p.controlRoles),
        p.sharePercentage ? `${text(p.sharePercentage)}% ${text(p.holding)}` : "",
        p.intermediary ? `via ${text(p.intermediary)}` : "",
        p.decisionMakingBasis ? `basis: ${text(p.decisionMakingBasis)}` : "",
        `nationality ${text(p.nationalities)}`,
        `resident ${text(p.residence)}`,
      ]
        .filter(Boolean)
        .join(" · "),
      "Declared"
    );
  }
  for (const h of arr(ownership.entityHolders)) {
    push(
      "ownership",
      `Entity-held role ${text(h.id)}`,
      `${text(h.role)} · ${text(h.name) || "entity"} · ${text(h.jurisdiction)} · individuals: ${text(h.underlyingPersonIds) || "unresolved"} ${text(h.clarification)}`,
      "Declared — not the ultimate natural person"
    );
  }
  for (const s of arr(applicant.shareholders)) {
    push("ownership", `Entity owner ${text(s.id)}`, `${text(s.jurisdiction)} · ${text(s.sharePercentage)}%`, "Declared");
  }
  for (const c of arr(ownership.controlParties)) push("ownership", `Control party ${text(c.id)}`, `${text(c.role)} — ${text(c.description)}`, "Declared");
  const listing = obj(ownership.listing);
  if (Object.keys(listing).length) {
    push("ownership", "Listing", `${text(listing.exchange)} · ${text(listing.ticker)} ${text(listing.url)}`.trim(), "Declared — listing not yet verified");
  }
  push("ownership", "Protector", ownership.protector, "Declared");
  const group = obj(applicant.group);
  if (group.member) {
    push("ownership", "Group", `${text(group.name)} — same institution for group companies: ${text(group.sameInstitution) || "—"}`, "Declared");
  }
  for (const s of arr(applicant.subsidiaries)) {
    push(
      "ownership",
      `Subsidiary ${text(s.id)}`,
      `${text(s.legalName)} · ${text(s.incorporationCountry)} · ${text(s.activities)}`,
      s.source === "website" ? "Website extracted, applicant confirmed" : "Declared"
    );
  }
  const file = obj(applicant.groupStructureFile);
  if (Object.keys(file).length) push("ownership", "Group structure file", `${text(file.name)} (${text(file.size)} bytes, sha256 ${text(file.sha256)})`, "Restricted to authorised roles");
  const ubo = obj(applicant.uboPersonalAccount);
  if (ubo.requested) push("ownership", "Owners' personal-account request", `Requested (${text(ubo.level)})`, "Declared");

  push("ownership", "Main contact", `${text(contact.name)} <${text(contact.email)}> — ${text(contact.capacity)}${contact.firm ? `, ${text(contact.firm)}` : ""}`);
  push("ownership", "Authority state", contact.authority ? "Accepted / confirmed" : "Not confirmed");
  push("ownership", "Privacy notice acknowledged", contact.privacyAcknowledged ? "Yes" : "No");

  const accounts = obj(bank.accounts);
  push("solutions", "Accounts requested", `${accounts.operating ? "Operating" : ""}${accounts.clientFunds ? " + dedicated client funds" : ""}`.trim());
  push("solutions", "Currencies", arr(bank.currencies).map((c) => `${text(c.value)} (${text(c.level)})`));
  const multi = obj(bank.multicurrency);
  if (multi.requested) push("solutions", "Multicurrency account", `Balances: ${text(multi.balances)} (${text(multi.level)})`);
  push("solutions", "Payment methods", arr(bank.paymentMethods).map((r) => `${text(r.currency)} ${text(r.label)}`));
  push("solutions", "Purposes", bank.purposes);
  push("solutions", "Capabilities", arr(bank.capabilities).map((c) => `${text(c.value)} (${text(c.level)})`));
  const cf = obj(bank.clientFunds);
  push("solutions", "Client-funds structure preference", cf.structurePreferences, "Preference — not a safeguarding claim");
  for (const [id, f] of Object.entries(obj(bank.underlyingClients))) {
    const facility = obj(f);
    if (facility.requested) {
      push("solutions", id === "viban" ? "Virtual IBANs for underlying clients" : "BaaS for client offering", `${text(facility.level)} ${text(facility.notes)}`.trim());
    }
  }
  push("solutions", "Remote onboarding preference", bank.remoteOnboarding);

  const existing = obj(obj(typed.context).existingBanking);
  push("other", "Current banking relationships", arr(existing.relationships).map((r) => `${text(r.name)} ${text(r.country)}`.trim()));
  push("solutions", "Institution exclusions", typed.exclusions, "Locked at first Check results");

  for (const [account, sch] of Object.entries(obj(bank.schedules))) {
    for (const dir of ["incoming", "outgoing"] as const) {
      for (const c of arr(obj(obj(sch)[dir]).byCurrency)) {
        push(
          "financial",
          `${account} — ${text(c.currency)} ${dir}`,
          [
            text(c.state),
            c.active ? `${text(c.countBand)} payments / ${text(c.amountBand)}` : "",
            c.countriesUnknown ? "countries not yet known" : text(c.countries),
            text(c.purposes),
            text(c.clientMoneyDescription),
            c.counterparties ? `counterparties: ${text(c.counterparties)}` : "",
            text(c.explanation),
          ]
            .filter(Boolean)
            .join(" · "),
          "Declared"
        );
      }
    }
  }
  return fields;
}
