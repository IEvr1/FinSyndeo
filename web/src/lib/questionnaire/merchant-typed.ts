/**
 * Doc 03 typed-record builder for Merchant acquiring (MC01–MC13).
 * Emits only ACTIVE answers: hidden branches, retired pages (pricing, onboarding preferences, future methods),
 * zero-share markets/methods and deactivated settlement fields contribute no matching requirements.
 */

import { industryLabel } from "@/lib/catalogues/industries";
import { PAYMENT_ROUTES } from "@/lib/provider-apply/config";
import {
  MERCHANT_CARD_COUNT_KEY,
  MERCHANT_CARD_VOLUME_EUR_KEY,
  MERCHANT_CONTACT_KEYS,
  MERCHANT_EU_AGENT_KEYS,
  MERCHANT_HISTORY_KEYS,
  MERCHANT_OWN_BANK_KEY,
  MERCHANT_QC_KEYS,
  MERCHANT_QC_PICKER,
  MERCHANT_SETTLEMENT_KEYS,
  MERCHANT_UBO_KEYS,
  chargebackCountKey,
  chargebackRatioKey,
  chargebackUnavailableKey,
  deriveAverage,
  parseMethodRows,
  receiveNotSureKey,
  receiveRailKey,
} from "./merchant-config";
import {
  activeCryptoPairs,
  activeSettlementCurrencies,
  allocationsFromValues,
  applicableHistoryMonths,
  bool,
  capacityLabelForDocument,
  checkoutSameAsWebsite,
  companyWebsiteUsable,
  effectiveCheckoutUrl,
  euAgentState,
  isCrmIndustry,
  isEcommerce,
  licenceState,
  merchantIndustryIds,
  methodCurrencies,
  normaliseCheckoutStatus,
  num,
  parseJsonList,
  receivingRailOptions,
  settlementSplit,
  str,
  websiteStatusOf,
  authorityFingerprint,
  merchantNeedsAuthorityRoute,
  exclusionEntriesFromPickers,
} from "./merchant-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

type Req = (key: string, value: unknown, level?: "essential" | "preferred") => unknown;
type Helpers = {
  cap: (family: string, labels: string[]) => unknown;
  curr: (scope: string, codes: string[], other?: string) => unknown;
  req: Req;
};

type Ubo = {
  id: string;
  fullName?: string;
  dob?: string;
  ownership?: string;
  holding?: string;
  chain?: string;
  nationalities?: string[];
  residence?: string;
};

function ubosFrom(values: QuestionnaireValues, pickers: CountryPickers) {
  return parseJsonList<Ubo>(values[MERCHANT_UBO_KEYS.ubos] || values["co-ubos"]).map((u) => ({
    id: u.id,
    name: str(u.fullName),
    dateOfBirth: str(u.dob) || null,
    ownershipPct: num(u.ownership),
    holding: str(u.holding) || null,
    chain: str(u.holding) === "Indirectly" ? str(u.chain) || null : null,
    nationalities: pickers[`merchant-ubo-nat-${u.id}`] ?? u.nationalities ?? [],
    residence: str(u.residence) || str(values[`merchant-ubo-res-${u.id}`]) || null,
  }));
}

export function applyMerchant(
  base: Record<string, unknown>,
  values: QuestionnaireValues,
  pickers: CountryPickers,
  h: Helpers
) {
  const ids = merchantIndustryIds(values, pickers);
  const lic = licenceState(values, ids);
  const online = bool(values["merchant-channel:online"]) || bool(values.online);
  const pos = bool(values["merchant-channel:pos"]) || bool(values.pos);
  const labels: string[] = [];
  if (online) labels.push("Online card payments");
  if (pos) labels.push("In-person card payments / POS");

  const markets = allocationsFromValues(values);
  const methods = parseMethodRows(values).filter((m) => (num(m.sharePercent) ?? 0) > 0);
  const procCurrencies = methodCurrencies(methods);
  const cardRow = methods.find((m) => m.id === "cards");

  const settleType = str(values[MERCHANT_SETTLEMENT_KEYS.type] || values["settlement-type"]);
  const fiatCurrencies = activeSettlementCurrencies(values, pickers);
  const rails = fiatCurrencies.map((code) => {
    const options = receivingRailOptions(code);
    const selected = options.filter((r) => bool(values[receiveRailKey(r.id)])).map((r) => r.id);
    const notSure = bool(values[receiveNotSureKey(code)]);
    return { currency: code, rails: notSure ? [] : selected, notSure };
  });
  const pairs = activeCryptoPairs(values).filter((p) => p.asset && p.network);
  const split = settlementSplit(values);

  // MC08: the own-bank answer is a gate. A "No" never produces a releasable assessment.
  const ownBank = str(values[MERCHANT_OWN_BANK_KEY]);

  const cardVolume = bool(values["merchant-card-unknown"]) ? null : num(values[MERCHANT_CARD_VOLUME_EUR_KEY]);
  const cardCount = bool(values["merchant-card-unknown"]) ? null : num(values[MERCHANT_CARD_COUNT_KEY]);

  // History: only applicable months, unavailable vs zero kept distinct.
  const status = str(values[MERCHANT_HISTORY_KEYS.status] || values.history);
  const historyMonths = status === "never" ? 0 : num(values[MERCHANT_HISTORY_KEYS.months]);
  const markAll = bool(values[MERCHANT_HISTORY_KEYS.unavailableAll]);
  const chargebacks =
    status === "currently" || status === "previously"
      ? applicableHistoryMonths(values).map((ym) => {
          const unavailable = markAll || bool(values[chargebackUnavailableKey(ym)]);
          return {
            month: ym,
            unavailable,
            count: unavailable ? null : num(values[chargebackCountKey(ym)]),
            ratioPercent: unavailable ? null : num(values[chargebackRatioKey(ym)]),
          };
        })
      : [];

  const agent = euAgentState(values, ids);
  const agentYes = agent.applicable && str(values[MERCHANT_EU_AGENT_KEYS.question]) === "Yes";
  const agentInclude = agentYes && bool(values[MERCHANT_EU_AGENT_KEYS.include]);

  const crm = isCrmIndustry(ids) ? str(values["merchant-crm-system"]) : "";
  const gateway = online ? str(values.gateway || values["merchant-gateway"] || values["existing-gateway"]) : "";
  const gatewayKeep = gateway ? str(values["gateway-keep"] || values["merchant-gateway-keep"]) : "";

  (base.requirements as Record<string, unknown>).merchant = {
    capabilities: h.cap("merchant", labels),
    channels: { online, pos },
    // Fixed route requirements (MC07.3): remote onboarding in English, matched against provider capability data.
    fixedRequirements: { onboarding: "remote", language: "English" },
    salesModel: str(values["sales-role"]),
    salesModelDescription: ["marketplace", "both"].includes(str(values["sales-role"]))
      ? str(values["sales-model-description"]) || null
      : null,
    // MC05: customer markets and payment-method shares are independent business-wide allocations.
    markets: markets.map((m) => ({
      kind: m.kind,
      name: m.name,
      ref: m.ref,
      sharePercent: m.share,
      countries: m.countries,
    })),
    cardCountries: markets.filter((m) => m.kind === "country").map((m) => m.name),
    paymentMethods: methods.map((m) => ({
      id: m.id,
      sharePercent: num(m.sharePercent),
      currencies: m.id === "crypto" || m.id === "local_a2a" ? [] : m.currencies,
      local:
        m.id === "local_a2a"
          ? (m.local ?? []).map((l) => ({ name: l.name, currencies: l.currencies }))
          : null,
    })),
    chargeCurrencies: h.curr("merchant.charge", procCurrencies, ""),
    // Card volume/count apply only to card requirements (MC13.4). An average is an estimate only.
    cards: cardRow
      ? {
          monthlyVolumeEur: cardVolume,
          monthlyCount: cardCount,
          unknown: bool(values["merchant-card-unknown"]),
          averageEstimateEur: deriveAverage(cardVolume ?? undefined, cardCount ?? undefined),
        }
      : null,
    settlementType: settleType,
    settlementCurrencies: h.curr("merchant.settlement", fiatCurrencies, ""),
    settlement: {
      ownBankAccount: ownBank === "Yes" ? true : ownBank === "No" ? false : null,
      ownAccountOnly: true,
      fiat: settleType === "bank" || settleType === "both" ? { currencies: fiatCurrencies, receiving: rails } : null,
      crypto:
        settleType === "crypto" || settleType === "both"
          ? {
              pairs: pairs.map((p) => ({ asset: p.asset, network: p.network })),
              walletReady: str(values[MERCHANT_SETTLEMENT_KEYS.walletReady]) || null,
            }
          : null,
      mode: settleType === "both" ? str(values[MERCHANT_SETTLEMENT_KEYS.bothMode]) || null : null,
      split,
      // Banking is a separate application (G01); never part of this assessment.
      requestedBank: false,
    },
    historyStatus: status,
    historyMonths,
    historyLastMonth: status === "previously" ? str(values[MERCHANT_HISTORY_KEYS.lastMonth]) || null : null,
    historyAvailableMonths: num(values[MERCHANT_HISTORY_KEYS.availableMonths]),
    chargebacks,
    fraudRatioPercent: num(values["merchant-fraud"] ?? values["fraud-ratio"]),
    fraudMonth: str(values[MERCHANT_HISTORY_KEYS.fraudMonth]) || null,
    currentProvider: str(values["merchant-current-provider"] ?? values["current-provider"]) || null,
    statementAvailability: str(values["merchant-statement-availability"]) || null,
    pci: str(values["merchant-pci"]) || null,
    // Channel-specific fields exist only while their channel is selected (MC04.1).
    online: online
      ? {
          checkoutStatus: normaliseCheckoutStatus(values) || null,
          checkoutUrl: effectiveCheckoutUrl(values) || null,
          usesCompanyWebsite: checkoutSameAsWebsite(values),
          platform: isEcommerce(ids) ? str(values.platform || values["merchant-platform"]) || null : null,
          platformOther: isEcommerce(ids) ? str(values["merchant-platform-other"]) || null : null,
          crmSystem: crm || null, // optional, never an essential compatibility requirement
        }
      : null,
    pos: pos
      ? {
          storeCountries: pickers["store-countries"] ?? pickers["physical-store-countries"] ?? [],
          countriesNotDecided:
            str(values["store-countries-status"]) === "not_yet_decided" || bool(values["store-not-yet-decided"]),
          locations: num(values["store-locations"] ?? values["pos-locations"]),
          terminals: num(values["pos-terminals"] ?? values["store-terminals"]),
          terminalPreference: str(values["terminal-preference"]) || null,
        }
      : null,
    gateway: gateway || null,
    gatewayKeep: gatewayKeep || null,
    gatewayLevel: gatewayKeep === "must_keep" ? "essential" : gatewayKeep === "good_to_have" ? "preferred" : "not_required",
    platform: isEcommerce(ids) ? str(values.platform || values["merchant-platform"]) : "",
    fulfilment: str(values.fulfilment || values["merchant-fulfilment"]),
    // MC10: only an explicit Yes plus inclusion opt-in adds the subsidiary assessment request.
    euPaymentAgent: agent.applicable
      ? {
          answer: str(values[MERCHANT_EU_AGENT_KEYS.question]) || null,
          subsidiaryName: agentYes ? str(values[MERCHANT_EU_AGENT_KEYS.name]) || null : null,
          subsidiaryCountry: agentYes ? str(values[MERCHANT_EU_AGENT_KEYS.country]) || null : null,
          includeInAssessment: agentInclude,
          needsLicenceClarification: agent.needsLicenceClarification,
        }
      : null,
    // Retired pages (MC07): never exported as active requirements.
    targetRate: null,
    futureMethods: [],
  };

  // Business block: all selected industries are preserved (G08).
  const business = base.business as Record<string, unknown> | null;
  if (business) {
    business.industries = ids;
    business.industryLabels = ids.map(industryLabel);
    business.industry = ids.length ? industryLabel(ids[0]) : "";
    business.otherIndustry = "";
    business.website = companyWebsiteUsable(values) ? str(values.website) : null;
    business.websiteStatus = websiteStatusOf(values) || null;
    business.permissionRequired = lic.needsDetails || (lic.mode === "conditional" && str(values.licence) === "Yes");
    business.permissions = lic.needsDetails
      ? [
          {
            name: str(values["licence-name"]),
            reference: str(values["licence-number"]),
            regulator: str(values["licence-authority"]),
            jurisdiction: str(values["licence-jurisdiction"]),
            holder: bool(values["licence-holder-different"]) ? str(values["licence-holder"]) || null : null,
            verified: false, // a stated licence is never treated as verified from the website or declaration
          },
        ]
      : [];
    business.licenceClarification = lic.clarification;
    business.euAgent = null;
    business.extraction = str(values[MERCHANT_QC_KEYS.extractMeta]) || null;
  }

  // Applicant identity (MC01) and ownership/group (MC09).
  const applicant = base.applicant as Record<string, unknown>;
  applicant.incorporationDate = str(values["incorporation-date"]) || null;
  const corps = values.corporate === "Yes"
    ? parseJsonList<{ id: string; legalName?: string; jurisdiction?: string; shareholding?: string }>(
        values[MERCHANT_UBO_KEYS.corporateShareholders] || values["co-corporate-shareholders"]
      ).map((c) => ({
        legalName: str(c.legalName) || null,
        jurisdiction: str(c.jurisdiction) || null,
        shareholdingPct: num(c.shareholding),
      }))
    : [];
  const association = /^association$/i.test(str(values["entity-type"]));
  const owners = association ? [] : ubosFrom(values, pickers);
  applicant.shareholders = association ? [] : corps;
  applicant.persons = association
    ? parseJsonList<{
        id: string;
        role?: string;
        fullName?: string;
        dob?: string;
        nationalities?: string[];
        residence?: string;
      }>(values[MERCHANT_UBO_KEYS.roles]).map((r, i) => ({
        id: `control-${i + 1}`,
        roles: ["control_person"],
        controlRole: str(r.role) || null,
        name: str(r.fullName),
        dateOfBirth: str(r.dob) || null,
        nationalities: pickers[`merchant-role-nat-${r.id}`] ?? r.nationalities ?? [],
        residence: str(r.residence) || str(values[`merchant-role-res-${r.id}`]) || null,
      }))
    : owners.map((o, i) => ({ ...o, id: `ubo-${i + 1}`, roles: ["beneficial_owner"] }));
  const groupYes = str(values.group) === "Yes";
  applicant.group = {
    member: groupYes,
    name: groupYes ? str(values["group-name"]) || null : null,
    sameInstitution: groupYes ? str(values["group-same-institution"]) || null : null,
    holdingSubsidiaries: str(values["merchant-holding-subsidiaries"]) || null,
    structure: str(values["merchant-group-structure"]) || null,
  };
  (base.requirements as Record<string, Record<string, unknown>>).merchant.ownershipClarification =
    str(values["ownership-clarification"]) || null;

  // MC02: contact and authority use the normalised capacity so the visible and validated values agree.
  const context = base.context as Record<string, unknown>;
  context.contact = {
    name: str(values[MERCHANT_CONTACT_KEYS.name]),
    email: str(values[MERCHANT_CONTACT_KEYS.email]),
    capacity: capacityLabelForDocument(values),
    authority: merchantNeedsAuthorityRoute(values)
      ? str(values[MERCHANT_CONTACT_KEYS.authorityStatus]) === "accepted"
      : values[MERCHANT_CONTACT_KEYS.declaration] === true,
    signatory: merchantNeedsAuthorityRoute(values)
      ? {
          name: str(values[MERCHANT_CONTACT_KEYS.signatoryName]),
          email: str(values[MERCHANT_CONTACT_KEYS.signatoryEmail]),
        }
      : null,
    authorityFingerprint: authorityFingerprint(values),
    privacyAcknowledged: values[MERCHANT_CONTACT_KEYS.privacyAck] === true,
  };

  // Search scope, exclusions (locked at first Check results) and Quick Check provenance travel with the record.
  base.searchScope = {
    types: pickers[MERCHANT_QC_PICKER.scopeTypes] ?? [],
    countries: pickers[MERCHANT_QC_PICKER.scopeCountries] ?? [],
  };
  base.exclusions = exclusionEntriesFromPickers(pickers);
  base.quickCheck = {
    mode: str(values[MERCHANT_QC_KEYS.mode]) || "manual",
    runAt: str(values[MERCHANT_QC_KEYS.runAt]) || null,
    savedAt: str(values[MERCHANT_QC_KEYS.savedAt]) || null,
    overallMonthlyVolumeBand: str(values[MERCHANT_QC_KEYS.volume]) || null, // overall estimate only, never prefilled into cards
    notifyFutureProviders: bool(values[MERCHANT_QC_KEYS.notify]),
  };
}

/**
 * MC09.6 / MC11.7: parties prepared for manual SOPHIMA review. Provenance, relationship and uncertainty are kept;
 * no automated screening is performed. Directors come from reliable public sources elsewhere (no director questions).
 */
export function merchantReviewParties(
  values: QuestionnaireValues,
  pickers: CountryPickers
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const association = /^association$/i.test(str(values["entity-type"]));
  const at = new Date().toISOString();
  if (!association) {
    for (const o of ubosFrom(values, pickers)) {
      out.push({
        id: `ubo-${o.id}`,
        kind: "individual",
        name: o.name,
        roles: ["beneficial_owner"],
        country: o.residence,
        relationship: o.holding ? `${o.holding} beneficial owner (${o.ownershipPct ?? "?"}%)` : "beneficial owner",
        source: "declared",
        recordedAt: at,
      });
    }
    if (values.corporate === "Yes") {
      for (const c of parseJsonList<{ legalName?: string; jurisdiction?: string; shareholding?: string }>(
        values[MERCHANT_UBO_KEYS.corporateShareholders] || values["co-corporate-shareholders"]
      )) {
        out.push({
          id: `shareholder-${str(c.legalName)}`,
          kind: "entity",
          name: str(c.legalName),
          roles: ["entity_shareholder"],
          country: str(c.jurisdiction),
          relationship: `entity shareholder (${c.shareholding ?? "?"}%)`,
          source: "declared",
          recordedAt: at,
        });
      }
    }
  } else {
    for (const r of parseJsonList<{ id: string; role?: string; fullName?: string; residence?: string }>(
      values[MERCHANT_UBO_KEYS.roles]
    )) {
      out.push({
        id: `control-${r.id}`,
        kind: "individual",
        name: str(r.fullName),
        roles: ["control_person"],
        country: str(r.residence),
        relationship: str(r.role) || "control person",
        source: "declared",
        recordedAt: at,
      });
    }
  }
  const ids = merchantIndustryIds(values, pickers);
  const agent = euAgentState(values, ids);
  if (
    agent.applicable &&
    str(values[MERCHANT_EU_AGENT_KEYS.question]) === "Yes" &&
    bool(values[MERCHANT_EU_AGENT_KEYS.include])
  ) {
    // Kept separate from the parent: identity, licences, authority and screening need their own confirmation.
    out.push({
      id: "eu-subsidiary",
      kind: "entity",
      name: str(values[MERCHANT_EU_AGENT_KEYS.name]),
      roles: ["eu_payment_agent_subsidiary"],
      country: str(values[MERCHANT_EU_AGENT_KEYS.country]),
      relationship: "EU subsidiary proposed as payment agent for the parent",
      source: "declared",
      requiresSeparateConfirmation: true,
      recordedAt: at,
    });
  }
  return out;
}

export { PAYMENT_ROUTES };
