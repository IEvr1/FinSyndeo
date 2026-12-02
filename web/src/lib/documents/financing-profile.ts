/**
 * FN16.4 — financing fields for the complete Admin DOCX profile (G05).
 * Built from the saved ACTIVE typed record only: inactive facilities and security after No, retired onboarding and the
 * removed cross-service preferences never appear. Requested financing currency, reporting currency, facility currencies
 * and collateral valuation currency stay distinct. Zero stays distinct from unknown. Export itself approves nothing.
 */

import type { DocxField } from "./docx-profile";

type M = Record<string, unknown>;

const asM = (v: unknown): M => (v && typeof v === "object" && !Array.isArray(v) ? (v as M) : {});
const asList = (v: unknown): M[] => (Array.isArray(v) ? (v as M[]) : []);
const txt = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

function money(amount: unknown, currency: unknown, unknown = "Not provided"): string {
  if (amount === null || amount === undefined || amount === "") return unknown;
  return `${txt(amount)} ${txt(currency)}`.trim();
}

export function isFinancingTypedRecord(typed: M): boolean {
  return typed.route === "financing";
}

export function financingProfileFields(typed: M): DocxField[] {
  const out: DocxField[] = [];
  const add = (section: DocxField["section"], label: string, value: unknown, source = "Declared") => {
    const t = Array.isArray(value) ? value.map(txt).filter(Boolean).join("; ") : txt(value);
    if (t) out.push({ section, label, value: t, source });
  };
  const applicant = asM(typed.applicant);
  const business = asM(typed.business);
  const ctx = asM(typed.context);
  const contact = asM(ctx.contact);
  const req = asM(asM(typed.requirements).finance);

  add("overview", "Registered entity name", applicant.name);
  add("overview", "Legal entity type", applicant.entityType);
  add("overview", "Incorporation country", applicant.jurisdiction);
  add("overview", "Incorporation date", applicant.incorporationDate);
  add("overview", "Registration number", applicant.registration);
  add("overview", "Website", business.website);

  add("business", "Industries", business.industryLabels ?? business.industries);
  add("business", "Business activity description", business.activity);
  for (const p of asList(business.permissions)) {
    add(
      "regulatory",
      "Licence / authorisation",
      `${txt(p.name)} · ref ${txt(p.reference)} · ${txt(p.regulator)} · ${txt(p.jurisdiction)}${p.holder ? ` · holder ${txt(p.holder)}` : ""} (stated, not verified)`
    );
  }
  if (business.licenceClarification === true) add("regulatory", "Licence", "To be clarified");
  add("business", "Offices", business.office);
  add("business", "Employees", business.employees);

  add("ownership", "Main contact", `${txt(contact.name)} <${txt(contact.email)}>`);
  add("ownership", "Capacity", contact.capacity);
  add("ownership", "Authority state", contact.authority === true ? "Accepted / declared" : "Not accepted");
  const sig = asM(contact.signatory);
  add("ownership", "Authorised signatory", txt(sig.name) ? `${txt(sig.name)} <${txt(sig.email)}>` : "");
  for (const s of asList(applicant.shareholders)) {
    add("ownership", "Legal-entity holder", `${txt(s.legalName)} · ${txt(s.jurisdiction)}${s.interestPct != null ? ` · ${txt(s.interestPct)}%` : ""}`);
  }
  for (const p of asList(applicant.persons)) {
    const role = Array.isArray(p.roles) ? (p.roles as string[]).join(", ").replace(/_/g, " ") : "Person";
    add(
      "ownership",
      role,
      `${txt(p.name)} · born ${txt(p.dateOfBirth)} · ${p.ownershipPct != null ? `${txt(p.ownershipPct)}% ` : ""}${txt(p.holding)}${p.basisOfControl ? ` · basis of control: ${txt(p.basisOfControl)}` : ""} · nationalities ${(p.nationalities as string[] | undefined)?.join(", ") ?? ""} · residence ${txt(p.residence)}`
    );
  }
  const group = asM(applicant.group);
  add("ownership", "Part of a group", group.member === true ? `Yes${group.name ? ` (${txt(group.name)})` : ""}` : "No");
  const own = asM(req.ownership);
  add("ownership", "Ownership mode", own.mode);
  add("ownership", "Unconfirmed ownership structure", own.clarification);

  // Financing need
  add("solutions", "Financing purpose", req.purposeLabel);
  add("solutions", "Purpose explanation (Other)", req.otherCapability);
  add("solutions", "Financing amount (requested financing currency)", money(req.amount, req.financingCurrency, ""));
  add("solutions", "Use of funds", req.useOfFunds);
  add("solutions", "When financing is needed", req.requiredDate ? `On ${txt(req.requiredDate)}` : req.timelineLabel);
  add("solutions", "Preferred repayment term", req.termUnknown === true ? "Not yet sure" : req.termYears != null ? `${txt(req.termYears)} years` : "");

  // Project / vessel
  add("solutions", txt(req.stageLabel) || "Stage", req.stage);
  add("solutions", "Project / asset location", req.projectLocation);
  add("solutions", "Financing structure", req.structure);
  add("solutions", "Quick Check preliminary structures", req.structurePreliminary);
  const vessel = asM(req.vessel);
  if (Object.keys(vessel).length) {
    add("solutions", "Vessel type", vessel.type);
    add("solutions", "Vessel purchase or refit", vessel.activity);
    add("solutions", "Vessel intended use", vessel.intendedUse);
    add("solutions", "Proposed vessel owner", vessel.proposedOwner);
  }
  add("solutions", "Brief project or business update", req.projectUpdate);

  // Financial profile: reporting currency is its own scope
  add("financial", "Revenue status", req.revenueStatus);
  add("financial", "Financial reporting currency", req.reportingCurrency);
  const turnover = asM(req.turnover);
  if (Object.keys(turnover).length) {
    add("financial", `Annual revenue / turnover (financial year ${txt(turnover.year)})`, money(turnover.amount, turnover.currency));
  }
  const profit = asM(req.profit);
  if (Object.keys(profit).length) {
    add("financial", `Profit or loss (financial year ${txt(profit.year)})`, money(profit.amount, profit.currency));
  }
  add("financial", "Audited statements could be provided", req.auditedAvailability);
  add("financial", "Available audited financial years", req.auditedYears);
  add("financial", "Latest available audited year", req.latestAuditedYear);

  // Existing financing and security
  add("financial", "Existing financing", req.existingFinancing === true ? "Yes" : "No");
  for (const f of asList(req.facilities)) {
    add(
      "financial",
      `Existing facility ${Number(f.index) + 1}`,
      `${txt(f.lender)} · ${txt(f.type)} · outstanding ${money(f.outstanding, f.currency)} · ${f.finalRepaymentDateUnknown === true ? "final repayment date not yet known" : `final repayment ${txt(f.finalRepaymentDate)}`}`
    );
  }
  for (const t of asList(req.refinanceTargets)) add("financial", "Facility to be refinanced", `Facility ${Number(t.index) + 1} (${txt(t.lender)})`);
  add("financial", "Guarantees or assets available", req.securityAvailable === true ? "Yes" : req.securityAvailable === false ? "No" : "");
  const sec = asM(req.security);
  if (Object.keys(sec).length) {
    add("financial", "Security description", sec.description);
    add("financial", "Security owner / provider", sec.owner);
    add(
      "financial",
      "Security estimated value (valuation currency)",
      sec.valueUnknown === true ? "Not yet known" : money(sec.value, sec.valuationCurrency),
      "Declared (not a verified valuation or proof of title)"
    );
    add("financial", "Assets already pledged or committed", sec.pledged);
  }
  for (const b of asList(req.existingBanking)) add("other", "Current banking relationship", [txt(b.name), txt(b.country)].filter(Boolean).join(" · "));
  add("other", "Preferred relationship-manager language", req.relationshipLanguage === "Other" ? req.relationshipLanguageOther : req.relationshipLanguage);

  add("solutions", "Institution exclusions", typed.exclusions);
  const qc = asM(typed.quickCheck);
  add("other", "Quick Check mode", qc.mode);
  add("other", "Quick Check run", qc.runAt);
  add("other", "Future-provider email notifications", qc.notifyFutureProviders === true ? "Requested" : "");
  return out;
}
