/**
 * Merchant acquiring questionnaire validation (Doc 03: MC01–MC13).
 *
 * Journey: Quick Check (61) -> Contact and authority (62) -> Entity (63) -> Business activity (2) -> Payment
 * channels (7) -> Customer markets and payment methods (8) -> Processing history (9) -> Settlement (11) ->
 * Ownership and control (4) -> Review (40). Pages 3, 5 and 10 are retired. Hidden branches never raise errors.
 */

import { isKnownIsoCurrencyCode } from "@/lib/catalogues/currencies";
import { industryById } from "@/lib/catalogues/industries";
import { sharesReconcile } from "@/lib/matching/contract/merchant-math";
import { EU } from "@/lib/provider-apply/config";
import {
  CONTACT_CAPACITIES,
  MERCHANT_CARD_COUNT_KEY,
  MERCHANT_CARD_VOLUME_EUR_KEY,
  MERCHANT_CHECKOUT_STATUS,
  MERCHANT_CONTACT_KEYS,
  MERCHANT_EU_AGENT_KEYS,
  MERCHANT_FLOW_PAGES,
  MERCHANT_FULFILMENT,
  MERCHANT_HISTORY_KEYS,
  MERCHANT_HISTORY_STATUS,
  MERCHANT_LICENCE_ANSWERS,
  MERCHANT_OFFICE_STATUS,
  MERCHANT_OWN_BANK_BLOCK,
  MERCHANT_OWN_BANK_KEY,
  MERCHANT_QC_KEYS,
  MERCHANT_QC_PICKER,
  MERCHANT_QC_VOLUME_BANDS,
  MERCHANT_SALES_ROLE,
  MERCHANT_SETTLEMENT_BOTH_MODES,
  MERCHANT_SETTLEMENT_KEYS,
  MERCHANT_SETTLEMENT_TYPE,
  MERCHANT_SHARE_TOLERANCE,
  MERCHANT_UBO_KEYS,
  MERCHANT_WEBSITE_STATUS,
  channelKey,
  chargebackCountKey,
  chargebackRatioKey,
  chargebackUnavailableKey,
  formatChargebackMonthLabel,
  isMerchantEntityTypeAllowed,
  isPlatformOther,
  marketsKey,
  methodDef,
  parseMarkets,
  parseMethodRows,
  platformOtherKey,
  receiveNotSureKey,
  receiveRailKey,
  salesRoleKey,
  type MerchantMarketRow,
  type MerchantMethodRow,
} from "./merchant-config";
import {
  SETTLE_OTHER_PICKER,
  activeCryptoPairs,
  activeSettlementCurrencies,
  applicableHistoryMonths,
  bool,
  checkoutSameAsWebsite,
  companyWebsiteUsable,
  effectiveCheckoutUrl,
  euAgentState,
  industryLabelsFor,
  isCrmIndustry,
  isEcommerce,
  isIncorporatedInEu,
  isMeaningfulActivity,
  isValidUrl,
  isValidYearMonth,
  licenceState,
  marketAllocations,
  meaningful,
  merchantCapacity,
  merchantIndustryIds,
  merchantNeedsAuthorityRoute,
  normaliseCapacity,
  normaliseCheckoutStatus,
  num,
  parseJsonList,
  receivingRailOptions,
  selectableMarketCountries,
  settlementIncludesCrypto,
  settlementIncludesFiat,
  settlementSplit,
  str,
  websiteStatusOf,
  marketRegionId,
} from "./merchant-helpers";
import { isPastDate, isValidEmail } from "./pb-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

export type MerchantValidationResult = {
  message: string;
  fields: Record<string, string>;
  firstField?: string;
};

function result(fields: Record<string, string>): MerchantValidationResult | null {
  const keys = Object.keys(fields);
  if (!keys.length) return null;
  const firstField = keys[0];
  const message =
    keys.length === 1
      ? fields[firstField]
      : `Please complete ${keys.length} required items below. First: ${fields[firstField]}`;
  return { message, fields, firstField };
}

/* ─── route resolution ──────────────────────────────────────────────────── */

/** True when the assessment is on the merchant path (legacy "both" drafts still resolve here). */
export function isMerchantRoute(values: QuestionnaireValues): boolean {
  const accountType = str(values["account-type"]);
  return accountType === "merchant" || accountType === "both";
}

/**
 * G01: Merchant plus bank is not a combined assessment. Only a legacy draft that was saved with
 * `account-type = both` resolves to "both"; the new UI never offers it and the Settlement bank-assist toggle is gone.
 */
export function resolveMerchantServiceScope(values: QuestionnaireValues): "merchant" | "both" {
  return str(values["account-type"]) === "both" ? "both" : "merchant";
}

export function isCombinedBankMerchant(values: QuestionnaireValues): boolean {
  return resolveMerchantServiceScope(values) === "both";
}

/** Pages with merchant validation. Retired pages (3, 5, 10) return no errors. */
export const MERCHANT_VALIDATED_STEPS: readonly number[] = [1, ...MERCHANT_FLOW_PAGES];

function isPrivateLimitedCompany(entityType: string): boolean {
  return /private limited company/i.test(entityType);
}

function isAssociation(entityType: string): boolean {
  return /^association$/i.test(entityType.trim());
}

function channelSelected(values: QuestionnaireValues, id: "online" | "pos"): boolean {
  return bool(values[channelKey(id)]) || bool(values[id]);
}

/* ─── MC01 Quick Check ──────────────────────────────────────────────────── */

export function validateQuickCheck(values: QuestionnaireValues, pickers: CountryPickers): MerchantValidationResult | null {
  const fields: Record<string, string> = {};
  if (!str(values["company-name"])) fields["company-name"] = "Please enter the legal name (or review the website).";
  if (!str(values.incorporation)) fields.incorporation = "Please select the incorporation country.";

  const ids = merchantIndustryIds(values, pickers);
  if (!ids.length) fields[MERCHANT_QC_PICKER.industries] = "Select at least one industry.";

  const lic = licenceState(values, ids);
  if (lic.asksRequirement && !MERCHANT_LICENCE_ANSWERS.some((a) => a.value === str(values.licence))) {
    fields.licence = "Please indicate the relevant licence status.";
  }
  if ((lic.needsDetails || lic.mode === "required") && !str(values["licence-jurisdiction"]) && !lic.clarification) {
    fields["licence-jurisdiction"] = "Please enter the licence jurisdiction.";
  }

  if (!channelSelected(values, "online") && !channelSelected(values, "pos")) {
    fields[channelKey("online")] = "Select Online payments and/or In-person POS.";
  }

  const methods = parseMethodRows(values);
  if (!methods.length) fields["merchant-methods"] = "Select the payment methods you need.";
  const local = methods.find((m) => m.id === "local_a2a");
  if (local) {
    const codes = local.currencies.length
      ? local.currencies
      : (local.local ?? []).flatMap((l) => l.currencies);
    const qcLocal = pickers[MERCHANT_QC_PICKER.localCurrencies] ?? [];
    const all = [...new Set([...codes, ...qcLocal])];
    if (!all.length) fields[MERCHANT_QC_PICKER.localCurrencies] = "Name the local currencies for local payments.";
    else if (all.some((c) => !isKnownIsoCurrencyCode(c))) {
      fields[MERCHANT_QC_PICKER.localCurrencies] = "Use real ISO currency codes (for example THB, BRL, MXN).";
    }
  }

  if (!parseMarkets(values).filter((m) => str(m.name)).length) {
    fields[marketsKey] = "Select at least one main customer market.";
  }

  const band = str(values[MERCHANT_QC_KEYS.volume]);
  if (!MERCHANT_QC_VOLUME_BANDS.some((b) => b.id === band)) {
    fields[MERCHANT_QC_KEYS.volume] = "Select the expected monthly processing volume (EUR equivalent).";
  }
  return result(fields);
}

/* ─── MC02 contact and authority ────────────────────────────────────────── */

export function validateContactStep(values: QuestionnaireValues): MerchantValidationResult | null {
  const fields: Record<string, string> = {};
  const K = MERCHANT_CONTACT_KEYS;
  if (!str(values[K.name])) fields[K.name] = "Please enter the main contact name.";
  if (!isValidEmail(str(values[K.email]))) fields[K.email] = "Please enter a valid contact email.";

  const cap = normaliseCapacity(values[K.capacity], values[K.capacityOther]);
  if (!cap.capacity || !(CONTACT_CAPACITIES as readonly string[]).includes(cap.capacity)) {
    fields[K.capacity] = "Please select your capacity in relation to the entity.";
  } else if (cap.capacity === "Other" && !meaningful(cap.other)) {
    fields[K.capacityOther] = "Please describe your capacity.";
  }

  if (values[K.privacyAck] !== true) {
    fields[K.privacyAck] = "Please acknowledge the Privacy Notice to continue.";
  }

  if (cap.capacity === "Director") {
    if (values[K.declaration] !== true) {
      fields[K.declaration] = "Please confirm your authority to act for the entity.";
    }
  } else if (cap.capacity) {
    if (!str(values[K.signatoryName])) {
      fields[K.signatoryName] = "Enter the name of the director/signatory who will sign the authorisation.";
    }
    if (!isValidEmail(str(values[K.signatoryEmail]))) {
      fields[K.signatoryEmail] = "Enter the director/signatory's email address.";
    }
    if (str(values[K.authorityStatus]) !== "accepted") {
      fields["merchant-authority"] =
        "Authority must be accepted before the questionnaire is unlocked. Upload an authority document or send the limited authorisation for signing.";
    }
  }
  return result(fields);
}

/* ─── MC01 Entity details (page 27) ─────────────────────────────────────── */

export function validateEntityStep(values: QuestionnaireValues): MerchantValidationResult | null {
  const fields: Record<string, string> = {};
  if (!str(values["company-name"])) fields["company-name"] = "Please enter the registered entity name.";
  if (!str(values.incorporation)) fields.incorporation = "Please select the incorporation country.";

  const date = str(values["incorporation-date"]);
  if (!date) fields["incorporation-date"] = "Please enter the incorporation date.";
  else if (!isPastDate(date)) fields["incorporation-date"] = "Enter a valid incorporation date in the past.";

  if (!str(values.registration) && !bool(values["registration-notissued"])) {
    fields.registration = "Please enter the registration identifier or mark the exception.";
  }
  if (bool(values["registration-notissued"]) && !meaningful(str(values["registration-exception-reason"]))) {
    fields["registration-exception-reason"] = "Please explain the identifier exception.";
  }

  const entityType = str(values["entity-type"]);
  if (!entityType) {
    fields["entity-type"] = "Please select the legal entity type.";
  } else if (!isMerchantEntityTypeAllowed(entityType)) {
    fields["entity-type"] =
      "This merchant route currently supports only private limited companies and associations. This draft uses a different legal structure and needs scope review; the recorded type has been preserved.";
  }
  return result(fields);
}

/* ─── MC03 Business activity ────────────────────────────────────────────── */

export function validateBusinessStep(values: QuestionnaireValues, pickers: CountryPickers): MerchantValidationResult | null {
  const fields: Record<string, string> = {};

  const websiteStatus = websiteStatusOf(values);
  if (!MERCHANT_WEBSITE_STATUS.some((s) => s.value === websiteStatus)) {
    fields["website-status"] = "Please indicate whether a company website is available.";
  } else if (websiteStatus === "available") {
    if (!isValidUrl(str(values.website))) fields.website = "Please enter a valid website URL.";
  } else if (!meaningful(str(values["website-reason"] || values["website-unavailable-reason"]))) {
    fields["website-reason"] = "Please briefly explain why a website is under development or not applicable.";
  }

  const ids = merchantIndustryIds(values, pickers);
  const unknownIndustry = (pickers[MERCHANT_QC_PICKER.industries] ?? []).some((id) => !industryById(id));
  if (!ids.length) {
    fields[MERCHANT_QC_PICKER.industries] = "Select at least one industry.";
  } else if (unknownIndustry) {
    fields[MERCHANT_QC_PICKER.industries] = "One selected industry is no longer in the catalogue. Please reselect.";
  }

  if (!isMeaningfulActivity(str(values.activity))) {
    fields.activity =
      "Please describe the business: products or services, customers and how revenue is earned (a single letter or filler text is not accepted).";
  }

  const lic = licenceState(values, ids);
  if (lic.asksRequirement && !MERCHANT_LICENCE_ANSWERS.some((a) => a.value === str(values.licence))) {
    fields.licence = "Please indicate whether a licence or authorisation is required.";
  }
  if (lic.needsDetails) {
    if (!str(values["licence-name"])) fields["licence-name"] = "Please enter the licence or authorisation name.";
    if (!str(values["licence-number"])) fields["licence-number"] = "Please enter the licence number or reference.";
    if (!str(values["licence-authority"])) fields["licence-authority"] = "Please enter the regulator.";
    if (!str(values["licence-jurisdiction"])) fields["licence-jurisdiction"] = "Please enter the licence jurisdiction.";
    if (bool(values["licence-holder-different"]) && !str(values["licence-holder"])) {
      fields["licence-holder"] = "Enter the legal name of the actual licence holder.";
    }
  }

  const offices = str(values.offices || values["office-status"] || values["merchant-office-status"]);
  if (!MERCHANT_OFFICE_STATUS.some((o) => o.value === offices)) {
    fields.offices = "Please indicate where the company has offices, or that it has no physical offices.";
  } else if (offices === "other_countries") {
    const countries = pickers["operating-countries"] ?? pickers["office-countries"] ?? [];
    if (!countries.length && !str(values["operating-countries"])) {
      fields["operating-countries"] = "Please select other operating countries.";
    }
  }
  if (!str(values.employees)) fields.employees = "Please enter the number of employees.";

  return result(fields);
}

/* ─── MC04 channels ─────────────────────────────────────────────────────── */

export function validatePaymentChannelsStep(
  values: QuestionnaireValues,
  pickers: CountryPickers
): MerchantValidationResult | null {
  const fields: Record<string, string> = {};
  const online = channelSelected(values, "online");
  const pos = channelSelected(values, "pos");
  if (!online && !pos) {
    fields[channelKey("online")] = "Select at least one payment channel: Online payments and/or In-person POS.";
  }
  const ids = merchantIndustryIds(values, pickers);

  if (online) {
    const status = normaliseCheckoutStatus(values);
    if (!MERCHANT_CHECKOUT_STATUS.some((s) => s.value === status)) {
      fields["checkout-status"] = "Please say whether checkout is live, under development or not yet decided.";
    } else if (status === "live") {
      if (bool(values["checkout-same-as-website"]) && !companyWebsiteUsable(values)) {
        fields["checkout-same-as-website"] =
          "The company website is not available, so it cannot be used for checkout. Enter the checkout website or app address.";
      } else if (!checkoutSameAsWebsite(values) && !isValidUrl(effectiveCheckoutUrl(values))) {
        fields["checkout-url"] = "Please enter a valid checkout URL, or use the company website for checkout.";
      }
    }

    if (isEcommerce(ids)) {
      const platform = str(values.platform || values["merchant-platform"]);
      if (platform && isPlatformOther(platform) && !meaningful(str(values[platformOtherKey()]))) {
        fields[platformOtherKey()] = "Please specify the Other shop platform.";
      }
    }

    const gateway = str(values.gateway || values["merchant-gateway"] || values["existing-gateway"]);
    if (gateway && !str(values["gateway-keep"] || values["merchant-gateway-keep"])) {
      fields["gateway-keep"] = "Please indicate whether you must keep this gateway.";
    }
  }

  if (pos) {
    const notDecided = str(values["store-countries-status"]) === "not_yet_decided" || bool(values["store-not-yet-decided"]);
    const storeCountries =
      pickers["store-countries"] ?? pickers["physical-store-countries"] ?? [];
    if (!notDecided && !storeCountries.length) {
      fields["store-countries"] = "Select physical store countries, or mark Not yet decided.";
    }
  }

  const salesRole = str(values[salesRoleKey()]);
  if (!MERCHANT_SALES_ROLE.some((r) => r.value === salesRole)) {
    fields[salesRoleKey()] = "Please indicate whose sales you will collect payments for.";
  } else if (
    (salesRole === "marketplace" || salesRole === "both") &&
    !meaningful(str(values["sales-model-description"] || values["marketplace-model"]))
  ) {
    fields["sales-model-description"] =
      "Please briefly describe the marketplace/platform model and where sellers are based.";
  }

  const fulfilment = str(values.fulfilment || values["merchant-fulfilment"]);
  if (!MERCHANT_FULFILMENT.some((f) => f.value === fulfilment || f.label === fulfilment)) {
    fields.fulfilment = isCrmIndustry(ids)
      ? "Please select the time from payment to account credit."
      : "Please select the typical time from payment to delivery or service.";
  }
  return result(fields);
}

/* ─── MC05 markets and payment methods ──────────────────────────────────── */


export function validateMarketRows(rows: MerchantMarketRow[], fields: Record<string, string>) {
  if (!rows.length) {
    fields[marketsKey] = "Add at least one customer market (country or region).";
    return;
  }
  const countryNames = new Set(selectableMarketCountries().map((c) => c.toLowerCase()));
  const seen = new Set<string>();
  const shares: number[] = [];
  rows.forEach((row, i) => {
    const rid = row.id || String(i);
    const name = str(row.name);
    const label = name || `Market ${i + 1}`;
    if (!name) {
      fields[`${marketsKey}:${rid}:name`] = `Select a country or region for market ${i + 1}.`;
    } else if (row.kind === "region") {
      if (!marketRegionId(name)) fields[`${marketsKey}:${rid}:name`] = `${label} is not an agreed region.`;
    } else if (!countryNames.has(name.toLowerCase())) {
      fields[`${marketsKey}:${rid}:name`] =
        `${label} is excluded under the platform processing country policy and cannot be an active market.`;
    }
    const key = `${row.kind}:${name.toLowerCase()}`;
    if (name && seen.has(key)) fields[`${marketsKey}:${rid}:name`] = `${label} is listed more than once.`;
    seen.add(key);

    const raw = str(row.sharePercent);
    const share = num(raw);
    if (raw === "" || share === null || share < 0 || share > 100) {
      fields[`${marketsKey}:${rid}:share`] = `Enter a share (%) for ${label}, or 0 to leave it out.`;
    } else {
      shares.push(share);
    }
  });

  // Region effective scope (separately listed countries and blocked countries removed internally).
  for (const a of marketAllocations(rows)) {
    if (a.kind === "region" && a.countries.length === 0) {
      fields[`${marketsKey}:${a.id}:name`] =
        `${a.name} has no remaining countries after separately listed or policy-excluded countries are removed. Remove it or adjust the countries.`;
    }
    if (a.kind === "country" && a.ref === null) {
      // unrecognised code is tolerated (name list is policy-checked); no extra requirement
    }
  }

  const positive = shares.filter((s) => s > 0);
  if (!positive.length) {
    fields[`${marketsKey}:total`] = "At least one market needs a positive share.";
    return;
  }
  const total = sharesReconcile(positive, 100, MERCHANT_SHARE_TOLERANCE);
  if (!total.ok) {
    fields[`${marketsKey}:total`] = `Market shares must total 100%. Currently ${total.total}%.`;
  }
}

export function validateMethodRows(
  rows: MerchantMethodRow[],
  values: QuestionnaireValues,
  fields: Record<string, string>
) {
  if (!rows.length) {
    fields["merchant-methods"] = "Add at least one payment method.";
    return;
  }
  const shares: number[] = [];
  for (const row of rows) {
    const def = methodDef(row.id);
    if (!def) continue;
    const raw = str(row.sharePercent);
    const share = num(raw);
    if (raw === "" || share === null || share < 0 || share > 100) {
      fields[`merchant-method:${row.id}:share`] = `Enter the share (%) for ${def.label}, or 0 to leave it out.`;
      continue;
    }
    shares.push(share);
    if (share <= 0) continue; // zero-share rows create no requirements

    if (def.currencyMode === "fiat") {
      const codes = row.currencies;
      if (!codes.length) {
        fields[`merchant-method:${row.id}:currencies`] = `Select the fiat currencies for ${def.label}.`;
      } else if (codes.some((c) => !isKnownIsoCurrencyCode(c))) {
        fields[`merchant-method:${row.id}:currencies`] =
          `Use real ISO currency codes for ${def.label} (for example EUR, GBP, USD, THB).`;
      }
    }
    if (def.currencyMode === "local") {
      const local = row.local ?? [];
      if (!local.length) {
        fields[`merchant-method:${row.id}:local`] = "Add at least one local payment method with its currencies.";
      }
      local.forEach((l, i) => {
        if (!meaningful(l.name)) fields[`merchant-method:${row.id}:local:${i}:name`] = "Name the local payment method.";
        if (!l.currencies.length) {
          fields[`merchant-method:${row.id}:local:${i}:currencies`] =
            "Name the actual local currencies, for example THB, BRL or MXN.";
        } else if (l.currencies.some((c) => !isKnownIsoCurrencyCode(c))) {
          fields[`merchant-method:${row.id}:local:${i}:currencies`] =
            "Use real ISO currency codes (for example THB, BRL, MXN).";
        }
      });
    }
    if (row.id === "cards") {
      const unknown = bool(values["merchant-card-unknown"]);
      if (!unknown) {
        const vol = num(values[MERCHANT_CARD_VOLUME_EUR_KEY]);
        const count = num(values[MERCHANT_CARD_COUNT_KEY]);
        if (vol === null || !(vol > 0)) {
          fields[MERCHANT_CARD_VOLUME_EUR_KEY] = "Enter the monthly card volume in EUR equivalent, or mark Not yet known.";
        }
        if (count === null || !Number.isInteger(count) || count <= 0) {
          fields[MERCHANT_CARD_COUNT_KEY] = "Enter a whole monthly card transaction count, or mark Not yet known.";
        }
      }
    }
  }
  const positive = shares.filter((s) => s > 0);
  if (!positive.length) {
    fields["merchant-methods:total"] = "At least one payment method needs a positive share.";
    return;
  }
  const total = sharesReconcile(positive, 100, MERCHANT_SHARE_TOLERANCE);
  if (!total.ok) {
    fields["merchant-methods:total"] = `Payment-method shares must total 100%. Currently ${total.total}%.`;
  }
}

export function validateMarketsStep(values: QuestionnaireValues): MerchantValidationResult | null {
  const fields: Record<string, string> = {};
  validateMarketRows(parseMarkets(values), fields);
  validateMethodRows(parseMethodRows(values), values, fields);
  return result(fields);
}

/* ─── MC06 processing history ───────────────────────────────────────────── */

export function validateHistoryStep(values: QuestionnaireValues): MerchantValidationResult | null {
  const fields: Record<string, string> = {};
  const H = MERCHANT_HISTORY_KEYS;
  const status = str(values[H.status] || values.history);
  if (!MERCHANT_HISTORY_STATUS.some((s) => s.value === status)) {
    fields[H.status] =
      "Please indicate whether you currently accept cards, previously accepted cards, or have not started.";
    return result(fields);
  }
  if (status === "never") return result(fields); // no historical requirements for a new merchant

  const months = num(values[H.months] ?? values["history-months"] ?? values["completed-months"]);
  if (months === null || months < 0 || !Number.isInteger(months)) {
    fields[H.months] = "Enter the total number of completed processing months (0 is allowed).";
    return result(fields);
  }
  if (status === "previously" && !isValidYearMonth(str(values[H.lastMonth]))) {
    fields[H.lastMonth] = "Enter the last month in which card payments were processed (a completed month).";
    return result(fields);
  }

  const markAll = bool(values[H.unavailableAll]);
  for (const ym of applicableHistoryMonths(values)) {
    if (markAll || bool(values[chargebackUnavailableKey(ym)])) continue; // explanation is optional
    const count = num(values[chargebackCountKey(ym)]);
    const ratio = num(values[chargebackRatioKey(ym)]);
    if (count === null || !Number.isInteger(count) || count < 0) {
      fields[chargebackCountKey(ym)] =
        `Enter the chargeback count for ${formatChargebackMonthLabel(ym)}, or mark the figures unavailable.`;
    }
    if (ratio === null || ratio < 0) {
      fields[chargebackRatioKey(ym)] =
        `Enter the chargeback ratio (%) for ${formatChargebackMonthLabel(ym)}, or mark the figures unavailable.`;
    }
  }
  const available = num(values[H.availableMonths]);
  if (available !== null && (available < 0 || !Number.isInteger(available))) {
    fields[H.availableMonths] = "Enter a whole number of months of history available.";
  }
  return result(fields);
}

/* ─── MC08 settlement ───────────────────────────────────────────────────── */

export function validateSettlementStep(values: QuestionnaireValues, pickers: CountryPickers): MerchantValidationResult | null {
  const fields: Record<string, string> = {};
  const S = MERCHANT_SETTLEMENT_KEYS;

  const own = str(values[MERCHANT_OWN_BANK_KEY]);
  if (own !== "Yes" && own !== "No") {
    fields[MERCHANT_OWN_BANK_KEY] = "Please answer whether the applicant already has a bank account in its own legal name.";
  } else if (own === "No") {
    fields[MERCHANT_OWN_BANK_KEY] = MERCHANT_OWN_BANK_BLOCK;
  }

  const type = str(values[S.type] || values["settlement-type"]);
  if (!MERCHANT_SETTLEMENT_TYPE.some((t) => t.value === type)) {
    fields[S.type] = "Please select settlement type: Bank transfer, Crypto settlement, or Both.";
    return result(fields);
  }

  if (type === "both") {
    const mode = str(values[S.bothMode]);
    if (!MERCHANT_SETTLEMENT_BOTH_MODES.some((m) => m.value === mode)) {
      fields[S.bothMode] = "Please say whether both settlement methods are required or either is acceptable.";
    } else if (mode === "both_required" && str(values[S.splitRequested]) === "Yes") {
      const pct = num(values[S.fiatPercent]);
      if (pct === null || pct <= 0 || pct >= 100) {
        fields[S.fiatPercent] = "Enter the fiat settlement percentage (above 0 and below 100).";
      }
    }
  }

  if (settlementIncludesFiat(type)) {
    const currencies = activeSettlementCurrencies(values, pickers);
    if (!currencies.length) {
      fields["merchant-settle-currencies"] = "Select at least one fiat settlement currency.";
    }
    const bad = (pickers[SETTLE_OTHER_PICKER] ?? []).filter((c) => !isKnownIsoCurrencyCode(c));
    if (bad.length) fields["merchant-settle-currencies"] = `Invalid ISO currency code: ${bad.join(", ")}.`;
    for (const code of currencies) {
      const rails = receivingRailOptions(code);
      const hasRail = rails.some((r) => bool(values[receiveRailKey(r.id)])) || bool(values[receiveNotSureKey(code)]);
      if (!hasRail) {
        fields[`merchant-receive-rails:${code}`] = `Select what your ${code} account can receive, or mark Not sure.`;
      }
    }
  }

  if (settlementIncludesCrypto(type)) {
    const pairs = activeCryptoPairs(values);
    if (!pairs.length) {
      fields["merchant-crypto-pairs"] = "Add at least one crypto settlement asset and network.";
    } else {
      pairs.forEach((p, i) => {
        if (!p.asset || !p.network) {
          fields[`merchant-crypto-pair:${i}`] = "Choose both the asset and the network for each crypto settlement route.";
        }
      });
    }
    if (!["Yes", "No", "Not yet known"].includes(str(values[S.walletReady]))) {
      fields[S.walletReady] = "Please say whether the applicant has its own wallet or custodial account ready.";
    }
  }
  return result(fields);
}

/* ─── MC09 / MC10 ownership, group, EU payment agent ────────────────────── */

type CorporateShareholder = { id: string; legalName?: string; jurisdiction: string; shareholding: string };
type Ubo = {
  id: string;
  fullName?: string;
  dob?: string;
  ownership: string;
  holding?: string;
  chain?: string;
  nationalities?: string[];
  residence?: string;
};
type GoverningRole = {
  id: string;
  role?: string;
  fullName?: string;
  dob?: string;
  nationalities?: string[];
  residence?: string;
};

export const UBO_COVERAGE_TARGET = 75;

export function uboCoverage(ubos: Array<{ ownership?: string }>): number {
  return ubos.reduce((s, u) => s + (num(u.ownership) ?? 0), 0);
}

export function validateOwnershipStep(values: QuestionnaireValues, pickers: CountryPickers): MerchantValidationResult | null {
  const fields: Record<string, string> = {};
  const entityType = str(values["entity-type"]);
  const association = isAssociation(entityType);
  const privateCo = isPrivateLimitedCompany(entityType) || (!association && isMerchantEntityTypeAllowed(entityType));

  // Group information comes first on this page (MC09.1).
  const group = str(values.group);
  if (group !== "Yes" && group !== "No") fields.group = "Please indicate whether the entity is part of a group.";
  if (group === "Yes") {
    const same = str(values["group-same-institution"]);
    if (same && same !== "Yes" && same !== "No") fields["group-same-institution"] = "Please answer Yes or No.";
  }

  const ids = merchantIndustryIds(values, pickers);
  const agent = euAgentState(values, ids);
  if (agent.applicable) {
    const q = str(values[MERCHANT_EU_AGENT_KEYS.question]);
    if (q !== "Yes" && q !== "No") {
      fields[MERCHANT_EU_AGENT_KEYS.question] = "Please answer whether the applicant has an EU subsidiary that could act as payment agent.";
    } else if (q === "Yes") {
      if (!str(values[MERCHANT_EU_AGENT_KEYS.name])) {
        fields[MERCHANT_EU_AGENT_KEYS.name] = "Enter the EU subsidiary's legal name.";
      }
      const country = str(values[MERCHANT_EU_AGENT_KEYS.country]);
      if (!country) fields[MERCHANT_EU_AGENT_KEYS.country] = "Select the EU subsidiary's country.";
      else if (!EU.some((c) => c.toLowerCase() === country.toLowerCase())) {
        fields[MERCHANT_EU_AGENT_KEYS.country] = "The subsidiary country must be an EU member state.";
      }
    }
  }

  if (privateCo && !association) {
    const corporate = str(values.corporate);
    let corpTotal = 0;
    if (corporate !== "Yes" && corporate !== "No") {
      fields.corporate = "Please indicate whether any shareholders are legal entities.";
    }
    if (corporate === "Yes") {
      const corps = parseJsonList<CorporateShareholder>(values[MERCHANT_UBO_KEYS.corporateShareholders] || values["co-corporate-shareholders"]);
      if (!corps.length) {
        fields[MERCHANT_UBO_KEYS.corporateShareholders] = "Add at least one legal-entity shareholder, or answer No.";
      }
      for (const row of corps) {
        if (!meaningful(str(row.legalName))) fields[`merchant-corp-${row.id}-name`] = "Enter the shareholder's legal name.";
        if (!str(row.jurisdiction)) fields[`merchant-corp-${row.id}-jurisdiction`] = "Select the shareholder's incorporation country.";
        const pct = num(row.shareholding);
        if (pct === null || pct <= 0 || pct > 100) {
          fields[`merchant-corp-${row.id}-pct`] = "Shareholding in the applicant company (%) must be above 0 and up to 100.";
        } else {
          corpTotal += pct;
        }
      }
      if (corpTotal > 100) {
        fields[MERCHANT_UBO_KEYS.corporateShareholders] = "Entity shareholdings cannot exceed 100% in total.";
      }
    }

    const ubos = parseJsonList<Ubo>(values[MERCHANT_UBO_KEYS.ubos] || values["co-ubos"]);
    if (!ubos.length) fields[MERCHANT_UBO_KEYS.ubos] = "Add at least one natural-person beneficial owner.";
    let directTotal = 0;
    for (const ubo of ubos) {
      if (!meaningful(str(ubo.fullName))) fields[`merchant-ubo-${ubo.id}-name`] = "Enter the beneficial owner's full name.";
      if (!isPastDate(str(ubo.dob))) fields[`merchant-ubo-${ubo.id}-dob`] = "Enter a valid date of birth.";
      const pct = num(ubo.ownership);
      if (pct === null || pct <= 0 || pct > 100) {
        fields[`merchant-ubo-${ubo.id}-pct`] = "Effective beneficial ownership of the applicant (%) must be above 0 and up to 100.";
      } else if (str(ubo.holding) !== "Indirectly") {
        directTotal += pct;
      }
      if (str(ubo.holding) !== "Directly" && str(ubo.holding) !== "Indirectly") {
        fields[`merchant-ubo-${ubo.id}-holding`] = "Choose Directly or Indirectly.";
      }
      const nats = ubo.nationalities?.length ?? pickers[`merchant-ubo-nat-${ubo.id}`]?.length ?? 0;
      if (!nats) fields[`merchant-ubo-${ubo.id}-nat`] = "Select nationality or nationalities.";
      if (!str(ubo.residence) && !str(values[`merchant-ubo-res-${ubo.id}`])) {
        fields[`merchant-ubo-${ubo.id}-res`] = "Select country of residence.";
      }
    }
    const coverage = uboCoverage(ubos);
    if (coverage > 100) fields[MERCHANT_UBO_KEYS.ubos] = "Beneficial ownership percentages cannot exceed 100% in total.";
    // Direct natural-person holdings and entity shareholders sit on the same 100%: do not double count intermediaries.
    if (directTotal + corpTotal > 100 + 1e-9) {
      fields[MERCHANT_UBO_KEYS.ubos] = "Direct holdings and entity shareholdings cannot exceed 100% together.";
    }
    if (coverage < UBO_COVERAGE_TARGET && !meaningful(str(values["ownership-clarification"]))) {
      fields["ownership-clarification"] =
        `Beneficial ownership coverage is below ${UBO_COVERAGE_TARGET}%. Describe the unconfirmed structure for SOPHIMA review, or add further owners.`;
    }
  }

  if (association) {
    const roles = parseJsonList<GoverningRole>(values[MERCHANT_UBO_KEYS.roles]);
    if (!roles.length) {
      fields[MERCHANT_UBO_KEYS.roles] = "Add the natural persons with ultimate control and their roles.";
    }
    for (const role of roles) {
      if (!meaningful(str(role.role))) fields[`merchant-role-${role.id}-role`] = "Enter the role.";
      if (!meaningful(str(role.fullName))) fields[`merchant-role-${role.id}-name`] = "Enter the full name.";
      if (!isPastDate(str(role.dob))) fields[`merchant-role-${role.id}-dob`] = "Enter a valid date of birth.";
      const nats = role.nationalities?.length ?? pickers[`merchant-role-nat-${role.id}`]?.length ?? 0;
      if (!nats) fields[`merchant-role-${role.id}-nat`] = "Select nationality or nationalities.";
      if (!str(role.residence) && !str(values[`merchant-role-res-${role.id}`])) {
        fields[`merchant-role-${role.id}-res`] = "Select country of residence.";
      }
    }
  }
  return result(fields);
}

/* ─── dispatch ──────────────────────────────────────────────────────────── */

export function validateMerchantFields(
  step: number,
  values: QuestionnaireValues,
  pickers: CountryPickers
): MerchantValidationResult | null {
  switch (step) {
    case 61:
      return validateQuickCheck(values, pickers);
    case 62:
      return validateContactStep(values);
    case 63:
      return validateEntityStep(values);
    case 2:
      return validateBusinessStep(values, pickers);
    case 7:
      return validatePaymentChannelsStep(values, pickers);
    case 8:
      return validateMarketsStep(values);
    case 9:
      return validateHistoryStep(values);
    case 11:
      return validateSettlementStep(values, pickers);
    case 4:
      return validateOwnershipStep(values, pickers);
    default:
      // 1 (selector) is validated by the wizard; 3, 5 and 10 are retired (MC07).
      return null;
  }
}

export function validateMerchantStep(step: number, values: QuestionnaireValues, pickers: CountryPickers): string | null {
  return validateMerchantFields(step, values, pickers)?.message ?? null;
}

/** Pages validated in the full questionnaire (Quick Check is advisory and re-uses the same answers). */
const ACTIVE_FULL_PAGES = [62, 63, 2, 7, 8, 9, 11, 4] as const;

/** MC11.3: every active page is re-validated before screening, including on the server. */
export function validateMerchantAll(
  values: QuestionnaireValues,
  pickers: CountryPickers
): { step: number; result: MerchantValidationResult } | null {
  for (const step of ACTIVE_FULL_PAGES) {
    const r = validateMerchantFields(step, values, pickers);
    if (r) return { step, result: r };
  }
  return null;
}

/** Export for UI hints. */
export { industryLabelsFor, isIncorporatedInEu, merchantCapacity, merchantNeedsAuthorityRoute, settlementSplit };
