/**
 * Doc 06 typed-record builder for Legal Entity Digital / Crypto Wallet (CW01–CW11).
 *
 * Emits only ACTIVE answers: crypto-only use creates no fiat requirement, a deselected fiat operation deactivates its
 * currencies, rails and estimates, other ownership structures never leak stale fields, and no credentials, seed
 * phrases, private keys, wallet addresses or card details exist in the record. Fiat currencies are kept per operation
 * (a currency supported for buying does not imply the same currency for conversion, deposits, withdrawals or balances).
 * Receive and send, custody and self-custody, own funds and client funds stay separate capabilities.
 */

import { industryLabel } from "@/lib/catalogues/industries";
import {
  CRYPTO_CONTACT_KEYS,
  CRYPTO_FIAT_OPERATIONS,
  CRYPTO_FUNDING_KEYS,
  CRYPTO_ACTIVITY_KEYS,
  CRYPTO_OWNERSHIP_KEYS,
  CRYPTO_QC_KEYS,
  CRYPTO_QC_PICKER,
  CRYPTO_SERVICES,
  CRYPTO_TRUST_KEYS,
  CRYPTO_WALLET_KEYS,
  canonicalCryptoEntityType,
  cryptoFiatOperationLabel,
  cryptoServiceLabel,
} from "./crypto-config";
import {
  activeAssets,
  activeEntityHolders,
  activeFiatDetails,
  activeFiatOperations,
  activeFundingSources,
  activeKeyControl,
  activeOwnBankAccount,
  activePersons,
  activeRoles,
  apiRequested,
  assetNetworkPairs,
  bool,
  clientFundsActive,
  corridorClarificationNeeded,
  corridorsApply,
  cryptoBranch,
  cryptoCapacityLabel,
  cryptoForm,
  cryptoIndustryIds,
  cryptoLicenceState,
  cryptoOnly,
  cryptoWebsiteStatus,
  cryptoWebsiteUsable,
  custodyActive,
  exclusionEntries,
  fundingSelected,
  fundsOwnerActive,
  groupMember,
  incomingSelection,
  isOfficerCapacity,
  levelOf,
  listedPlc,
  multiBalanceRequested,
  multiUserRequested,
  num,
  operationActivities,
  outgoingSelection,
  ownershipCoverage,
  percentagesApply,
  personNationalities,
  qcFiatSuggestion,
  receiveOwnWallet,
  receiveThirdParty,
  segregatedRequested,
  selectedServices,
  sendOwnWallet,
  sendThirdParty,
  splitRegionSelection,
  str,
  thirdPartyPurposeApplies,
  isTrustForm,
} from "./crypto-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

type Req = (key: string, value: unknown, level?: "essential" | "preferred") => unknown;
type Helpers = { cap?: (family: string, labels: string[]) => unknown; req: Req };

export const CRYPTO_TYPED_VERSION = "CW-2026-11-19";

/** The currently active crypto-wallet facts (also used by Quick Check, DOCX and Review). */
export function applyCrypto(base: Record<string, unknown>, values: QuestionnaireValues, pickers: CountryPickers, h: Helpers) {
  const entityType = canonicalCryptoEntityType(str(values["entity-type"])) || str(values["entity-type"]);
  const form = cryptoForm(values);
  const branch = cryptoBranch(values);
  const pct = percentagesApply(values);
  const ids = cryptoIndustryIds(values, pickers);
  const lic = cryptoLicenceState(values, ids);
  const websiteUsable = cryptoWebsiteUsable(values);
  const trust = isTrustForm(values);

  // ── applicant ───────────────────────────────────────────────────────────
  const applicant = base.applicant as Record<string, unknown>;
  applicant.entityType = entityType;
  applicant.legalFormId = form || null;
  applicant.incorporationDate = str(values["incorporation-date"]) || null;
  applicant.registration = bool(values["registration-notissued"]) || trust ? null : str(values.registration) || null;
  applicant.trust = trust
    ? {
        name: str(values["company-name"]),
        establishedCountry: str(values.incorporation) || null,
        establishedDate: str(values["incorporation-date"]) || null,
        governingLaw: str(values[CRYPTO_TRUST_KEYS.law]) || null,
        identifier: bool(values[CRYPTO_TRUST_KEYS.noIdentifier]) ? null : str(values[CRYPTO_TRUST_KEYS.identifier]) || null,
        noIdentifierReason: bool(values[CRYPTO_TRUST_KEYS.noIdentifier]) ? str(values[CRYPTO_TRUST_KEYS.noIdentifierReason]) || null : null,
      }
    : null;
  applicant.group = {
    member: groupMember(values),
    // The optional group name is conditional on "part of a group".
    name: groupMember(values) ? str(values["group-name"]) || null : null,
    sameInstitution: null,
  };
  const persons = activePersons(values);
  applicant.persons = persons.map((p, i) => ({
    id: `person-${i + 1}`,
    name: str(p.fullName),
    dateOfBirth: str(p.dob) || null,
    roles: [pct ? "beneficial_owner" : "control_person"],
    ownershipPct: pct ? num(p.ownership) : null,
    holding: str(p.holding) || null,
    chain: str(p.holding) === "Indirectly" ? str(p.chain) || null : null,
    basisOfControl: pct ? null : str(p.basis) || null,
    nationalities: personNationalities(p, pickers),
    residence: str(p.residence) || null,
  }));
  applicant.shareholders = activeEntityHolders(values).map((e) => ({
    legalName: str(e.legalName),
    jurisdiction: str(e.jurisdiction) || null,
    interestPct: pct ? num(e.interest) : null,
    lookThrough: str(e.lookThrough) || null,
  }));
  const roles = activeRoles(values).map((r, i) => ({
    id: `role-${i + 1}`,
    role: str(r.role),
    holderKind: str(r.holderKind) || (str(r.classDescription) ? "class" : null),
    name: str(r.fullName) || null,
    dateOfBirth: str(r.dob) || null,
    nationalities: personNationalities(r, pickers, "cw-role-nat"),
    residence: str(r.residence) || null,
    classDescription: str(r.classDescription) || null,
    entity: str(r.holderKind) === "entity" ? { name: str(r.entityName), jurisdiction: str(r.entityJurisdiction) || null } : null,
    // An entity-held role is never the ultimate natural person; the natural persons behind it are recorded here.
    naturalPersonsBehind: str(r.holderKind) === "entity" ? str(r.behind) || null : null,
    behindExplanation: str(r.holderKind) === "entity" ? str(r.behindExplanation) || null : null,
  }));
  applicant.roles = roles;

  // ── business ────────────────────────────────────────────────────────────
  const business = base.business as Record<string, unknown>;
  business.industries = ids;
  business.industryLabels = ids.map(industryLabel);
  business.industry = ids.length ? industryLabel(ids[0]) : "";
  business.otherIndustry = "";
  business.activity = str(values.activity);
  business.website = websiteUsable ? str(values.website) : null;
  business.websiteStatus = cryptoWebsiteStatus(values) || null;
  business.permissionRequired = lic.mode === "required" || (lic.mode === "conditional" && lic.status === "authorised");
  business.licenceStatus = lic.asks ? lic.status || null : null;
  business.licenceClarification = lic.unclear;
  // A pending authorisation is carried as pending; it is never an active licence and a website/self-declaration is
  // never official verification.
  business.permissions = lic.needsDetails
    ? [
        {
          name: str(values["licence-name"]),
          reference: str(values["licence-number"]) || null,
          regulator: str(values["licence-authority"]),
          jurisdiction: str(values["licence-jurisdiction"]),
          holder: bool(values["licence-holder-different"]) ? str(values["licence-holder"]) || null : null,
          status: lic.pending ? "pending" : "authorised",
          verified: false,
        },
      ]
    : [];
  const offices = str(values.offices || values["office-status"]);
  business.office = offices;
  business.employees = str(values.employees);
  business.euAgent = null;

  // ── contact and authority ───────────────────────────────────────────────
  const officer = isOfficerCapacity(values);
  const K = CRYPTO_CONTACT_KEYS;
  (base.context as Record<string, unknown>).contact = {
    name: str(values[K.name]),
    email: str(values[K.email]),
    capacity: cryptoCapacityLabel(values),
    authority: officer ? values[K.declaration] === true : str(values[K.authorityStatus]) === "accepted",
    signatory: !officer && str(values[K.signatoryName]) ? { name: str(values[K.signatoryName]), email: str(values[K.signatoryEmail]) } : null,
  };

  // ── wallet requirements ─────────────────────────────────────────────────
  const services = selectedServices(values);
  const W = CRYPTO_WALLET_KEYS;
  const keyControl = activeKeyControl(values);
  const fiat = activeFiatDetails(values);
  const crypto = {
    cwVersion: CRYPTO_TYPED_VERSION,
    services: services.map((id) => ({ id, label: cryptoServiceLabel(id) })),
    // Each selected service is its own essential capability; custody and self-custody, receive and send, buying and
    // converting never imply each other.
    capabilities: services.map((id) => {
      const cap = CRYPTO_SERVICES.find((s) => s.id === id)?.capability ?? id;
      return h.req(`crypto.capability.${cap}`, cap, "essential");
    }),
    custody: custodyActive(values)
      ? {
          keyControl: keyControl || null,
          keyControlEssential: keyControl === "provider_managed" || keyControl === "self_custody",
          segregated: segregatedRequested(values) ? { requested: true, level: levelOf(values[W.segregatedLevel]) } : { requested: false, level: null },
          multiUser: multiUserRequested(values) ? { requested: true, level: levelOf(values[W.multiUserLevel]) } : { requested: false, level: null },
          api: apiRequested(values) ? { requested: true, level: levelOf(values[W.apiLevel]) } : { requested: false, level: null },
        }
      : null,
    fundsOwner: fundsOwnerActive(values) || null,
    clientFunds: clientFundsActive(values),
    clientFundsExplanation: clientFundsActive(values) ? str(values[W.clientFundsExplanation]) || null : null,
    // Receive and send are separate: a receive permission never satisfies send.
    receive: services.includes("receive")
      ? { ownSelfHosted: receiveOwnWallet(values), thirdParties: receiveThirdParty(values) }
      : null,
    send: services.includes("send") ? { ownSelfHosted: sendOwnWallet(values), thirdParties: sendThirdParty(values) } : null,
    thirdPartyPurpose: thirdPartyPurposeApplies(values) ? str(values[W.thirdPartyPurpose]) || null : null,

    // CW05: crypto-only use hides every fiat field and creates no fiat requirement. There are no conversion pairs.
    cryptoOnly: cryptoOnly(values),
    fiat: {
      operations: fiat.map((o) => ({
        op: o.op,
        label: cryptoFiatOperationLabel(o.op),
        currencies: o.currencies.map((c) => ({ code: c.code, rails: c.rails })),
      })),
      multiBalance: multiBalanceRequested(values),
    },
    // One requirement per operation + currency so EUR purchase support never implies EUR conversion/deposit/etc.
    currencies: fiat.flatMap((o) => o.currencies.map((c) => h.req(`crypto.fiat.${o.op}.currency.${c.code}`, c.code, "essential"))),
    quickCheckFiatSuggestion: cryptoOnly(values) ? [] : qcFiatSuggestion(pickers),

    // CW05.1 optional assets and networks. Blank details stay unknown and never become requirements by themselves.
    assetsProvided: activeAssets(values).length > 0,
    assets: activeAssets(values).map((a) => ({ asset: a.asset, networks: a.networks, other: a.other, reference: a.reference ?? null })),
    assetNetworkPairs: assetNetworkPairs(values),

    // CW06.1 expected activity: each measured operation stays distinct, no aggregate limits.
    activity: {
      initialBalanceEur: custodyActive(values) && !bool(values[CRYPTO_ACTIVITY_KEYS.initialBalanceUnknown]) ? num(values[CRYPTO_ACTIVITY_KEYS.initialBalance]) : null,
      initialBalanceUnknown: custodyActive(values) ? bool(values[CRYPTO_ACTIVITY_KEYS.initialBalanceUnknown]) : null,
      currency: "EUR",
      operations: operationActivities(values).map((a) => ({
        op: a.op,
        unknown: a.unknown,
        monthlyVolumeEur: a.volume,
        monthlyCount: a.count,
      })),
    },

    // CW06.2–CW06.4 funding and transfer profile.
    funding: {
      sources: activeFundingSources(values),
      platform: fundingSelected(values, "own_exchange") ? str(values[CRYPTO_FUNDING_KEYS.platform]) || null : null,
      thirdParty: fundingSelected(values, "third_party")
        ? { sender: str(values[CRYPTO_FUNDING_KEYS.senderName]) || null, relationship: str(values[CRYPTO_FUNDING_KEYS.relationship]) }
        : null,
      sourceOfFunds: str(values[CRYPTO_FUNDING_KEYS.sourceOfFunds]),
      ownNameFiatAccount: activeOwnBankAccount(values) || null,
      // "Not yet" is a clarification where it is essential to provider readiness (not a blocker).
      ownNameFiatAccountClarification: activeOwnBankAccount(values) === "not_yet",
    },
    corridors: corridorsApply(values)
      ? {
          incoming: {
            unknown: bool(values[CRYPTO_FUNDING_KEYS.incomingUnknown]),
            ...splitRegionSelection(incomingSelection(values, pickers)),
          },
          outgoing: {
            unknown: bool(values[CRYPTO_FUNDING_KEYS.outgoingUnknown]),
            ...splitRegionSelection(outgoingSelection(values, pickers)),
          },
          // Regions spanning countries with different provider restrictions: clarify the material corridor.
          regionsNeedingClarification: corridorClarificationNeeded(values, pickers),
          note: str(values[CRYPTO_FUNDING_KEYS.corridorNote]) || null,
        }
      : null,

    // CW07 ownership: only the active branch is exported.
    ownership: {
      legalForm: form || null,
      branch: branch || null,
      mode: branch === "company" || (branch === "partnership" && pct) ? "beneficial_ownership" : branch === "partnership" ? "control_basis" : branch === "listed_plc" ? "listed" : "roles",
      coveragePct: pct ? ownershipCoverage(persons) : null,
      clarification: percentagesApply(values) || branch === "partnership" ? str(values[CRYPTO_OWNERSHIP_KEYS.clarification]) || null : null,
      listing: listedPlc(values)
        ? {
            exchange: str(values[CRYPTO_OWNERSHIP_KEYS.exchange]) || null,
            ticker: str(values[CRYPTO_OWNERSHIP_KEYS.ticker]) || null,
            url: str(values[CRYPTO_OWNERSHIP_KEYS.listingUrl]) || null,
            // Listing is verified by SOPHIMA; the applicant's statement alone is not verification.
            verified: false,
          }
        : null,
      protectorPresent: branch === "trust" ? str(values[CRYPTO_OWNERSHIP_KEYS.protectorPresent]) || null : null,
    },

    // Onboarding methods are not collected for this route.
    onboardingMethods: [],
  };
  (base.requirements as Record<string, unknown>).crypto = crypto;

  base.searchScope = {
    types: pickers[CRYPTO_QC_PICKER.scopeTypes] ?? [],
    countries: pickers[CRYPTO_QC_PICKER.scopeCountries] ?? [],
  };
  base.exclusions = exclusionEntries(pickers);
  base.quickCheck = {
    mode: str(values[CRYPTO_QC_KEYS.mode]) || null,
    runAt: str(values[CRYPTO_QC_KEYS.runAt]) || null,
    savedAt: str(values[CRYPTO_QC_KEYS.savedAt]) || null,
    notifyFutureProviders: bool(values[CRYPTO_QC_KEYS.notify]),
  };
  // Keep the fiat-operation catalogue referenced so a typo in an operation id surfaces in tests, not at runtime.
  void CRYPTO_FIAT_OPERATIONS;
  void activeFiatOperations;
}

/**
 * CW08.2: parties prepared for manual SOPHIMA review. Provenance, relationship and uncertainty are kept; no automated
 * applicant screening is performed. Directors are obtained from reliable public sources elsewhere (no director
 * questions are added). Relevant disclosed counterparties (third-party funder / platform) are included.
 */
export function cryptoReviewParties(values: QuestionnaireValues, pickers: CountryPickers): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const at = new Date().toISOString();
  const branch = cryptoBranch(values);
  const partnership = branch === "partnership";
  const pct = percentagesApply(values);
  for (const p of activePersons(values)) {
    out.push({
      id: `person-${p.id}`,
      kind: "individual",
      name: str(p.fullName),
      roles: [pct ? "beneficial_owner" : "control_person"],
      country: str(p.residence),
      nationalities: personNationalities(p, pickers),
      relationship: pct
        ? `${str(p.holding) || "?"} ${partnership ? "partner/member interest" : "beneficial owner"} (${p.ownership ?? "?"}%)`
        : `control: ${str(p.basis) || "basis not stated"}`,
      source: "declared",
      recordedAt: at,
    });
  }
  for (const e of activeEntityHolders(values)) {
    out.push({
      id: `holder-${e.id}`,
      kind: "entity",
      name: str(e.legalName),
      roles: [partnership ? "entity_partner_member" : "entity_shareholder"],
      country: str(e.jurisdiction),
      relationship: pct ? `entity holding (${e.interest ?? "?"}%)` : "entity partner/member (no fixed interest)",
      source: "declared",
      recordedAt: at,
    });
  }
  for (const r of activeRoles(values)) {
    const entity = str(r.holderKind) === "entity";
    const classRole = !entity && str(r.holderKind) !== "person";
    if (classRole) continue; // a described class has no identity to review
    out.push({
      id: `role-${r.id}`,
      kind: entity ? "entity" : "individual",
      name: entity ? str(r.entityName) : str(r.fullName),
      roles: [str(r.role).toLowerCase().replace(/[^a-z]+/g, "_")],
      country: entity ? str(r.entityJurisdiction) : str(r.residence),
      nationalities: entity ? [] : personNationalities(r, pickers, "cw-role-nat"),
      relationship: `${str(r.role)}${entity && str(r.behind) ? ` (natural persons behind: ${str(r.behind)})` : ""}`,
      source: "declared",
      recordedAt: at,
    });
  }
  if (fundingSelected(values, "third_party") && str(values[CRYPTO_FUNDING_KEYS.senderName])) {
    out.push({
      id: "counterparty-third-party-funder",
      kind: "unconfirmed",
      name: str(values[CRYPTO_FUNDING_KEYS.senderName]),
      roles: ["third_party_funder"],
      country: null,
      relationship: `third-party funding: ${str(values[CRYPTO_FUNDING_KEYS.relationship]) || "relationship not stated"}`,
      source: "declared",
      recordedAt: at,
    });
  }
  if (fundingSelected(values, "own_exchange") && str(values[CRYPTO_FUNDING_KEYS.platform])) {
    out.push({
      id: "counterparty-platform",
      kind: "entity",
      name: str(values[CRYPTO_FUNDING_KEYS.platform]),
      roles: ["disclosed_platform"],
      country: null,
      relationship: "own crypto held with this exchange / platform",
      source: "declared",
      recordedAt: at,
    });
  }
  return out;
}
