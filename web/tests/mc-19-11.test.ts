import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { priceBasket, type AllowanceState } from "@/lib/commercial/introduction-fees";
import { isKnownIsoCurrencyCode } from "@/lib/catalogues/currencies";
import { authorityFingerprint } from "@/lib/questionnaire/merchant-helpers";
import {
  corporateAuthorityEmail,
  corporateAuthorityWording,
  serviceFromWordingVersion,
  MERCHANT_AUTHORITY_WORDING_VERSION,
} from "@/lib/authority/wording";
import { buildTypedData } from "@/lib/questionnaire/buildTypedData";
import { getQuestionnaireFlow } from "@/lib/questionnaire/flows";
import {
  MERCHANT_CARD_COUNT_KEY,
  MERCHANT_CARD_VOLUME_EUR_KEY,
  MERCHANT_BANKING_SEPARATE,
  MERCHANT_FULFILMENT_LABEL_ACCOUNT_CREDIT,
  MERCHANT_HISTORY_KEYS as H,
  MERCHANT_QC_KEYS,
  MERCHANT_QC_PICKER,
  chargebackCountKey,
  chargebackRatioKey,
  chargebackUnavailableKey,
  parseMethodRows,
  receiveRailKey,
} from "@/lib/questionnaire/merchant-config";
import {
  allocationsFromValues,
  applicableHistoryMonths,
  authorityViewMatches,
  checkoutSameAsWebsite,
  euAgentState,
  isMeaningfulActivity,
  licenceState,
  marketAllocations,
  merchantIndustryIds,
  merchantNeedsAuthorityRoute,
  normaliseCapacity,
  settlementSplit,
} from "@/lib/questionnaire/merchant-helpers";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";
import {
  MERCHANT_VALIDATED_STEPS,
  resolveMerchantServiceScope,
  validateBusinessStep,
  validateContactStep,
  validateEntityStep,
  validateHistoryStep,
  validateMerchantAll,
  validateMerchantFields,
  validateOwnershipStep,
  validatePaymentChannelsStep,
  validateQuickCheck,
  validateSettlementStep,
} from "@/lib/questionnaire/validate-merchant";
import { merchantReviewParties } from "@/lib/questionnaire/merchant-typed";
import { merchantProfileFields } from "@/lib/documents/merchant-profile";
import { buildMerchantQuickCheckTypedData, quickCheckVolumeEur, runMerchantQuickCheck } from "@/lib/quick-check/merchant";
import { applyExclusionLock, exclusionEntriesFromTyped, lockExclusions, providerExcluded } from "@/lib/services/exclusions";
import { MerchantRuleError, assertMerchantServerRules } from "@/lib/services/merchant-rules";
import {
  applicantMerchantFromTyped,
  matchAllMerchantOfferings,
  matchMerchantOffering,
  type ApplicantMerchant,
  type MerchantOffering,
} from "@/lib/matching/merchant-offering";
import { summariseOffering } from "@/lib/services/acquiring-summary";

/* ─── fixtures ──────────────────────────────────────────────────────────── */

const json = (v: unknown) => JSON.stringify(v);
/** Source text without comments, so wording checks look only at real code and UI strings. */
const code = (rel: string) => readFileSync(path.join(__dirname, rel), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

function base(): { values: QuestionnaireValues; pickers: CountryPickers } {
  return {
    values: {
      applicant: "company",
      "account-type": "merchant",
      consent: true,
      "merchant-privacy-ack": true,
      "contact-name": "Ann Rep",
      "contact-email": "ann@acme.example",
      "representative-role": "Director",
      "representative-authority": true,
      "company-name": "Acme Pay Ltd",
      incorporation: "Canada",
      "incorporation-date": "2015-03-01",
      registration: "BC123",
      "entity-type": "Private limited company (Ltd / LLC or equivalent)",
      "website-status": "available",
      website: "https://acme.example",
      activity: "We sell subscription software to small businesses across Europe and bill them monthly by card.",
      offices: "incorporation_country",
      employees: "12",
      "merchant-channel:online": true,
      "checkout-status": "live",
      "checkout-same-as-website": true,
      "sales-role": "own",
      fulfilment: "immediately",
      "merchant-markets": json([
        { id: "m1", kind: "region", name: "European Union", sharePercent: "60" },
        { id: "m2", kind: "region", name: "United Kingdom", sharePercent: "40" },
      ]),
      "merchant-methods": json([
        { id: "cards", sharePercent: "50", currencies: ["EUR", "USD"] },
        { id: "wire", sharePercent: "40", currencies: ["EUR"] },
        { id: "crypto", sharePercent: "10", currencies: [] },
      ]),
      [MERCHANT_CARD_VOLUME_EUR_KEY]: "100000",
      [MERCHANT_CARD_COUNT_KEY]: "2000",
      "merchant-history-status": "never",
      "merchant-own-bank-account": "Yes",
      "merchant-settlement-type": "bank",
      "merchant-settle-curr:EUR": true,
      [receiveRailKey("eur_sepa")]: true,
      group: "No",
      corporate: "No",
      "merchant-ubos": json([
        { id: "u1", fullName: "Jane Owner", dob: "1980-05-05", ownership: "100", holding: "Directly", nationalities: ["Canada"], residence: "Canada" },
      ]),
    },
    pickers: {
      [MERCHANT_QC_PICKER.industries]: ["software_it_telecom"],
      "merchant-ubo-nat-u1": ["Canada"],
    },
  };
}

function withV(over: Record<string, unknown>, pickers: CountryPickers = {}) {
  const b = base();
  return { values: { ...b.values, ...over } as QuestionnaireValues, pickers: { ...b.pickers, ...pickers } };
}

const fields = (r: ReturnType<typeof validateMerchantFields>) => Object.keys(r?.fields ?? {});

/* ─── MC01 ──────────────────────────────────────────────────────────────── */

describe("MC01 journey and Quick Check", () => {
  it("uses the final order and has no pricing, onboarding or bank requirement pages", () => {
    const flow = getQuestionnaireFlow(base().values);
    expect(flow).toEqual([0, 1, 61, 62, 63, 2, 7, 8, 9, 11, 4, 40]);
    for (const retired of [3, 5, 10]) expect(flow).not.toContain(retired);
    expect(flow.indexOf(62)).toBeLessThan(flow.indexOf(63)); // contact before entity
    expect(flow.indexOf(40) - flow.indexOf(4)).toBe(1); // review (with exclusions) is last
  });

  it("a legacy 'both' draft resumes on the merchant flow and never offers banking", () => {
    const flow = getQuestionnaireFlow({ ...base().values, "account-type": "both" });
    expect(flow).not.toContain(3);
    expect(resolveMerchantServiceScope({ "account-type": "merchant", "find-bank": "Yes" })).toBe("merchant");
  });

  it("the applicant route selector does not offer a combined bank + merchant choice", () => {
    const src = readFileSync(path.join(__dirname, "../src/components/questionnaire/ApplicantRouteSelector.tsx"), "utf8");
    expect(src).not.toMatch(/value:\s*"both"/);
    expect(src).not.toMatch(/Both bank and merchant/i);
  });

  it("Quick Check needs identity, industries, channel, methods, markets and a volume estimate", () => {
    const empty = validateQuickCheck({ applicant: "company", "account-type": "merchant" }, {});
    expect(fields(empty)).toEqual(
      expect.arrayContaining(["company-name", "incorporation", MERCHANT_QC_PICKER.industries, "merchant-channel:online", "merchant-methods", "merchant-markets", MERCHANT_QC_KEYS.volume])
    );
    const { values, pickers } = withV({
      "merchant-markets": json([{ id: "a", kind: "country", name: "France", sharePercent: "" }]),
      "merchant-methods": json([{ id: "cards", sharePercent: "", currencies: [] }]),
      [MERCHANT_QC_KEYS.volume]: "50k_250k",
    });
    expect(validateQuickCheck(values, pickers)).toBeNull();
  });

  it("local payments need real ISO local currencies in Quick Check", () => {
    const rows = [{ id: "local_a2a", sharePercent: "", currencies: [] as string[] }];
    const b = withV({ "merchant-methods": json(rows), [MERCHANT_QC_KEYS.volume]: "lt_50k" });
    expect(fields(validateQuickCheck(b.values, b.pickers))).toContain(MERCHANT_QC_PICKER.localCurrencies);
    const ok = withV({
      "merchant-methods": json([{ ...rows[0], currencies: ["THB", "BRL"] }]),
      [MERCHANT_QC_KEYS.volume]: "lt_50k",
    });
    expect(validateQuickCheck(ok.values, ok.pickers)).toBeNull();
    const bad = withV({
      "merchant-methods": json([{ ...rows[0], currencies: ["ZZZ"] }]),
      [MERCHANT_QC_KEYS.volume]: "lt_50k",
    });
    expect(fields(validateQuickCheck(bad.values, bad.pickers))).toContain(MERCHANT_QC_PICKER.localCurrencies);
  });

  it("manual and guided mode produce the same answers, scope and full-questionnaire requirements", () => {
    const a = withV({ [MERCHANT_QC_KEYS.mode]: "manual", [MERCHANT_QC_KEYS.volume]: "250k_1m" });
    const b = withV({ [MERCHANT_QC_KEYS.mode]: "guided", [MERCHANT_QC_KEYS.volume]: "250k_1m" });
    const strip = (v: QuestionnaireValues) => ({ ...v, [MERCHANT_QC_KEYS.mode]: undefined });
    expect(strip(a.values)).toEqual(strip(b.values));
    expect(getQuestionnaireFlow(a.values)).toEqual(getQuestionnaireFlow(b.values));
    expect(validateMerchantAll(a.values, a.pickers)?.step).toEqual(validateMerchantAll(b.values, b.pickers)?.step);
  });

  it("Entity details ask for the incorporation date manually and keep the two supported legal forms", () => {
    expect(validateEntityStep(base().values)).toBeNull();
    expect(fields(validateEntityStep({ ...base().values, "incorporation-date": "" }))).toContain("incorporation-date");
    expect(fields(validateEntityStep({ ...base().values, "incorporation-date": "2999-01-01" }))).toContain("incorporation-date");
    expect(fields(validateEntityStep({ ...base().values, "entity-type": "Partnership" }))).toContain("entity-type");
    expect(validateEntityStep({ ...base().values, "entity-type": "Association" })).toBeNull();
    expect(fields(validateEntityStep({ ...base().values, registration: "", "registration-notissued": true }))).toContain(
      "registration-exception-reason"
    );
  });

  it("Quick Check answers carry forward and the overall estimate never prefills card volume/count", () => {
    const { values, pickers } = withV({
      [MERCHANT_QC_KEYS.volume]: "1m_5m",
      [MERCHANT_CARD_VOLUME_EUR_KEY]: "",
      [MERCHANT_CARD_COUNT_KEY]: "",
    });
    const typed = buildTypedData(values, pickers) as { requirements: { merchant: { cards: { monthlyVolumeEur: number | null } } }; quickCheck: { overallMonthlyVolumeBand: string } };
    expect(typed.quickCheck.overallMonthlyVolumeBand).toBe("1m_5m");
    expect(typed.requirements.merchant.cards.monthlyVolumeEur).toBeNull();
    expect(quickCheckVolumeEur("1m_5m")).toBe(5_000_000);
    expect(quickCheckVolumeEur("unknown")).toBeNull();
  });

  it("selected industries are all retained and merchant Quick Check typed data never carries shares", () => {
    const typed = buildMerchantQuickCheckTypedData({
      jurisdiction: "Canada",
      industries: ["forex_cfd", "software_it_telecom"],
      channels: { online: true },
      methods: ["cards", "local_a2a", "wire"],
      localCurrencies: ["THB"],
      markets: [{ kind: "country", name: "France" }],
      volumeBand: "50k_250k",
    }) as { business: { industries: string[] }; requirements: { merchant: { overallMonthlyVolumeEur: number } } };
    expect(typed.business.industries).toEqual(["forex_cfd", "software_it_telecom"]);
    expect(typed.requirements.merchant.overallMonthlyVolumeEur).toBe(250_000);
  });

  it("Quick Check aggregates are anonymous and suppress small groups", () => {
    const providers = [1, 2].map((i) => ({
      id: `p${i}`,
      code: `P${i}`,
      legalName: `Provider ${i} Ltd`,
      country: "Cyprus",
      approved: true,
      agreementSigned: true,
      active: true,
    }));
    const agg = runMerchantQuickCheck(
      { jurisdiction: "Canada", industries: ["software_it_telecom"], channels: { online: true }, methods: ["cards"], markets: [{ kind: "country", name: "France" }], volumeBand: "lt_50k" },
      providers
    );
    const text = JSON.stringify(agg);
    expect(text).not.toMatch(/Provider \d/);
    expect(text).not.toMatch(/P1|P2/);
    for (const n of Object.values(agg.byInstitutionType)) expect(n === "suppressed" || n === 0 || (n as number) >= 3).toBe(true);
    expect(agg.locations).toEqual([]); // fewer than three providers: no location list
  });
});

/* ─── MC02 ──────────────────────────────────────────────────────────────── */

describe("MC02 contact and authority", () => {
  it("a director continues after the declaration and privacy acknowledgement", () => {
    const { values } = base();
    expect(validateContactStep(values)).toBeNull();
    expect(fields(validateContactStep({ ...values, "representative-authority": false }))).toContain("representative-authority");
    expect(fields(validateContactStep({ ...values, "merchant-privacy-ack": false }))).toContain("merchant-privacy-ack");
  });

  it("an employee is blocked until authority is accepted, and an accepted state unlocks the same record", () => {
    const emp = {
      ...base().values,
      "representative-role": "Employee",
      "merchant-signatory-name": "Dan Director",
      "merchant-signatory-email": "dan@acme.example",
    } as QuestionnaireValues;
    expect(fields(validateContactStep(emp))).toContain("merchant-authority");
    expect(validateContactStep({ ...emp, "merchant-authority-status": "accepted" })).toBeNull();
    expect(fields(validateContactStep({ ...emp, "merchant-authority-status": "pending" }))).toContain("merchant-authority");
    expect(fields(validateContactStep({ ...emp, "merchant-authority-status": "stale" }))).toContain("merchant-authority");
    expect(merchantNeedsAuthorityRoute(emp)).toBe(true);
  });

  it("normalises saved capacity so the visible choice and validated value agree", () => {
    expect(normaliseCapacity("director").capacity).toBe("Director");
    expect(normaliseCapacity("  EMPLOYEE ").capacity).toBe("Employee");
    expect(normaliseCapacity("Finance controller")).toEqual({ capacity: "Other", other: "Finance controller" });
    expect(normaliseCapacity("Other", "Bookkeeper")).toEqual({ capacity: "Other", other: "Bookkeeper" });
    const lowercase = { ...base().values, "representative-role": "director" } as QuestionnaireValues;
    expect(validateContactStep(lowercase)).toBeNull();
  });

  it("changing the entity, representative or signatory invalidates the affected authority", () => {
    const v = { ...base().values, "representative-role": "Employee", "merchant-signatory-name": "Dan", "merchant-signatory-email": "d@x.io" } as QuestionnaireValues;
    const fp = authorityFingerprint(v);
    expect(authorityFingerprint({ ...v })).toBe(fp);
    expect(authorityFingerprint({ ...v, "company-name": "Other Ltd" })).not.toBe(fp);
    expect(authorityFingerprint({ ...v, "contact-name": "Someone Else" })).not.toBe(fp);
    expect(authorityFingerprint({ ...v, "merchant-signatory-email": "other@x.io" })).not.toBe(fp);

    const view = {
      status: "accepted",
      method: "link",
      service: "merchant",
      subjectName: "Acme Pay Ltd",
      subjectIdentifier: "BC123",
      subjectJurisdiction: "Canada",
      representativeName: "Ann Rep",
      authorityCapacity: "Employee",
      signatoryName: "Dan",
      signatoryEmail: "d@x.io",
    };
    expect(authorityViewMatches(view, v)).toBe(true);
    expect(authorityViewMatches(view, { ...v, "company-name": "Changed Ltd" })).toBe(false);
    expect(authorityViewMatches(view, { ...v, "merchant-signatory-name": "Eve" })).toBe(false);
    // An accepted upload is not signed by the signatory, so only entity and representative bind it.
    expect(authorityViewMatches({ ...view, method: "upload" }, { ...v, "merchant-signatory-name": "Eve" })).toBe(true);
  });

  it("uses the specified email subject/body and limited-authorisation wording for Merchant Acquiring", () => {
    const mail = corporateAuthorityEmail({
      service: "merchant",
      signatoryName: "Dan",
      representativeName: "Ann Rep",
      capacity: "Employee",
      applicantName: "Acme Pay Ltd",
      link: "https://x/y",
    });
    expect(mail.subject).toBe("Authorisation request for Acme Pay Ltd");
    expect(mail.text).toBe(
      "Hello Dan, Ann Rep, acting as Employee, has asked to complete a Merchant Acquiring assessment for Acme Pay Ltd through SOPHIMA AI. Please review and sign the limited authorisation using this secure link: https://x/y. If you did not expect this request, you can ignore it or contact SOPHIMA."
    );
    const wording = corporateAuthorityWording({
      service: "merchant",
      applicantName: "Acme Pay Ltd",
      identifier: "BC123",
      jurisdiction: "Canada",
      representativeName: "Ann Rep",
      capacity: "Employee",
      reference: "ABCD1234",
    });
    expect(wording).toContain("request selected Merchant Acquiring introductions on the applicant's behalf");
    expect(wording).toContain("It does not authorise opening or operating accounts, transferring funds or accepting a financial institution's terms.");
    expect(serviceFromWordingVersion(MERCHANT_AUTHORITY_WORDING_VERSION)).toBe("merchant");
    expect(serviceFromWordingVersion("CB-AUTH-2026-11-19-DRAFT")).toBe("bank");
  });
});

/* ─── MC03 ──────────────────────────────────────────────────────────────── */

describe("MC03 one editable business activity description", () => {
  it("a single letter, filler or empty description never passes", () => {
    expect(isMeaningfulActivity("a")).toBe(false);
    expect(isMeaningfulActivity("test")).toBe(false);
    expect(isMeaningfulActivity("")).toBe(false);
    expect(isMeaningfulActivity("We sell shoes online to customers in Europe.")).toBe(true);
  });

  it("no usable website plus an empty or one-letter description blocks continuation", () => {
    for (const activity of ["", "x"]) {
      const { values, pickers } = withV({
        "website-status": "not_applicable",
        website: "",
        "website-reason": "We trade only through marketplaces",
        activity,
      });
      expect(fields(validateBusinessStep(values, pickers))).toContain("activity");
    }
  });

  it("requires a usable URL when a website is available and a reason otherwise", () => {
    expect(fields(validateBusinessStep(...(Object.values(withV({ website: "not a url" })) as [QuestionnaireValues, CountryPickers])))).toContain("website");
    const noReason = withV({ "website-status": "under_development", website: "" });
    expect(fields(validateBusinessStep(noReason.values, noReason.pickers))).toContain("website-reason");
  });

  it("uses the shared industry catalogue without Other and keeps every selected industry", () => {
    const { values, pickers } = withV({}, { [MERCHANT_QC_PICKER.industries]: ["forex_cfd", "software_it_telecom"] });
    expect(merchantIndustryIds(values, pickers)).toEqual(["forex_cfd", "software_it_telecom"]);
    expect(merchantIndustryIds({ industry: "Other" }, {})).toEqual([]);
    const none = withV({}, { [MERCHANT_QC_PICKER.industries]: [] });
    expect(fields(validateBusinessStep(none.values, none.pickers))).toContain(MERCHANT_QC_PICKER.industries);
  });

  it("licensing follows the current industries: required, conditional, none; no stale hidden errors", () => {
    const forex = withV({}, { [MERCHANT_QC_PICKER.industries]: ["forex_cfd"] });
    const r = fields(validateBusinessStep(forex.values, forex.pickers));
    expect(r).toEqual(expect.arrayContaining(["licence-name", "licence-number", "licence-authority", "licence-jurisdiction"]));
    // Changing the industry to software removes every licence requirement.
    const sw = withV({ "licence-name": "", "licence-number": "" }, { [MERCHANT_QC_PICKER.industries]: ["software_it_telecom"] });
    expect(validateBusinessStep(sw.values, sw.pickers)).toBeNull();
    // Conditional: ask first; Not yet confirmed is a clarification, not a block.
    const fin = withV({ licence: "" }, { [MERCHANT_QC_PICKER.industries]: ["financial_services_fintech"] });
    expect(fields(validateBusinessStep(fin.values, fin.pickers))).toContain("licence");
    const unresolved = withV({ licence: "Not yet confirmed" }, { [MERCHANT_QC_PICKER.industries]: ["financial_services_fintech"] });
    expect(validateBusinessStep(unresolved.values, unresolved.pickers)).toBeNull();
    expect(licenceState(unresolved.values, ["financial_services_fintech"]).clarification).toBe(true);
    // Required licence not yet available goes to clarification.
    const pending = withV({ "licence-unresolved": true }, { [MERCHANT_QC_PICKER.industries]: ["gambling_betting"] });
    expect(validateBusinessStep(pending.values, pending.pickers)).toBeNull();
  });

  it("captures licence name, reference, regulator, jurisdiction and a different holder", () => {
    const full = withV(
      {
        "licence-name": "Investment firm licence",
        "licence-number": "L-1",
        "licence-authority": "CySEC",
        "licence-jurisdiction": "Cyprus",
        "licence-holder-different": true,
        "licence-holder": "",
      },
      { [MERCHANT_QC_PICKER.industries]: ["forex_cfd"] }
    );
    expect(fields(validateBusinessStep(full.values, full.pickers))).toEqual(["licence-holder"]);
  });
});

/* ─── MC04 ──────────────────────────────────────────────────────────────── */

describe("MC04 payment channels and integration", () => {
  it("shows only relevant fields: Online, POS and both", () => {
    const online = withV({});
    expect(validatePaymentChannelsStep(online.values, online.pickers)).toBeNull();
    const pos = withV({ "merchant-channel:online": false, "merchant-channel:pos": true });
    expect(fields(validatePaymentChannelsStep(pos.values, pos.pickers))).toEqual(["store-countries"]);
    const both = withV({ "merchant-channel:pos": true }, { "store-countries": ["Germany"] });
    expect(validatePaymentChannelsStep(both.values, both.pickers)).toBeNull();
    // POS-only: stale checkout answers never block.
    const stale = withV({ "merchant-channel:online": false, "merchant-channel:pos": true, "checkout-status": "", "checkout-same-as-website": true }, { "store-countries": ["Germany"] });
    expect(validatePaymentChannelsStep(stale.values, stale.pickers)).toBeNull();
  });

  it("an unavailable company website cannot be silently used for checkout", () => {
    const { values, pickers } = withV({ "website-status": "not_applicable", website: "", "website-reason": "None", "checkout-same-as-website": true });
    expect(checkoutSameAsWebsite(values)).toBe(false);
    expect(fields(validatePaymentChannelsStep(values, pickers))).toContain("checkout-same-as-website");
    const typed = buildTypedData(values, pickers) as { requirements: { merchant: { online: { checkoutUrl: string | null; usesCompanyWebsite: boolean } } } };
    expect(typed.requirements.merchant.online.usesCompanyWebsite).toBe(false);
    expect(typed.requirements.merchant.online.checkoutUrl).toBeNull();
  });

  it("a hidden old URL is never reused once the checkout status changes", () => {
    const { values, pickers } = withV({ "checkout-same-as-website": false, "checkout-url": "https://old.example", "checkout-status": "pre_launch" });
    const typed = buildTypedData(values, pickers) as { requirements: { merchant: { online: { checkoutUrl: string | null } } } };
    expect(typed.requirements.merchant.online.checkoutUrl).toBeNull();
  });

  it("optional CRM text is stored for Forex/gambling only and is never an essential requirement", () => {
    const forex = withV({ "merchant-crm-system": "Salesforce" }, { [MERCHANT_QC_PICKER.industries]: ["forex_cfd"] });
    const typed = buildTypedData(forex.values, forex.pickers) as { requirements: { merchant: { online: { crmSystem: string }; capabilities: unknown[] } } };
    expect(typed.requirements.merchant.online.crmSystem).toBe("Salesforce");
    const software = withV({ "merchant-crm-system": "Salesforce" });
    const t2 = buildTypedData(software.values, software.pickers) as { requirements: { merchant: { online: { crmSystem: string | null } } } };
    expect(t2.requirements.merchant.online.crmSystem).toBeNull();
  });

  it("removes the separate 'How do customers pay?' question including one-off, subscription and MOTO", () => {
    const src = code("../src/components/questionnaire/merchant/ChannelsStep.tsx");
    expect(src).not.toMatch(/How do customers pay\?/);
    expect(src).not.toMatch(/MOTO/i);
    expect(src).toContain("MERCHANT_FULFILMENT_LABEL_ACCOUNT_CREDIT");
    expect(MERCHANT_FULFILMENT_LABEL_ACCOUNT_CREDIT).toBe("Time from payment to account credit");
    const typed = JSON.stringify(buildTypedData(base().values, base().pickers));
    expect(typed).not.toMatch(/pay-pattern|one_off|recurring|moto/i);
  });
});

/* ─── MC05 ──────────────────────────────────────────────────────────────── */

describe("MC05 independent markets and payment methods", () => {
  const marketsStep = (v: QuestionnaireValues, p: CountryPickers = {}) => validateMerchantFields(8, v, p);

  it("EU 60% + UK 40% and Cards 50% + Wire 40% + Crypto 10% pass", () => {
    const { values, pickers } = withV({});
    expect(marketsStep(values, pickers)).toBeNull();
  });

  it("market totals of 99% or 101% fail", () => {
    for (const eu of ["59", "61"]) {
      const { values } = withV({
        "merchant-markets": json([
          { id: "m1", kind: "region", name: "European Union", sharePercent: eu },
          { id: "m2", kind: "region", name: "United Kingdom", sharePercent: "40" },
        ]),
      });
      expect(fields(marketsStep(values))).toContain("merchant-markets:total");
    }
  });

  it("method totals of 99% or 101% fail independently of the markets", () => {
    for (const cards of ["49", "51"]) {
      const { values } = withV({
        "merchant-methods": json([
          { id: "cards", sharePercent: cards, currencies: ["EUR"] },
          { id: "wire", sharePercent: "40", currencies: ["EUR"] },
          { id: "crypto", sharePercent: "10", currencies: [] },
        ]),
      });
      const f = fields(marketsStep(values));
      expect(f).toContain("merchant-methods:total");
      expect(f).not.toContain("merchant-markets:total");
    }
  });

  it("rejects invalid currency codes such as ZZZ and accepts real local currencies", () => {
    expect(isKnownIsoCurrencyCode("ZZZ")).toBe(false);
    expect(isKnownIsoCurrencyCode("THB")).toBe(true);
    expect(isKnownIsoCurrencyCode("BTC")).toBe(false);
    const bad = withV({ "merchant-methods": json([{ id: "cards", sharePercent: "100", currencies: ["ZZZ"] }]) });
    expect(fields(marketsStep(bad.values))).toContain("merchant-method:cards:currencies");
    const local = withV({
      "merchant-methods": json([
        { id: "local_a2a", sharePercent: "100", currencies: [], local: [{ id: "l1", name: "PromptPay", currencies: ["THB"] }] },
      ]),
    });
    expect(marketsStep(local.values)).toBeNull();
    const noCurrency = withV({
      "merchant-methods": json([{ id: "local_a2a", sharePercent: "100", currencies: [], local: [{ id: "l1", name: "PromptPay", currencies: [] }] }]),
    });
    expect(fields(marketsStep(noCurrency.values))).toContain("merchant-method:local_a2a:local:0:currencies");
  });

  it("cards EUR/USD has exactly one EUR-equivalent volume and one count; crypto has percentage only", () => {
    const { values } = withV({ [MERCHANT_CARD_VOLUME_EUR_KEY]: "", [MERCHANT_CARD_COUNT_KEY]: "10.5" });
    expect(fields(marketsStep(values))).toEqual(expect.arrayContaining([MERCHANT_CARD_VOLUME_EUR_KEY, MERCHANT_CARD_COUNT_KEY]));
    const rows = parseMethodRows(base().values);
    expect(rows.find((r) => r.id === "cards")?.currencies).toEqual(["EUR", "USD"]);
    const typed = buildTypedData(base().values, base().pickers) as {
      requirements: { merchant: { cards: { monthlyVolumeEur: number; monthlyCount: number }; paymentMethods: Array<{ id: string; currencies: string[] }> } };
    };
    expect(typed.requirements.merchant.cards.monthlyVolumeEur).toBe(100000);
    expect(typed.requirements.merchant.cards.monthlyCount).toBe(2000);
    expect(typed.requirements.merchant.paymentMethods.find((m) => m.id === "crypto")?.currencies).toEqual([]);
  });

  it("separately listed countries are excluded from their region internally; zero-share rows create no requirements", () => {
    const alloc = marketAllocations([
      { id: "a", kind: "country", name: "Italy", sharePercent: "20" },
      { id: "b", kind: "region", name: "European Union", sharePercent: "50" },
      { id: "c", kind: "region", name: "United Kingdom", sharePercent: "30" },
      { id: "d", kind: "country", name: "France", sharePercent: "0" },
    ]);
    expect(alloc.map((a) => a.name)).toEqual(["Italy", "European Union", "United Kingdom"]); // zero share dropped
    const eu = alloc.find((a) => a.kind === "region" && a.ref === "eu");
    expect(eu?.countries).not.toContain("IT");
    expect(eu?.countries).toContain("FR");
    // A region wholly covered by separately listed countries is rejected (no remaining checkbox needed).
    const covered = withV({
      "merchant-markets": json([
        { id: "a", kind: "country", name: "United Kingdom", sharePercent: "50" },
        { id: "b", kind: "region", name: "United Kingdom", sharePercent: "50" },
      ]),
    });
    expect(fields(marketsStep(covered.values))).toContain("merchant-markets:b:name");
    expect(allocationsFromValues(base().values).map((a) => a.ref)).toEqual(["eu", "uk"]);
  });

  it("each market and method row is a single compact row (no per-market methods)", () => {
    const typed = JSON.stringify(
      (buildTypedData(base().values, base().pickers) as { requirements: { merchant: { markets: unknown } } }).requirements.merchant.markets
    );
    expect(typed).not.toMatch(/methods|monthlyValue|monthlyCount/);
  });
});

/* ─── MC06 ──────────────────────────────────────────────────────────────── */

describe("MC06 short processing history", () => {
  const NOW = new Date("2026-12-01T12:00:00Z");

  it("12 completed months show six rows, two show two, a new merchant shows none", () => {
    expect(applicableHistoryMonths({ "merchant-history-status": "currently", "merchant-history-months": "12" }, NOW)).toHaveLength(6);
    expect(applicableHistoryMonths({ "merchant-history-status": "currently", "merchant-history-months": "2" }, NOW)).toEqual(["2026-11", "2026-10"]);
    expect(applicableHistoryMonths({ "merchant-history-status": "never" }, NOW)).toEqual([]);
  });

  it("a former processor builds history backwards from the last processing month", () => {
    const months = applicableHistoryMonths(
      { "merchant-history-status": "previously", "merchant-history-months": "8", [H.lastMonth]: "2025-09" },
      NOW
    );
    expect(months).toEqual(["2025-09", "2025-08", "2025-07", "2025-06", "2025-05", "2025-04"]);
    expect(applicableHistoryMonths({ "merchant-history-status": "previously", "merchant-history-months": "8" }, NOW)).toEqual([]);
  });

  it("unavailable figures with no explanation allow progression; missing unmarked figures do not", () => {
    const months = applicableHistoryMonths({ "merchant-history-status": "currently", "merchant-history-months": "2" });
    const mark = Object.fromEntries(months.map((ym) => [chargebackUnavailableKey(ym), true]));
    const ok = { ...base().values, "merchant-history-status": "currently", "merchant-history-months": "2", ...mark } as QuestionnaireValues;
    expect(validateHistoryStep(ok)).toBeNull();
    const missing = { ...base().values, "merchant-history-status": "currently", "merchant-history-months": "2" } as QuestionnaireValues;
    expect(fields(validateHistoryStep(missing))).toContain(chargebackCountKey(months[0]));
    const all = { ...missing, [H.unavailableAll]: true } as QuestionnaireValues;
    expect(validateHistoryStep(all)).toBeNull();
  });

  it("accepts genuine zeroes and never turns unavailable figures into zero", () => {
    const months = applicableHistoryMonths({ "merchant-history-status": "currently", "merchant-history-months": "2" });
    const zeroes = {
      ...base().values,
      "merchant-history-status": "currently",
      "merchant-history-months": "2",
      [chargebackCountKey(months[0])]: "0",
      [chargebackRatioKey(months[0])]: "0",
      [chargebackUnavailableKey(months[1])]: true,
    } as QuestionnaireValues;
    expect(validateHistoryStep(zeroes)).toBeNull();
    const typed = buildTypedData(zeroes, base().pickers) as { requirements: { merchant: { chargebacks: Array<{ month: string; unavailable: boolean; count: number | null; ratioPercent: number | null }> } } };
    const cb = typed.requirements.merchant.chargebacks;
    expect(cb[0]).toMatchObject({ unavailable: false, count: 0, ratioPercent: 0 });
    expect(cb[1]).toMatchObject({ unavailable: true, count: null, ratioPercent: null });
  });

  it("a former processor needs the last processing month; a new merchant has no requirements", () => {
    const prev = { ...base().values, "merchant-history-status": "previously", "merchant-history-months": "3" } as QuestionnaireValues;
    expect(fields(validateHistoryStep(prev))).toContain(H.lastMonth);
    expect(validateHistoryStep({ ...base().values, "merchant-history-status": "never" })).toBeNull();
  });
});

/* ─── MC07 ──────────────────────────────────────────────────────────────── */

describe("MC07 removed pricing and onboarding pages", () => {
  it("retired pages are not validated and not navigable", () => {
    for (const step of [3, 5, 10]) {
      expect(MERCHANT_VALIDATED_STEPS).not.toContain(step);
      expect(validateMerchantFields(step, {}, {})).toBeNull();
    }
    expect(validateMerchantAll({ ...base().values, "merchant-target-rate": "1.5" }, base().pickers)).toBeNull();
  });

  it("archived pricing, future-method and onboarding answers never reach matching inputs", () => {
    const { values, pickers } = withV({
      "merchant-target-rate": "1.2",
      "merchant-future-methods": json([{ id: "f", family: "card", method: "visa" }]),
      "onboarding:In-person onboarding": true,
      "relationship-manager-language": "Greek",
    });
    const typed = buildTypedData(values, pickers) as { requirements: { merchant: Record<string, unknown> } };
    const m = typed.requirements.merchant;
    expect(m.targetRate).toBeNull();
    expect(m.futureMethods).toEqual([]);
    expect(m.onboardingMethods).toEqual(["Remote — online identity verification"]);
    expect(m.relationshipLanguage).toBe("English");
    expect(m.fixedRequirements).toEqual({ onboarding: "remote", language: "English" });
  });

  it("contact details are collected once, at the start (page 62), never on a closing page", () => {
    const flow = getQuestionnaireFlow(base().values);
    expect(flow.indexOf(62)).toBe(3);
    expect(flow).not.toContain(5);
  });
});

/* ─── MC08 ──────────────────────────────────────────────────────────────── */

describe("MC08 settlement and mandatory own bank account", () => {
  const step = (over: Record<string, unknown>, pickers: CountryPickers = {}) => {
    const b = withV(over, pickers);
    return validateSettlementStep(b.values, b.pickers);
  };

  it("no own bank account blocks every settlement type, including crypto", () => {
    for (const type of ["bank", "crypto", "both"]) {
      const r = step({ "merchant-own-bank-account": "No", "merchant-settlement-type": type });
      expect(r?.fields["merchant-own-bank-account"]).toBe(
        "The applicant must already have a bank account in its own legal name before this assessment can proceed."
      );
    }
    expect(fields(step({ "merchant-own-bank-account": "" }))).toContain("merchant-own-bank-account");
    expect(step({})).toBeNull();
  });

  it("enforces the rule on the server too (draft past Settlement and confirmation)", () => {
    const { values, pickers } = withV({ "merchant-own-bank-account": "No" });
    expect(() => assertMerchantServerRules({ wizardDraft: { values, pickers, page: 4 } }, "draft")).toThrow(MerchantRuleError);
    // Saving ON the settlement page keeps the acquiring draft.
    expect(() => assertMerchantServerRules({ wizardDraft: { values, pickers, page: 11 } }, "draft")).not.toThrow();
    expect(() => assertMerchantServerRules({ context: { fieldValues: values, countryPickers: pickers } }, "confirm")).toThrow(
      /own legal name/
    );
    const good = withV({});
    expect(() => assertMerchantServerRules({ context: { fieldValues: good.values, countryPickers: good.pickers } }, "confirm")).not.toThrow();
    expect(() => assertMerchantServerRules({ context: { fieldValues: { applicant: "company", "account-type": "bank" } } }, "confirm")).not.toThrow();
  });

  it("EUR SEPA capability does not imply SWIFT", () => {
    const sepaOnly = step({ [receiveRailKey("eur_swift")]: false, [receiveRailKey("eur_sepa")]: false });
    expect(fields(sepaOnly)).toContain("merchant-receive-rails:EUR");
    const typed = buildTypedData(base().values, base().pickers) as {
      requirements: { merchant: { settlement: { fiat: { receiving: Array<{ rails: string[] }> } } } };
    };
    expect(typed.requirements.merchant.settlement.fiat.receiving[0].rails).toEqual(["eur_sepa"]);
    expect(typed.requirements.merchant.settlement.fiat.receiving[0].rails).not.toContain("eur_swift");
  });

  it("Both reveals Both required / Either acceptable; a split is only for Both required", () => {
    expect(fields(step({ "merchant-settlement-type": "both" }))).toContain("merchant-settlement-both-mode");
    const bothReq = {
      "merchant-settlement-type": "both",
      "merchant-settlement-both-mode": "both_required",
      "merchant-settle-crypto-pairs": json([{ id: "p1", asset: "USDT", network: "Tron" }]),
      "merchant-settle-wallet-ready": "Yes",
      "merchant-settlement-split": "Yes",
      "merchant-settlement-fiat-percent": "70",
    };
    expect(step(bothReq)).toBeNull();
    expect(settlementSplit({ ...base().values, ...bothReq } as QuestionnaireValues)).toEqual({ fiat: 70, crypto: 30 });
    expect(fields(step({ ...bothReq, "merchant-settlement-fiat-percent": "" }))).toContain("merchant-settlement-fiat-percent");
    // Either acceptable never asks for or uses a split.
    const either = { ...bothReq, "merchant-settlement-both-mode": "either", "merchant-settlement-fiat-percent": "" };
    expect(step(either)).toBeNull();
    expect(settlementSplit({ ...base().values, ...either } as QuestionnaireValues)).toBeNull();
  });

  it("crypto settlement needs a linked asset and network plus wallet readiness", () => {
    const crypto = { "merchant-settlement-type": "crypto", "merchant-settle-crypto-pairs": json([{ id: "p", asset: "USDT", network: "" }]) };
    expect(fields(step(crypto))).toEqual(expect.arrayContaining(["merchant-crypto-pair:0", "merchant-settle-wallet-ready"]));
    expect(step({ ...crypto, "merchant-settle-crypto-pairs": json([{ id: "p", asset: "USDT", network: "Tron" }]), "merchant-settle-wallet-ready": "Not yet known" })).toBeNull();
  });

  it("Other currencies must be real ISO codes; changing the type deactivates only irrelevant hidden fields", () => {
    const bad = step({}, { "merchant-settle-other-currencies": ["ZZZ"] });
    expect(fields(bad)).toContain("merchant-settle-currencies");
    // Switch bank -> crypto: fiat currency/rail answers stay stored but are not required or exported.
    const crypto = withV({
      "merchant-settlement-type": "crypto",
      "merchant-settle-crypto-pairs": json([{ id: "p", asset: "USDC", network: "Ethereum" }]),
      "merchant-settle-wallet-ready": "Yes",
    });
    expect(validateSettlementStep(crypto.values, crypto.pickers)).toBeNull();
    const typed = buildTypedData(crypto.values, crypto.pickers) as { requirements: { merchant: { settlement: { fiat: unknown; crypto: unknown } } } };
    expect(typed.requirements.merchant.settlement.fiat).toBeNull();
    expect(typed.requirements.merchant.settlement.crypto).not.toBeNull();
  });

  it("banking assistance, the settlement-bank-name question and the acknowledgement checkbox are gone", () => {
    const src = code("../src/components/questionnaire/merchant/SettlementStep.tsx");
    expect(src).not.toMatch(/MERCHANT_BANK_ASSIST/);
    expect(src).not.toMatch(/Settlement bank name/);
    expect(src).not.toMatch(/type="checkbox"[\s\S]{0,120}settlement-own-name/);
    expect(src).toContain("MERCHANT_BANKING_SEPARATE");
    expect(MERCHANT_BANKING_SEPARATE).toBe("Business bank accounts require a separate application.");
    expect(src).toContain("What can your {code} account receive?");
    const typed = buildTypedData(base().values, base().pickers) as { requirements: { merchant: { settlement: { requestedBank: boolean } } } };
    expect(typed.requirements.merchant.settlement.requestedBank).toBe(false);
  });
});

/* ─── MC09 / MC10 ───────────────────────────────────────────────────────── */

describe("MC09 ownership and group information", () => {
  const own = (over: Record<string, unknown>, pickers: CountryPickers = {}) => {
    const b = withV(over, pickers);
    return validateOwnershipStep(b.values, b.pickers);
  };

  it("owner names and dates of birth are captured, kept in the typed record and shown to reviewers", () => {
    const typed = buildTypedData(base().values, base().pickers) as { applicant: { persons: Array<{ name: string; dateOfBirth: string }> } };
    expect(typed.applicant.persons[0]).toMatchObject({ name: "Jane Owner", dateOfBirth: "1980-05-05" });
    const parties = merchantReviewParties(base().values, base().pickers);
    expect(parties.find((p) => p.name === "Jane Owner")).toMatchObject({ roles: ["beneficial_owner"], source: "declared" });
    const profile = merchantProfileFields(typed as unknown as Record<string, unknown>);
    expect(profile.some((f) => f.value.includes("Jane Owner") && f.value.includes("1980-05-05"))).toBe(true);
  });

  it("requires full name, DOB, effective %, direct/indirect, nationality and residence for every UBO", () => {
    const r = own({ "merchant-ubos": json([{ id: "x", ownership: "" }]) });
    expect(fields(r)).toEqual(
      expect.arrayContaining(["merchant-ubo-x-name", "merchant-ubo-x-dob", "merchant-ubo-x-pct", "merchant-ubo-x-holding", "merchant-ubo-x-nat", "merchant-ubo-x-res"])
    );
  });

  it("entity shareholders need legal name, country and %, and are never the natural-person UBO", () => {
    const r = own({ corporate: "Yes", "merchant-corporate-shareholders": json([{ id: "c1", legalName: "", jurisdiction: "", shareholding: "" }]) });
    expect(fields(r)).toEqual(expect.arrayContaining(["merchant-corp-c1-name", "merchant-corp-c1-jurisdiction", "merchant-corp-c1-pct"]));
    const ok = own({
      corporate: "Yes",
      "merchant-corporate-shareholders": json([{ id: "c1", legalName: "Holdco Ltd", jurisdiction: "Cyprus", shareholding: "40" }]),
      "merchant-ubos": json([{ id: "u1", fullName: "Jane Owner", dob: "1980-05-05", ownership: "40", holding: "Indirectly", chain: "", nationalities: ["Canada"], residence: "Canada" },
        { id: "u2", fullName: "Joe Owner", dob: "1981-01-01", ownership: "60", holding: "Directly", nationalities: ["Canada"], residence: "Canada" }]),
    }, { "merchant-ubo-nat-u1": ["Canada"], "merchant-ubo-nat-u2": ["Canada"] });
    expect(ok).toBeNull();
  });

  it("coverage is 75%-100% without double counting intermediaries; an unconfirmed structure goes to review", () => {
    const low = own({ "merchant-ubos": json([{ id: "u1", fullName: "Jane Owner", dob: "1980-05-05", ownership: "30", holding: "Directly", nationalities: ["Canada"], residence: "Canada" }]) });
    expect(fields(low)).toContain("ownership-clarification");
    const reviewed = own({
      "ownership-clarification": "Remaining shares held through a trust; details pending",
      "merchant-ubos": json([{ id: "u1", fullName: "Jane Owner", dob: "1980-05-05", ownership: "30", holding: "Directly", nationalities: ["Canada"], residence: "Canada" }]),
    });
    expect(reviewed).toBeNull();
    const double = own({
      corporate: "Yes",
      "merchant-corporate-shareholders": json([{ id: "c1", legalName: "Holdco", jurisdiction: "Cyprus", shareholding: "60" }]),
      "merchant-ubos": json([{ id: "u1", fullName: "Jane Owner", dob: "1980-05-05", ownership: "80", holding: "Directly", nationalities: ["Canada"], residence: "Canada" }]),
    });
    expect(fields(double)).toContain("merchant-ubos");
  });

  it("Association uses its own branch with names, DOB, roles and no percentage target", () => {
    const assoc = own({
      "entity-type": "Association",
      "merchant-ubos": "",
      "merchant-governing-roles": json([{ id: "r1", role: "Chair", fullName: "Rita Chair", dob: "1970-02-02", nationalities: ["Canada"], residence: "Canada" }]),
    }, { "merchant-role-nat-r1": ["Canada"] });
    expect(assoc).toBeNull();
    const none = own({ "entity-type": "Association", "merchant-governing-roles": "" });
    expect(fields(none)).toContain("merchant-governing-roles");
  });

  it("changing shareholder/group Yes to No leaves no hidden mandatory-field error", () => {
    const yes = own({ group: "Yes", "group-same-institution": "bogus" });
    expect(fields(yes)).toContain("group-same-institution");
    expect(own({ group: "No", "group-name": "", "group-same-institution": "bogus" })).toBeNull();
    expect(own({ corporate: "No", "merchant-corporate-shareholders": json([{ id: "z", legalName: "", jurisdiction: "", shareholding: "" }]) })).toBeNull();
  });
});

describe("MC10 EU payment agent subsidiary", () => {
  const state = (incorporation: string, ids: string[], extra: Record<string, unknown> = {}) =>
    euAgentState({ incorporation, ...extra } as QuestionnaireValues, ids);

  it("Canada + Forex and Canada + Gambling show the section; Cyprus + either does not", () => {
    expect(state("Canada", ["forex_cfd"]).applicable).toBe(true);
    expect(state("Canada", ["gambling_betting"]).applicable).toBe(true);
    expect(state("Cyprus", ["forex_cfd"]).applicable).toBe(false);
    expect(state("Cyprus", ["gambling_betting"]).applicable).toBe(false);
  });

  it("Canada + a different licensed industry does not; an unconfirmed licence needs clarification", () => {
    expect(state("Canada", ["money_transfer_remittance"]).applicable).toBe(false);
    expect(state("Canada", ["financial_services_fintech"]).applicable).toBe(false);
    expect(state("Canada", ["forex_cfd"], { licence: "Not yet confirmed" }).needsLicenceClarification).toBe(true);
    expect(state("Canada", ["forex_cfd"], { licence: "No" }).applicable).toBe(false);
  });

  const eu = (over: Record<string, unknown>) =>
    withV(
      {
        "licence-name": "L",
        "licence-number": "1",
        "licence-authority": "FSA",
        "licence-jurisdiction": "Canada",
        ...over,
      },
      { [MERCHANT_QC_PICKER.industries]: ["forex_cfd"] }
    );

  it("Yes needs the subsidiary name and an EU country; the section is required when applicable", () => {
    const none = eu({});
    expect(fields(validateOwnershipStep(none.values, none.pickers))).toContain("merchant-eu-subsidiary");
    const yes = eu({ "merchant-eu-subsidiary": "Yes" });
    expect(fields(validateOwnershipStep(yes.values, yes.pickers))).toEqual(
      expect.arrayContaining(["merchant-eu-subsidiary-name", "merchant-eu-subsidiary-country"])
    );
    const nonEu = eu({ "merchant-eu-subsidiary": "Yes", "merchant-eu-subsidiary-name": "Acme EU", "merchant-eu-subsidiary-country": "Canada" });
    expect(fields(validateOwnershipStep(nonEu.values, nonEu.pickers))).toContain("merchant-eu-subsidiary-country");
    const ok = eu({ "merchant-eu-subsidiary": "Yes", "merchant-eu-subsidiary-name": "Acme EU", "merchant-eu-subsidiary-country": "Cyprus" });
    expect(validateOwnershipStep(ok.values, ok.pickers)).toBeNull();
  });

  it("only an explicit Yes plus the inclusion opt-in adds the subsidiary assessment request", () => {
    const get = (over: Record<string, unknown>) => {
      const b = eu(over);
      return (buildTypedData(b.values, b.pickers) as { requirements: { merchant: { euPaymentAgent: { includeInAssessment: boolean } | null } } }).requirements.merchant.euPaymentAgent;
    };
    expect(get({ "merchant-eu-subsidiary": "Yes", "merchant-eu-subsidiary-name": "Acme EU", "merchant-eu-subsidiary-country": "Cyprus" })?.includeInAssessment).toBe(false);
    expect(
      get({ "merchant-eu-subsidiary": "Yes", "merchant-eu-subsidiary-name": "Acme EU", "merchant-eu-subsidiary-country": "Cyprus", "merchant-eu-subsidiary-include": true })?.includeInAssessment
    ).toBe(true);
    // Yes -> No clears the request even if a stale include flag remains.
    expect(get({ "merchant-eu-subsidiary": "No", "merchant-eu-subsidiary-include": true })?.includeInAssessment).toBe(false);
    // Changing to EU incorporation or another industry deactivates the branch entirely.
    const cy = withV({ incorporation: "Cyprus", "merchant-eu-subsidiary": "Yes", "merchant-eu-subsidiary-include": true }, { [MERCHANT_QC_PICKER.industries]: ["forex_cfd"] });
    expect((buildTypedData(cy.values, cy.pickers) as { requirements: { merchant: { euPaymentAgent: unknown } } }).requirements.merchant.euPaymentAgent).toBeNull();
  });

  it("keeps the subsidiary separate from the parent in review parties", () => {
    const b = eu({ "merchant-eu-subsidiary": "Yes", "merchant-eu-subsidiary-name": "Acme EU", "merchant-eu-subsidiary-country": "Cyprus", "merchant-eu-subsidiary-include": true });
    const sub = merchantReviewParties(b.values, b.pickers).find((p) => p.id === "eu-subsidiary");
    expect(sub).toMatchObject({ requiresSeparateConfirmation: true, roles: ["eu_payment_agent_subsidiary"] });
  });
});

/* ─── MC11 ──────────────────────────────────────────────────────────────── */

describe("MC11 review exclusions and release of results", () => {
  it("validates every active page and reports the first failing page", () => {
    expect(validateMerchantAll(base().values, base().pickers)).toBeNull();
    const broken = withV({ "company-name": "" });
    expect(validateMerchantAll(broken.values, broken.pickers)?.step).toBe(63);
    const bad = withV({ "merchant-own-bank-account": "" });
    expect(validateMerchantAll(bad.values, bad.pickers)?.step).toBe(11);
  });

  it("server confirmation re-validates the whole assessment", () => {
    const broken = withV({ activity: "x" });
    expect(() => assertMerchantServerRules({ context: { fieldValues: broken.values, countryPickers: broken.pickers } }, "confirm")).toThrow(MerchantRuleError);
    try {
      assertMerchantServerRules({ context: { fieldValues: broken.values, countryPickers: broken.pickers } }, "confirm");
    } catch (e) {
      expect((e as MerchantRuleError).code).toBe("VALIDATION");
    }
  });

  it("exclusions use the shared engine: normalised, anonymous and locked at the first Check results", () => {
    const { values, pickers } = withV({}, { "pb-exclusions": ["Bank One Ltd", "https://www.bankone.com/", "other-bank.eu"] });
    const typed = buildTypedData(values, pickers) as Record<string, unknown>;
    const entries = exclusionEntriesFromTyped(typed);
    expect(entries).toEqual(["Bank One Ltd", "https://www.bankone.com/", "other-bank.eu"]);
    expect(providerExcluded(entries, { legalName: "Bank One Limited", code: "B1" })).toBe(true);
    expect(providerExcluded(entries, { legalName: "Unrelated PSP", code: "U1" })).toBe(false);
    const locked = lockExclusions(typed);
    const edited = applyExclusionLock(locked, { ...locked, exclusions: [] });
    expect(exclusionEntriesFromTyped(edited)).toEqual(entries);
  });

  it("includes the review summary pieces: single description, card volume/count, history and subsidiary request", () => {
    const src = code("../src/components/questionnaire/merchant/MerchantSummary.tsx");
    expect(src).toContain("Business description");
    expect(src).toContain("MERCHANT_CARD_VOLUME_EUR_KEY");
    expect(src).toContain("Include subsidiary options");
    expect(src).not.toMatch(/Target blended|Future methods|Contact and onboarding|Pricing/);
    expect(src).not.toMatch(/website-summary/);
  });

  it("the complete DOCX profile covers active merchant fields and omits retired ones", () => {
    const typed = buildTypedData(base().values, base().pickers) as unknown as Record<string, unknown>;
    const f = merchantProfileFields(typed);
    const joined = f.map((x) => `${x.label}: ${x.value}`).join("\n");
    expect(joined).toContain("Acme Pay Ltd");
    expect(joined).toContain("Business activity description");
    expect(joined).toContain("Card volume (monthly, EUR equivalent): 100000");
    expect(joined).toContain("Bank account in the applicant's own legal name: Yes");
    expect(joined).not.toMatch(/target rate|future method/i);
  });

  it("the manual review gate (G04) covers the merchant route", async () => {
    const { requiresManualResultsRelease } = await import("@/lib/services/manual-review");
    expect(requiresManualResultsRelease("merchant")).toBe(true);
  });
});

/* ─── MC12 ──────────────────────────────────────────────────────────────── */

describe("MC12 results basket and introductions (acquiring)", () => {
  const fresh: AllowanceState = { slots: [], freeNonBankAvailable: true };
  const total = (items: Array<"bank" | "non_bank">) => priceBasket(items, fresh).totalMinor;

  it("free-only, €50 and Bank €250 checkouts", () => {
    expect(total(["non_bank"])).toBe(0);
    expect(total(["non_bank", "non_bank"])).toBe(5000);
    expect(total(["bank"])).toBe(25000);
  });

  it("the free choice is never a bank and a bank does not use the free non-bank entitlement", () => {
    const r = priceBasket(["bank", "non_bank"], fresh);
    expect(r.lines.map((l) => l.amountMinor)).toEqual([25000, 0]);
    expect(r.lines[0].entitlementType).toBe("paid");
    expect(total(["non_bank", "bank", "non_bank"])).toBe(30000);
  });

  it("summarises approved acquiring capabilities anonymously and invents nothing", () => {
    const s = summariseOffering({
      channels: { online: "yes", pos: "no" },
      methods: { cards: { supported: "yes", currencies: ["EUR", "USD"] }, wire: { supported: "no" }, crypto: { supported: "yes" } },
      settlement: { fiat: { EUR: ["eur_sepa"] }, cryptoPairs: [], pairsKnown: false, supportsSplit: "unknown", cryptoSettlement: "no" },
      commercialTerms: "Blended 1.5% + €0.10",
    });
    expect(s.capabilities).toEqual(["Online card acquiring", "Crypto payment"]);
    expect(s.currencies).toEqual(["EUR", "USD"]);
    expect(s.settlement).toBe("Fiat settlement: EUR");
    expect(JSON.stringify(s)).not.toMatch(/name|email|phone/i);
    expect(summariseOffering({}).capabilities).toEqual([]);
  });
});

/* ─── MC13 ──────────────────────────────────────────────────────────────── */

function offering(over: Partial<MerchantOffering> = {}): MerchantOffering {
  return {
    id: "o1",
    institutionType: "non_bank",
    approved: true,
    active: true,
    deliveringEntityVerified: true,
    authorisedTerritories: ["European Union", "United Kingdom"],
    agreementCurrent: true,
    eligibility: {
      legalForms: ["Private limited company (Ltd / LLC or equivalent)"],
      incorporationCountries: {},
      industries: { software_it_telecom: "yes", forex_cfd: "yes" },
      licenceJurisdictions: "any",
    },
    remoteOnboarding: "yes",
    english: "yes",
    channels: { online: "yes", pos: "yes", posCountries: ["Germany", "France"] },
    salesModels: { own: "yes", marketplace: "no" },
    methods: {
      cards: { supported: "yes", currencies: ["EUR", "USD", "GBP"] },
      wire: { supported: "yes", currencies: "any" },
      crypto: { supported: "yes" },
      local_a2a: { supported: "yes", currencies: ["THB"], localMethods: ["PromptPay"] },
    },
    markets: { countries: ["European Union", "United Kingdom"] },
    cards: { maxMonthlyVolumeEur: 1_000_000, historyMonthsRequired: 6, newMerchant: "case_by_case", maxChargebackRatioPercent: 1 },
    settlement: {
      fiat: { EUR: ["eur_sepa", "eur_swift"] },
      cryptoPairs: [{ asset: "USDT", network: "Tron" }],
      pairsKnown: true,
      supportsSplit: "yes",
      cryptoSettlement: "yes",
    },
    euSubsidiary: { policy: "none", conditionsConfirmed: false },
    ...over,
  };
}

function applicant(over: Partial<ApplicantMerchant> = {}): ApplicantMerchant {
  return {
    legalForm: "Private limited company (Ltd / LLC or equivalent)",
    incorporationCountry: "Canada",
    industries: ["software_it_telecom"],
    licenceRequired: false,
    channels: { online: true, pos: false },
    pos: null,
    salesModel: "own",
    fulfilment: "immediately",
    gateway: null,
    crmSystem: null,
    markets: [
      { kind: "region", name: "European Union", sharePercent: 60, countries: ["FR", "DE"] },
      { kind: "region", name: "United Kingdom", sharePercent: 40, countries: ["GB"] },
    ],
    methods: [
      { id: "cards", sharePercent: 60, currencies: ["EUR"] },
      { id: "wire", sharePercent: 40, currencies: ["EUR"] },
    ],
    cards: { monthlyVolumeEur: 200_000, monthlyCount: 4000, unknown: false },
    history: { status: "never", months: 0, chargebacks: [] },
    settlement: {
      type: "bank",
      mode: null,
      split: null,
      fiat: [{ currency: "EUR", rails: ["eur_sepa"], notSure: false }],
      cryptoPairs: [],
      walletReady: null,
    },
    euSubsidiary: null,
    ...over,
  };
}

const outcome = (m: ReturnType<typeof matchMerchantOffering>, key: string) => m.checks.find((c) => c.key === key)?.outcome;

describe("MC13 match applicant requirements to verified acquiring offerings", () => {
  it("a verified offering with complete support is eligible, and an unverified one is excluded", () => {
    const m = matchMerchantOffering(offering({ methods: { ...offering().methods, wire: { supported: "yes", currencies: "any" } } }), applicant({ cards: { monthlyVolumeEur: 1, monthlyCount: 1, unknown: false }, history: { status: "never", months: 0, chargebacks: [] } }));
    expect(["eligible", "conditional"]).toContain(m.status);
    expect(matchMerchantOffering(offering({ deliveringEntityVerified: false }), applicant()).status).toBe("unsupported");
    expect(matchMerchantOffering(offering({ agreementCurrent: false }), applicant()).status).toBe("unsupported");
  });

  it("fixed route requirements: remote onboarding and English must be confirmed", () => {
    expect(matchMerchantOffering(offering({ remoteOnboarding: "unknown" }), applicant()).status).toBe("conditional");
    expect(matchMerchantOffering(offering({ english: "no" }), applicant()).status).toBe("unsupported");
  });

  it("a POS geography failure excludes the offering", () => {
    const a = applicant({ channels: { online: false, pos: true }, pos: { storeCountries: ["Spain"], countriesNotDecided: false, terminals: 2 } });
    expect(outcome(matchMerchantOffering(offering(), a), "pos.countries")).toBe("Fail");
    const ok = applicant({ channels: { online: false, pos: true }, pos: { storeCountries: ["Germany"], countriesNotDecided: false, terminals: 2 } });
    expect(outcome(matchMerchantOffering(offering(), ok), "pos.countries")).toBe("Pass");
  });

  it("an optional CRM mismatch changes fit only, never eligibility", () => {
    const plain = matchMerchantOffering(offering({ supportedSystems: ["Other CRM"] }), applicant({ cards: null, methods: [{ id: "wire", sharePercent: 100, currencies: ["EUR"] }] }));
    const crm = matchMerchantOffering(offering({ supportedSystems: ["Other CRM"] }), applicant({ crmSystem: "Salesforce", cards: null, methods: [{ id: "wire", sharePercent: 100, currencies: ["EUR"] }] }));
    expect(crm.status).toBe(plain.status);
    expect(crm.status).not.toBe("unsupported");
    expect(crm.fit!).toBeLessThan(plain.fit!);
  });

  it("a required (Must keep) gateway fails without verified compatibility; unverified data is unresolved", () => {
    const a = applicant({ gateway: { name: "Stripe", level: "essential" } });
    expect(outcome(matchMerchantOffering(offering({ gateways: { verified: true, compatible: ["Adyen"] } }), a), "gateway.compatible")).toBe("Fail");
    expect(outcome(matchMerchantOffering(offering({ gateways: { verified: true, compatible: ["Stripe"] } }), a), "gateway.compatible")).toBe("Pass");
    expect(outcome(matchMerchantOffering(offering(), a), "gateway.compatible")).toBe("Unresolved");
    // Preferred gateway is never essential.
    const pref = applicant({ gateway: { name: "Stripe", level: "preferred" } });
    expect(matchMerchantOffering(offering(), pref).checks.some((c) => c.key === "gateway.compatible")).toBe(false);
  });

  it("an unknown method/market combination asks one targeted question instead of assuming support", () => {
    const o = offering({ methods: { ...offering().methods, wire: { supported: "yes", currencies: "any", countries: ["France"] } } });
    const m = matchMerchantOffering(o, applicant({ cards: null, methods: [{ id: "wire", sharePercent: 100, currencies: ["EUR"] }] }));
    expect(outcome(m, "method.wire.markets")).toBe("Unresolved");
    expect(m.clarifications.length).toBeGreaterThanOrEqual(1);
    expect(m.status).toBe("conditional");
  });

  it("comparable history passes or fails; unavailable history stays unresolved and is never treated as zero", () => {
    const cb = (r: number | null, unavailable = false) => [{ month: "2026-11", unavailable, ratioPercent: r }];
    const a = (chargebacks: ReturnType<typeof cb>, months = 12) => applicant({ history: { status: "currently", months, chargebacks } });
    expect(outcome(matchMerchantOffering(offering(), a(cb(0.5))), "cards.chargeback")).toBe("Pass");
    expect(outcome(matchMerchantOffering(offering(), a(cb(2))), "cards.chargeback")).toBe("Fail");
    expect(outcome(matchMerchantOffering(offering(), a(cb(null, true))), "cards.chargeback")).toBe("Unresolved");
    expect(outcome(matchMerchantOffering(offering(), a(cb(0.5), 3)), "cards.history.months")).toBe("Fail");
    expect(outcome(matchMerchantOffering(offering(), applicant()), "cards.history.newMerchant")).toBe("Unresolved");
  });

  it("card volume/count apply only to card requirements and compare same-unit limits", () => {
    const noCards = matchMerchantOffering(offering(), applicant({ cards: null, methods: [{ id: "wire", sharePercent: 100, currencies: ["EUR"] }] }));
    expect(noCards.checks.some((c) => c.key.startsWith("cards."))).toBe(false);
    const big = matchMerchantOffering(offering(), applicant({ cards: { monthlyVolumeEur: 5_000_000, monthlyCount: 1000, unknown: false } }));
    expect(outcome(big, "cards.volume.max")).toBe("Fail");
    expect(big.averageTicketEstimateEur).toBe(5000);
    const unknown = matchMerchantOffering(offering(), applicant({ cards: { monthlyVolumeEur: null, monthlyCount: null, unknown: true } }));
    expect(outcome(unknown, "cards.volume.max")).toBe("Unresolved");
  });

  it("EUR SEPA versus SWIFT: the applicant's receiving rail must match an allowed payout rail", () => {
    const swiftOnly = offering({ settlement: { ...offering().settlement, fiat: { EUR: ["eur_swift"] } } });
    expect(outcome(matchMerchantOffering(swiftOnly, applicant()), "settlement.fiat")).toBe("Fail");
    expect(outcome(matchMerchantOffering(offering(), applicant()), "settlement.fiat")).toBe("Pass");
    const notSure = applicant({ settlement: { ...applicant().settlement, fiat: [{ currency: "EUR", rails: [], notSure: true }] } });
    expect(outcome(matchMerchantOffering(offering(), notSure), "settlement.fiat")).toBe("Unresolved");
  });

  it("an asset and network listed separately but unsupported together do not match", () => {
    const crypto = (asset: string, network: string) =>
      applicant({ settlement: { type: "crypto", mode: null, split: null, fiat: [], cryptoPairs: [{ asset, network }], walletReady: "Yes" } });
    expect(outcome(matchMerchantOffering(offering(), crypto("USDT", "Tron")), "settlement.crypto")).toBe("Pass");
    expect(outcome(matchMerchantOffering(offering(), crypto("USDT", "Ethereum")), "settlement.crypto")).toBe("Fail");
    const separateLists = offering({ settlement: { ...offering().settlement, cryptoPairs: [], pairsKnown: false } });
    expect(outcome(matchMerchantOffering(separateLists, crypto("USDT", "Tron")), "settlement.crypto")).toBe("Unresolved");
    expect(outcome(matchMerchantOffering(offering({ settlement: { ...offering().settlement, cryptoSettlement: "no" } }), crypto("USDT", "Tron")), "settlement.crypto")).toBe("Fail");
  });

  it("Both required needs two complete routes and the split; Either acceptable needs one", () => {
    const both = (mode: "both_required" | "either", split: { fiat: number; crypto: number } | null, pair = { asset: "USDT", network: "Tron" }) =>
      applicant({
        settlement: {
          type: "both",
          mode,
          split,
          fiat: [{ currency: "EUR", rails: ["eur_sepa"], notSure: false }],
          cryptoPairs: [pair],
          walletReady: "Yes",
        },
      });
    const bothReq = matchMerchantOffering(offering(), both("both_required", { fiat: 70, crypto: 30 }));
    expect(outcome(bothReq, "settlement.fiat")).toBe("Pass");
    expect(outcome(bothReq, "settlement.crypto")).toBe("Pass");
    expect(outcome(bothReq, "settlement.split")).toBe("Pass");
    // Crypto route unsupported on this offering: AND fails, OR still passes.
    const badPair = { asset: "BTC", network: "Bitcoin" };
    expect(matchMerchantOffering(offering(), both("both_required", null, badPair)).checks.some((c) => c.key === "settlement.crypto" && c.outcome === "Fail")).toBe(true);
    expect(outcome(matchMerchantOffering(offering(), both("either", null, badPair)), "settlement.either")).toBe("Pass");
    // A declared required split needs provider support.
    const noSplit = offering({ settlement: { ...offering().settlement, supportsSplit: "no" } });
    expect(outcome(matchMerchantOffering(noSplit, both("both_required", { fiat: 70, crypto: 30 })), "settlement.split")).toBe("Fail");
  });

  it("EU subsidiary only versus parent only", () => {
    const withSub = applicant({ euSubsidiary: { includeInAssessment: true } });
    const subOnly = offering({ euSubsidiary: { policy: "subsidiary_only", conditionsConfirmed: true } });
    const parentOnly = offering({ euSubsidiary: { policy: "parent_only", conditionsConfirmed: false } });
    expect(matchMerchantOffering(subOnly, withSub).servesEntity).toBe("subsidiary");
    expect(outcome(matchMerchantOffering(subOnly, withSub), "euSubsidiary")).toBe("Pass");
    expect(outcome(matchMerchantOffering(parentOnly, withSub), "euSubsidiary")).toBe("Fail");
    // Without the opt-in a subsidiary-only provider cannot serve the parent.
    expect(matchMerchantOffering(subOnly, applicant()).status).toBe("unsupported");
    expect(matchMerchantOffering(parentOnly, applicant()).servesEntity).toBe("parent");
    expect(outcome(matchMerchantOffering(offering({ euSubsidiary: { policy: "case_by_case", conditionsConfirmed: false } }), withSub), "euSubsidiary")).toBe("Unresolved");
  });

  it("matches multiple industries separately from customer markets; every applicable industry must be supported", () => {
    const a = applicant({ industries: ["software_it_telecom", "adult_industry"] });
    expect(matchMerchantOffering(offering(), a).checks.find((c) => c.key === "industry.adult_industry")?.outcome).toBe("Unresolved");
    const denied = offering({ eligibility: { ...offering().eligibility, industries: { software_it_telecom: "yes", adult_industry: "no" } } });
    expect(matchMerchantOffering(denied, a).status).toBe("unsupported");
    // Incorporation country is its own predicate, independent of the customer markets.
    const noCanada = offering({ eligibility: { ...offering().eligibility, incorporationCountries: { deny: ["Canada"] } } });
    expect(outcome(matchMerchantOffering(noCanada, applicant()), "incorporation")).toBe("Fail");
  });

  it("complete eligible results can exceed three", () => {
    const list = Array.from({ length: 5 }, (_, i) => offering({ id: `o${i}`, cards: undefined, methods: { wire: { supported: "yes", currencies: "any" } } }));
    const result = matchAllMerchantOfferings(list, applicant({ cards: null, methods: [{ id: "wire", sharePercent: 100, currencies: ["EUR"] }] }));
    expect(result.eligible.length).toBe(5);
    expect(result.eligible.length).toBeGreaterThan(3);
  });

  it("builds the evaluator input from the saved typed record", () => {
    const typed = buildTypedData(base().values, base().pickers) as unknown as Record<string, unknown>;
    const a = applicantMerchantFromTyped(typed);
    expect(a.legalForm).toBe("Private limited company (Ltd / LLC or equivalent)");
    expect(a.industries).toEqual(["software_it_telecom"]);
    expect(a.markets.map((m) => m.sharePercent)).toEqual([60, 40]);
    expect(a.methods.map((m) => m.id)).toEqual(["cards", "wire", "crypto"]);
    expect(a.settlement.fiat[0]).toMatchObject({ currency: "EUR", rails: ["eur_sepa"] });
    expect(a.cards?.monthlyVolumeEur).toBe(100000);
  });
});
