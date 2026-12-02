/**
 * MC11.8 / MC11.10 — merchant acquiring fields for the complete Admin DOCX profile (G05).
 * Built from the saved ACTIVE typed record only: retired pricing/onboarding fields, hidden branches and zero-share
 * rows never appear. Zero stays distinct from unknown. Export itself approves nothing.
 */

import type { DocxField } from "./docx-profile";

type M = Record<string, unknown>;

const asM = (v: unknown): M => (v && typeof v === "object" && !Array.isArray(v) ? (v as M) : {});
const asList = (v: unknown): M[] => (Array.isArray(v) ? (v as M[]) : []);
const txt = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

export function merchantProfileFields(typed: M): DocxField[] {
  const out: DocxField[] = [];
  const add = (section: DocxField["section"], label: string, value: unknown, source = "Declared") => {
    const t = Array.isArray(value) ? value.map(txt).filter(Boolean).join("; ") : txt(value);
    if (t) out.push({ section, label, value: t, source });
  };
  const applicant = asM(typed.applicant);
  const business = asM(typed.business);
  const ctx = asM(typed.context);
  const contact = asM(ctx.contact);
  const req = asM(asM(typed.requirements).merchant);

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
  if (business.licenceClarification === true) add("regulatory", "Licence", "To be clarified", "Declared");

  add("ownership", "Main contact", `${txt(contact.name)} <${txt(contact.email)}>`);
  add("ownership", "Capacity", contact.capacity);
  add("ownership", "Authority state", contact.authority === true ? "Accepted / declared" : "Not accepted");
  const signatory = asM(contact.signatory);
  add("ownership", "Director / signatory", txt(signatory.name) ? `${txt(signatory.name)} <${txt(signatory.email)}>` : "");
  for (const s of asList(applicant.shareholders)) {
    add("ownership", "Shareholder entity", `${txt(s.legalName)} · ${txt(s.jurisdiction)} · ${txt(s.shareholdingPct)}%`);
  }
  for (const p of asList(applicant.persons)) {
    const label = asList(p.roles).length || Array.isArray(p.roles) ? (p.roles as string[]).join(", ") : "Person";
    add(
      "ownership",
      label.replace(/_/g, " "),
      `${txt(p.name)} · born ${txt(p.dateOfBirth)} · ${p.ownershipPct != null ? `${txt(p.ownershipPct)}% ` : ""}${txt(p.holding)} · nationalities ${(p.nationalities as string[] | undefined)?.join(", ") ?? ""} · residence ${txt(p.residence)}`
    );
  }
  const group = asM(applicant.group);
  add("ownership", "Part of a group", group.member === true ? `Yes${group.name ? ` (${txt(group.name)})` : ""}` : "No");
  add("ownership", "Unconfirmed ownership structure", req.ownershipClarification);

  const agent = asM(req.euPaymentAgent);
  if (Object.keys(agent).length) {
    add("solutions", "EU payment agent subsidiary", agent.answer);
    add("solutions", "EU subsidiary", [txt(agent.subsidiaryName), txt(agent.subsidiaryCountry)].filter(Boolean).join(", "));
    add("solutions", "Subsidiary options included", agent.includeInAssessment === true ? "Yes" : "No");
  }
  const channels = asM(req.channels);
  add("solutions", "Payment channels", [channels.online ? "Online payments" : "", channels.pos ? "In-person POS" : ""]);
  const online = asM(req.online);
  add("solutions", "Checkout", online.usesCompanyWebsite === true ? "Company website" : online.checkoutUrl ?? online.checkoutStatus);
  add("solutions", "CRM / back-office / cashier system", online.crmSystem);
  add("solutions", "Existing gateway", req.gateway ? `${txt(req.gateway)} (${txt(req.gatewayKeep) || "no preference"})` : "");
  const pos = asM(req.pos);
  add("solutions", "POS store countries", pos.countriesNotDecided === true ? "Not yet decided" : pos.storeCountries);
  add("solutions", "POS locations / terminals", pos.locations != null || pos.terminals != null ? `${txt(pos.locations)} / ${txt(pos.terminals)}` : "");
  add("solutions", "Sales model", req.salesModel);
  add("solutions", "Time from payment to delivery / account credit", req.fulfilment);

  for (const m of asList(req.markets)) add("financial", `Customer market: ${txt(m.name)}`, `${txt(m.sharePercent)}%`);
  for (const m of asList(req.paymentMethods)) {
    const local = asList(m.local).map((l) => `${txt(l.name)} (${(l.currencies as string[] | undefined)?.join(", ") ?? ""})`).join("; ");
    add(
      "financial",
      `Payment method: ${txt(m.id)}`,
      `${txt(m.sharePercent)}%${(m.currencies as string[] | undefined)?.length ? ` · ${(m.currencies as string[]).join(", ")}` : ""}${local ? ` · ${local}` : ""}`
    );
  }
  const cards = asM(req.cards);
  if (Object.keys(cards).length) {
    add("financial", "Card volume (monthly, EUR equivalent)", cards.unknown === true ? "Not yet known" : cards.monthlyVolumeEur);
    add("financial", "Card transactions (monthly)", cards.unknown === true ? "Not yet known" : cards.monthlyCount);
    add("financial", "Estimated average card ticket (EUR)", cards.averageEstimateEur != null ? Number(cards.averageEstimateEur).toFixed(2) : "");
  }
  add("financial", "Card processing status", req.historyStatus);
  add("financial", "Completed processing months", req.historyMonths);
  add("financial", "Last processing month", req.historyLastMonth);
  for (const c of asList(req.chargebacks)) {
    add(
      "financial",
      `Chargebacks ${txt(c.month)}`,
      c.unavailable === true ? "Unavailable (not zero)" : `${txt(c.count)} chargebacks · ${txt(c.ratioPercent)}%`
    );
  }
  add("financial", "Fraud ratio (%)", req.fraudRatioPercent);
  add("financial", "Current processing provider", req.currentProvider);
  add("financial", "PCI DSS status", req.pci);

  const settlement = asM(req.settlement);
  add("solutions", "Bank account in the applicant's own legal name", settlement.ownBankAccount === true ? "Yes" : settlement.ownBankAccount === false ? "No" : "");
  add("solutions", "Settlement type", req.settlementType);
  add("solutions", "Settlement mode", settlement.mode);
  const split = asM(settlement.split);
  add("solutions", "Settlement split", Object.keys(split).length ? `${txt(split.fiat)}% fiat / ${txt(split.crypto)}% crypto` : "");
  const fiat = asM(settlement.fiat);
  for (const r of asList(fiat.receiving)) {
    add("solutions", `${txt(r.currency)} account can receive`, r.notSure === true ? "Not sure" : (r.rails as string[] | undefined)?.join("; "));
  }
  const crypto = asM(settlement.crypto);
  add(
    "solutions",
    "Crypto settlement",
    asList(crypto.pairs).map((p) => `${txt(p.asset)} on ${txt(p.network)}`)
  );
  add("solutions", "Own wallet / custodial account ready", crypto.walletReady);

  add("solutions", "Institution exclusions", typed.exclusions);
  const qc = asM(typed.quickCheck);
  add("other", "Quick Check mode", qc.mode);
  add("other", "Quick Check run", qc.runAt);
  add("other", "Quick Check overall monthly volume band (overall estimate only)", qc.overallMonthlyVolumeBand);
  add("other", "Future-provider email notifications", qc.notifyFutureProviders === true ? "Requested" : "");
  return out;
}
