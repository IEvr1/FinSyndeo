/**
 * Legal Entity Digital / Crypto Wallet validation (Doc 06: CW01–CW08).
 *
 * Journey: Quick Check (80) → Contact and authority (81) → Applicant details (82) → Business activity (83) →
 * Wallet requirements (84) → Digital assets and networks (85, optional) → Expected wallet activity (86) → Funding and
 * transfer profile (87) → Ownership and control (88) → Review (40). Only ACTIVE fields are validated: hidden branches
 * (crypto-only fiat fields, deselected fiat operations, inactive licence/office branches, other ownership structures,
 * …) never raise errors, and the same rules run in the browser and on the server (`assertCryptoServerRules`).
 */

import { industryById } from "@/lib/catalogues/industries";
import { isKnownIsoCurrencyCode } from "@/lib/catalogues/currencies";
import { MERCHANT_OFFICE_STATUS } from "./merchant-config";
import {
  CRYPTO_ASSETS,
  CRYPTO_AUTHORITY_STATES,
  CRYPTO_CAPACITIES,
  CRYPTO_CONTACT_KEYS,
  CRYPTO_COVERAGE_TARGET,
  CRYPTO_FLOW_PAGES,
  CRYPTO_FUNDING_KEYS,
  CRYPTO_FUNDS_OWNER,
  CRYPTO_HOLDING_OPTIONS,
  CRYPTO_KEY_CONTROL,
  CRYPTO_OTHER_ASSET_KEYS,
  CRYPTO_OWN_BANK_ANSWERS,
  CRYPTO_OWNERSHIP_KEYS,
  CRYPTO_QC_PICKER,
  CRYPTO_TRUST_KEYS,
  CRYPTO_UNSUPPORTED_FORM_MESSAGE,
  CRYPTO_WALLET_KEYS,
  CRYPTO_WEBSITE_STATUS,
  CRYPTO_FIAT_OPERATIONS,
  CRYPTO_ACTIVITY_KEYS,
  CRYPTO_ASSOCIATION_ROLES,
  CRYPTO_FOUNDATION_ROLES,
  CRYPTO_TRUST_ROLES,
  CRYPTO_CLASS_ROLES,
  actKey,
  assetKey,
  assetNetworksKey,
  canonicalCryptoEntityType,
  cryptoFiatOperationLabel,
  fiatCurrenciesKey,
  fundingKey,
  isMeaningfulCwActivity,
  isMeaningfulCwText,
  wholeNumber,
  CRYPTO_QC_KEYS,
} from "./crypto-config";
import {
  activeAssets,
  activeEntityHolders,
  activeFiatOperations,
  activeFundingSources,
  activeKeyControl,
  activePersons,
  activeRoles,
  apiRequested,
  bool,
  clientFundsActive,
  corridorClarificationNeeded,
  corridorsApply,
  cryptoBranch,
  cryptoCapacity,
  cryptoForm,
  cryptoIndustryIds,
  cryptoLicenceState,
  cryptoNeedsAuthorityRoute,
  cryptoWebsiteStatus,
  custodyActive,
  fiatCurrencies,
  fundsOwnerActive,
  isCompanyForm,
  isTrustForm,
  listedPlc,
  measuredOperations,
  meaningful,
  multiUserRequested,
  normaliseCryptoCapacity,
  num,
  operationActivities,
  ownBankAccountApplies,
  ownershipCoverage,
  parseJsonList,
  percentagesApply,
  personNationalities,
  qcFiatApplies,
  segregatedRelevant,
  selectedServices,
  sensitiveContentIssue,
  serviceSelected,
  str,
  thirdPartyPurposeApplies,
  usesPersons,
  usesRoles,
  incomingSelection,
  outgoingSelection,
  qcFiatSuggestion,
  CRYPTO_LICENCE_STATUSES,
} from "./crypto-helpers";
import { isPastDate, isValidEmail } from "./pb-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

export type CryptoValidationResult = {
  message: string;
  fields: Record<string, string>;
  firstField?: string;
};

function result(fields: Record<string, string>): CryptoValidationResult | null {
  const keys = Object.keys(fields);
  if (!keys.length) return null;
  const firstField = keys[0];
  const message =
    keys.length === 1
      ? fields[firstField]
      : `Please complete ${keys.length} required items below. First: ${fields[firstField]}`;
  return { message, fields, firstField };
}

/** Sensitive-content check for one free-text key (CW06.5). */
function checkSensitive(fields: Record<string, string>, values: QuestionnaireValues, key: string, opts?: { allowPublicIdentifiers?: boolean }) {
  if (fields[key]) return;
  const issue = sensitiveContentIssue(values[key], opts);
  if (issue) fields[key] = issue;
}

/* ─── CW01 Quick Check (page 80) ────────────────────────────────────────── */

export function validateCryptoQuickCheck(values: QuestionnaireValues, pickers: CountryPickers): CryptoValidationResult | null {
  const fields: Record<string, string> = {};
  if (!str(values["company-name"])) fields["company-name"] = "Please enter the legal name (or review the website).";
  const form = str(values["entity-type"]);
  if (!form) fields["entity-type"] = "Please select the legal form.";
  else if (!canonicalCryptoEntityType(form)) fields["entity-type"] = CRYPTO_UNSUPPORTED_FORM_MESSAGE;
  if (!str(values.incorporation)) fields.incorporation = "Please select the incorporation country.";

  if (!cryptoIndustryIds(values, pickers).length) fields[CRYPTO_QC_PICKER.industries] = "Select at least one industry.";

  if (!selectedServices(values).length) fields["cw-services"] = "Select at least one wallet service.";

  // The fiat selection is only a suggestion and only valid ISO fiat codes.
  if (qcFiatApplies(values)) {
    const bad = qcFiatSuggestion(pickers).filter((c) => !isKnownIsoCurrencyCode(c));
    if (bad.length) fields[CRYPTO_QC_PICKER.fiat] = `"${bad[0]}" is not a valid ISO fiat currency code.`;
  }
  return result(fields);
}

/* ─── CW02 Contact and authority (page 81) ──────────────────────────────── */

export function validateCryptoContact(values: QuestionnaireValues): CryptoValidationResult | null {
  const fields: Record<string, string> = {};
  const K = CRYPTO_CONTACT_KEYS;

  if (!str(values["company-name"])) fields["company-name"] = "Please enter the applicant legal name.";
  if (!str(values.incorporation)) fields.incorporation = "Please select the incorporation country.";
  // A trust may have no identifier at all; its identifier or the reason none exists is collected on the next page.
  if (!str(values.registration) && !bool(values["registration-notissued"]) && !isTrustForm(values)) {
    fields.registration = "Please enter the registration number or official identifier, or mark that none is issued.";
  }

  if (!str(values[K.name])) fields[K.name] = "Please enter the main contact name.";
  if (!isValidEmail(str(values[K.email]))) fields[K.email] = "Please enter a valid contact email.";

  const cap = normaliseCryptoCapacity(values[K.capacity], values[K.capacityOther]);
  if (!cap.capacity || !(CRYPTO_CAPACITIES as readonly string[]).includes(cap.capacity)) {
    fields[K.capacity] = "Please select your capacity in relation to the applicant.";
  } else if (cap.capacity === "Other" && !meaningful(cap.other)) {
    fields[K.capacityOther] = "Please describe your capacity.";
  }

  if (values[K.privacyAck] !== true) fields[K.privacyAck] = "Please acknowledge the Privacy Notice to continue.";

  if (cap.capacity) {
    if (!cryptoNeedsAuthorityRoute(values)) {
      if (values[K.declaration] !== true) fields[K.declaration] = "Please confirm your authority to act for the applicant.";
    } else {
      if (!str(values[K.signatoryName])) fields[K.signatoryName] = "Enter the name of the authorised signatory who will sign the authorisation.";
      if (!isValidEmail(str(values[K.signatoryEmail]))) fields[K.signatoryEmail] = "Enter the authorised signatory's email address.";
      if (str(values[K.authorityStatus]) !== "accepted") {
        fields["cw-authority"] =
          "Authority must be accepted before the questionnaire is unlocked. Upload an authority document or send the limited authorisation for signing.";
      }
    }
  }
  return result(fields);
}

/* ─── CW03 Applicant details (page 82) ──────────────────────────────────── */

export function validateCryptoEntityStep(values: QuestionnaireValues): CryptoValidationResult | null {
  const fields: Record<string, string> = {};
  const raw = str(values["entity-type"]);
  const trust = isTrustForm(values);
  if (!raw) fields["entity-type"] = "Please select the legal form.";
  else if (!canonicalCryptoEntityType(raw)) fields["entity-type"] = CRYPTO_UNSUPPORTED_FORM_MESSAGE;

  if (!str(values["company-name"])) {
    fields["company-name"] = trust ? "Please enter the trust name." : "Please enter the registered legal name.";
  }
  if (!str(values.incorporation)) {
    fields.incorporation = trust ? "Please select the country where the trust was established." : "Please select the incorporation country.";
  }
  const date = str(values["incorporation-date"]);
  if (!date) {
    fields["incorporation-date"] = trust ? "Please enter the date the trust was established." : "Please enter the incorporation date.";
  } else if (!isPastDate(date)) {
    fields["incorporation-date"] = "Enter a valid date in the past.";
  }

  if (trust) {
    if (!str(values[CRYPTO_TRUST_KEYS.law])) fields[CRYPTO_TRUST_KEYS.law] = "Please enter the governing law of the trust.";
    if (bool(values[CRYPTO_TRUST_KEYS.noIdentifier])) {
      if (!meaningful(str(values[CRYPTO_TRUST_KEYS.noIdentifierReason]))) {
        fields[CRYPTO_TRUST_KEYS.noIdentifierReason] = "Please explain why no identifier exists for this trust.";
      }
    } else if (!str(values[CRYPTO_TRUST_KEYS.identifier])) {
      fields[CRYPTO_TRUST_KEYS.identifier] = "Please enter the trust identifier, or mark that none exists.";
    }
  } else {
    if (!str(values.registration) && !bool(values["registration-notissued"])) {
      fields.registration = "Please enter the registration identifier or mark the exception.";
    }
    if (bool(values["registration-notissued"]) && !meaningful(str(values["registration-exception-reason"]))) {
      fields["registration-exception-reason"] = "Please explain the identifier exception.";
    }
  }
  return result(fields);
}

/* ─── CW03 Business activity (page 83) ──────────────────────────────────── */

export function validateCryptoBusinessStep(values: QuestionnaireValues, pickers: CountryPickers = {}): CryptoValidationResult | null {
  const fields: Record<string, string> = {};

  const status = cryptoWebsiteStatus(values);
  if (!CRYPTO_WEBSITE_STATUS.some((s) => s.value === status)) {
    fields["website-status"] = "Please indicate whether a company website is available.";
  } else if (status === "available") {
    const url = str(values.website);
    if (!/^https?:\/\/\S+\.\S+/i.test(url)) fields.website = "Please enter a valid website URL.";
    else {
      const confirmedFor = str(values[CRYPTO_QC_KEYS.activityConfirmedFor]);
      if (confirmedFor && confirmedFor !== url) {
        fields.activity = "The website changed. Please review the updated description before continuing.";
      }
    }
  }

  const ids = cryptoIndustryIds(values, pickers);
  const unknown = (pickers[CRYPTO_QC_PICKER.industries] ?? []).some((id) => !industryById(id));
  if (!ids.length) fields[CRYPTO_QC_PICKER.industries] = "Select at least one industry.";
  else if (unknown) fields[CRYPTO_QC_PICKER.industries] = "One selected industry is no longer in the catalogue. Please reselect.";

  if (!fields.activity && !isMeaningfulCwActivity(values.activity)) {
    fields.activity =
      "Please describe the business: products or services, customers and how revenue is earned (a single letter or filler text is not accepted).";
  }

  // Licence status is only active for licence-relevant industries; an inactive branch never raises errors.
  const lic = cryptoLicenceState(values, ids);
  if (lic.asks) {
    const raw = str(values["cw-licence-status"]);
    if (!CRYPTO_LICENCE_STATUSES.some((s) => s.value === raw) || (raw === "not_required" && !lic.allowNotRequired)) {
      fields["cw-licence-status"] = "Please indicate the licence or authorisation status for this activity.";
    }
  }
  if (lic.needsDetails) {
    if (!str(values["licence-name"])) fields["licence-name"] = "Please enter the licence or authorisation name.";
    if (lic.needsReference && !str(values["licence-number"])) fields["licence-number"] = "Please enter the licence reference or number.";
    if (!str(values["licence-authority"])) fields["licence-authority"] = "Please enter the issuing authority.";
    if (!str(values["licence-jurisdiction"])) fields["licence-jurisdiction"] = "Please enter the licence jurisdiction.";
    if (bool(values["licence-holder-different"]) && !str(values["licence-holder"])) {
      fields["licence-holder"] = "Enter the legal name of the actual licence holder.";
    }
  }

  const offices = str(values.offices || values["office-status"]);
  if (!MERCHANT_OFFICE_STATUS.some((o) => o.value === offices)) {
    fields.offices = "Please indicate where the company has offices, or that it has no physical offices.";
  } else if (offices === "other_countries") {
    // Only other operating countries reveal the additional country selector.
    const countries = pickers["operating-countries"] ?? pickers["office-countries"] ?? [];
    if (!countries.length) fields["operating-countries"] = "Please select the other operating countries.";
  }
  if (!str(values.employees)) fields.employees = "Please enter the number of employees.";
  return result(fields);
}

/* ─── CW04–CW05 Wallet requirements (page 84) ───────────────────────────── */

export function validateCryptoWallet(values: QuestionnaireValues): CryptoValidationResult | null {
  const fields: Record<string, string> = {};
  const K = CRYPTO_WALLET_KEYS;
  if (!selectedServices(values).length) fields["cw-services"] = "Select at least one wallet service.";

  if (custodyActive(values)) {
    const kc = activeKeyControl(values);
    if (!(CRYPTO_KEY_CONTROL as ReadonlyArray<{ value: string }>).some((o) => o.value === kc)) {
      fields[K.keyControl] = "Please say who should control the wallet keys.";
    }
    if (segregatedRelevant(values) && bool(values[K.segregated]) && !["required", "preferred"].includes(str(values[K.segregatedLevel]))) {
      fields[K.segregatedLevel] = "Choose Must-have or Good to have for segregated custody.";
    }
    if (multiUserRequested(values) && !["required", "preferred"].includes(str(values[K.multiUserLevel]))) {
      fields[K.multiUserLevel] = "Choose Must-have or Good to have for multi-user or approval controls.";
    }
    if (apiRequested(values) && !["required", "preferred"].includes(str(values[K.apiLevel]))) {
      fields[K.apiLevel] = "Choose Must-have or Good to have for API access.";
    }
  }

  if (selectedServices(values).length) {
    const owner = fundsOwnerActive(values);
    if (!(CRYPTO_FUNDS_OWNER as ReadonlyArray<{ value: string }>).some((o) => o.value === owner)) {
      fields[K.fundsOwner] = "Please say whose funds the wallet will hold or transfer.";
    } else if (clientFundsActive(values) && !isMeaningfulCwText(values[K.clientFundsExplanation], 20)) {
      fields[K.clientFundsExplanation] =
        "Please explain how client funds will be held or transferred (a single letter or filler text is not accepted).";
    }
  }
  checkSensitive(fields, values, K.clientFundsExplanation);

  if (thirdPartyPurposeApplies(values) && !isMeaningfulCwText(values[K.thirdPartyPurpose], 12)) {
    fields[K.thirdPartyPurpose] = "Please describe the purpose of third-party crypto transfers.";
  }
  checkSensitive(fields, values, K.thirdPartyPurpose);

  // Fiat operations: only ACTIVE operations are validated; crypto-only use has none.
  for (const op of activeFiatOperations(values)) {
    const label = cryptoFiatOperationLabel(op);
    const codes = fiatCurrencies(values, op);
    if (!codes.length) fields[fiatCurrenciesKey(op)] = `Select at least one fiat currency for ${label.toLowerCase()}.`;
    else {
      const bad = codes.find((c) => !isKnownIsoCurrencyCode(c));
      if (bad) fields[fiatCurrenciesKey(op)] = `"${bad}" is not a valid ISO fiat currency code.`;
    }
  }
  return result(fields);
}

/* ─── CW05.1 Digital assets and networks (page 85, optional) ────────────── */

export function validateCryptoAssets(values: QuestionnaireValues): CryptoValidationResult | null {
  const fields: Record<string, string> = {};
  // Optional: continuation is allowed when everything is blank. Only malformed entries are rejected.
  for (const a of CRYPTO_ASSETS) {
    if (!bool(values[assetKey(a.id)])) continue;
    const nets = parseJsonList<string>(values[assetNetworksKey(a.id)]);
    const bad = nets.find((n) => !(a.networks as readonly string[]).includes(n));
    if (bad) fields[assetNetworksKey(a.id)] = `"${bad}" is not a listed network for ${a.id}.`;
  }
  const O = CRYPTO_OTHER_ASSET_KEYS;
  if (bool(values[O.selected])) {
    checkSensitive(fields, values, O.name);
    checkSensitive(fields, values, O.network);
    checkSensitive(fields, values, O.reference, { allowPublicIdentifiers: true });
  }
  return result(fields);
}

/* ─── CW06.1 Expected wallet activity (page 86) ─────────────────────────── */

export function validateCryptoActivity(values: QuestionnaireValues): CryptoValidationResult | null {
  const fields: Record<string, string> = {};
  const K = CRYPTO_ACTIVITY_KEYS;

  if (custodyActive(values)) {
    if (!bool(values[K.initialBalanceUnknown])) {
      const raw = str(values[K.initialBalance]);
      const n = num(raw);
      if (raw === "") fields[K.initialBalance] = "Enter the expected initial balance in EUR equivalent, or select Initial balance not yet known.";
      else if (n === null || n < 0) fields[K.initialBalance] = "Enter a valid EUR-equivalent amount (0 is allowed).";
    }
  }

  for (const a of operationActivities(values)) {
    if (a.unknown) continue;
    const volRaw = str(values[actKey(a.op, "volume")]);
    const countRaw = str(values[actKey(a.op, "count")]);
    if (volRaw === "" || a.volume === null || a.volume < 0) {
      fields[actKey(a.op, "volume")] = "Enter the expected monthly volume in EUR equivalent, or select Not yet known.";
    }
    if (countRaw === "" || a.count === null) {
      fields[actKey(a.op, "count")] = "Enter a whole number of monthly transactions, or select Not yet known.";
    } else if (wholeNumber(countRaw) === null) {
      fields[actKey(a.op, "count")] = "Transaction count must be a whole number.";
    }
  }
  return result(fields);
}

/* ─── CW06.2–CW06.5 Funding and transfer profile (page 87) ──────────────── */

export function validateCryptoFunding(values: QuestionnaireValues, pickers: CountryPickers = {}): CryptoValidationResult | null {
  const fields: Record<string, string> = {};
  const F = CRYPTO_FUNDING_KEYS;
  const sources = activeFundingSources(values);
  if (!sources.length) fields["cw-funding"] = "Select at least one funding option.";

  if (sources.includes("third_party")) {
    if (!meaningful(str(values[F.relationship]))) {
      fields[F.relationship] = "Please describe the third party's relationship to the applicant.";
    }
  }
  if (!isMeaningfulCwText(values[F.sourceOfFunds], 20)) {
    fields[F.sourceOfFunds] =
      "Please explain the source of funds or crypto (a single letter or filler text is not accepted).";
  }
  for (const key of [F.sourceOfFunds, F.relationship, F.senderName, F.platform, F.ownBankNote, F.corridorNote]) {
    checkSensitive(fields, values, key);
  }

  if (ownBankAccountApplies(values)) {
    const a = str(values[F.ownBankAccount]);
    if (!(CRYPTO_OWN_BANK_ANSWERS as ReadonlyArray<{ value: string }>).some((o) => o.value === a)) {
      fields[F.ownBankAccount] = "Please say whether the applicant has a bank or payment account in its own name.";
    }
  }

  if (corridorsApply(values)) {
    if (!bool(values[F.incomingUnknown]) && !(pickers[F.incoming] ?? []).length) {
      fields[F.incoming] = "Select the main incoming origins, or select that transfer countries / regions are not yet known.";
    }
    if (!bool(values[F.outgoingUnknown]) && !(pickers[F.outgoing] ?? []).length) {
      fields[F.outgoing] = "Select the main outgoing destinations, or select that transfer countries / regions are not yet known.";
    }
    // A region spanning countries with different provider restrictions needs the material corridor clarified.
    if (corridorClarificationNeeded(values, pickers).length && !meaningful(str(values[F.corridorNote]))) {
      fields[F.corridorNote] =
        "A selected region includes countries with different provider restrictions. Please name the material countries or corridors.";
    }
  }
  return result(fields);
}

/* ─── CW07 Ownership and control (page 88) ──────────────────────────────── */

function checkIdentity(
  fields: Record<string, string>,
  prefix: string,
  rec: { fullName?: string; dob?: string; residence?: string },
  nats: string[]
) {
  if (!meaningful(str(rec.fullName))) fields[`${prefix}-name`] = "Enter the full name.";
  if (!isPastDate(str(rec.dob))) fields[`${prefix}-dob`] = "Enter a valid date of birth in the past.";
  if (!nats.length) fields[`${prefix}-nat`] = "Select nationality or nationalities.";
  if (!str(rec.residence)) fields[`${prefix}-res`] = "Select country of residence.";
}

export function validateCryptoOwnership(values: QuestionnaireValues, pickers: CountryPickers = {}): CryptoValidationResult | null {
  const fields: Record<string, string> = {};
  const O = CRYPTO_OWNERSHIP_KEYS;
  const form = cryptoForm(values);
  const branch = cryptoBranch(values);

  const group = str(values.group);
  if (group !== "Yes" && group !== "No") fields.group = "Please indicate whether the applicant is part of a group.";
  if (!form) {
    fields["entity-type"] = "Please select the legal form on Applicant details first.";
    return result(fields);
  }

  if (form === "public_limited_company") {
    const listed = str(values[O.listed]);
    if (listed !== "Yes" && listed !== "No") fields[O.listed] = "Please indicate whether the company is listed on a regulated exchange.";
  }

  if (listedPlc(values)) {
    // Listed PLC: exchange and ticker/listing reference; owner and percentage fields are not validated.
    if (!meaningful(str(values[O.exchange]))) fields[O.exchange] = "Enter the stock exchange.";
    if (!meaningful(str(values[O.ticker]))) fields[O.ticker] = "Enter the ticker or listing reference.";
    const url = str(values[O.listingUrl]);
    if (url && !/^https?:\/\/\S+\.\S+/i.test(url)) fields[O.listingUrl] = "Enter a valid listing URL, or leave it blank.";
    return result(fields);
  }

  if (usesPersons(values)) {
    const partnership = branch === "partnership";
    const pct = percentagesApply(values);

    if (partnership) {
      const fixed = str(values[O.fixedInterests]);
      if (fixed !== "Yes" && fixed !== "No") fields[O.fixedInterests] = "Please indicate whether partners or members hold fixed interests.";
    }

    const corporate = str(values.corporate);
    const holderNoun = partnership ? "partners or members" : "shareholders";
    if (corporate !== "Yes" && corporate !== "No") fields.corporate = `Please indicate whether any ${holderNoun} are legal entities.`;

    let entityTotal = 0;
    if (corporate === "Yes") {
      const holders = activeEntityHolders(values);
      if (!holders.length) fields[O.entityHolders] = "Add at least one legal-entity holder, or answer No.";
      for (const h of holders) {
        if (!meaningful(str(h.legalName))) fields[`cw-holder-${h.id}-name`] = "Enter the legal name.";
        if (!str(h.jurisdiction)) fields[`cw-holder-${h.id}-jurisdiction`] = "Select the incorporation country.";
        if (pct) {
          const p = num(h.interest);
          if (p === null || p <= 0 || p > 100) {
            fields[`cw-holder-${h.id}-interest`] = partnership
              ? "Partner / member interest (%) must be above 0 and up to 100."
              : "Shareholding in the applicant company (%) must be above 0 and up to 100.";
          } else entityTotal += p;
        }
      }
      if (entityTotal > 100) fields[O.entityHolders] = "Entity holdings cannot exceed 100% in total.";
    }

    const persons = activePersons(values);
    if (!persons.length) {
      fields[O.persons] =
        pct || !partnership
          ? "Add at least one natural person who ultimately owns or controls the applicant."
          : "Add the relevant natural persons and their basis of control.";
    }
    let directTotal = 0;
    for (const p of persons) {
      const prefix = `cw-person-${p.id}`;
      checkIdentity(fields, prefix, p, personNationalities(p, pickers));
      if (!(CRYPTO_HOLDING_OPTIONS as readonly string[]).includes(str(p.holding))) {
        fields[`${prefix}-holding`] = "Choose Directly or Indirectly.";
      }
      if (pct) {
        const o = num(p.ownership);
        if (o === null || o <= 0 || o > 100) {
          fields[`${prefix}-pct`] = partnership
            ? "Effective partner / member interest (%) must be above 0 and up to 100."
            : "Effective beneficial ownership of the applicant (%) must be above 0 and up to 100.";
        } else if (str(p.holding) !== "Indirectly") directTotal += o;
      } else if (!meaningful(str(p.basis))) {
        fields[`${prefix}-basis`] = "Describe the basis of control (for example managing partner, decision-maker).";
      }
    }
    if (pct && persons.length) {
      const coverage = ownershipCoverage(persons);
      if (coverage > 100) fields[O.persons] = "Ownership percentages cannot exceed 100% in total.";
      if (directTotal + entityTotal > 100 + 1e-9) fields[O.persons] = "Direct holdings and entity holdings cannot exceed 100% together.";
      // The 75-100% convention applies only to suitable percentage branches, with an unresolved-structure route.
      if (coverage < CRYPTO_COVERAGE_TARGET && !meaningful(str(values[O.clarification]))) {
        fields[O.clarification] = `Ownership coverage is below ${CRYPTO_COVERAGE_TARGET}%. Describe the unconfirmed structure for SOPHIMA review, or add further owners.`;
      }
    }
    // Entity holders need their ultimate natural persons identified (look-through) unless the chain is explained.
    for (const h of activeEntityHolders(values)) {
      if (persons.length === 0 && !meaningful(str(h.lookThrough)) && !fields[`cw-holder-${h.id}-name`]) {
        fields[`cw-holder-${h.id}-lookthrough`] = "Identify the natural persons behind this holding above, or explain the chain.";
      }
    }
  }

  if (usesRoles(values)) {
    const roles = activeRoles(values);
    const legalRoles: readonly string[] =
      branch === "foundation" ? CRYPTO_FOUNDATION_ROLES : branch === "association" ? CRYPTO_ASSOCIATION_ROLES : CRYPTO_TRUST_ROLES;
    if (!roles.length) fields[O.roles] = "Add at least one role record for this structure.";
    const has = (r: string) => roles.some((x) => str(x.role) === r);
    if (roles.length) {
      if (branch === "foundation" && !has("Council member / trustee")) {
        fields[O.roles] = "Add at least one council member or trustee for the foundation.";
      }
      if (branch === "association" && !(has("Governing body") || has("Senior management") || has("Actual control"))) {
        fields[O.roles] = "Add the governing body, senior management or actual control.";
      }
      if (branch === "trust") {
        if (!has("Settlor")) fields[O.roles] = "Add at least one settlor.";
        else if (!has("Trustee")) fields[O.roles] = "Add at least one trustee.";
      }
    }
    if (branch === "trust") {
      const pp = str(values[O.protectorPresent]);
      if (pp !== "Yes" && pp !== "No") fields[O.protectorPresent] = "Please indicate whether the trust has a protector.";
      else if (pp === "Yes" && !has("Protector")) fields[O.roles] = "Add the protector, or answer No.";
    }
    for (const r of roles) {
      const prefix = `cw-role-${r.id}`;
      if (!legalRoles.includes(str(r.role))) {
        fields[`${prefix}-role`] = "Choose a listed role.";
        continue;
      }
      if (CRYPTO_CLASS_ROLES.has(str(r.role)) && str(r.holderKind) !== "person" && str(r.holderKind) !== "entity") {
        // A class of beneficiaries is described rather than identified.
        if (!meaningful(str(r.classDescription))) fields[`${prefix}-class`] = "Describe the beneficiary class.";
        continue;
      }
      if (str(r.holderKind) === "entity") {
        // Entity-held role (for example a corporate trustee): never the ultimate natural person.
        if (!meaningful(str(r.entityName))) fields[`${prefix}-entity`] = "Enter the legal name of the entity holding this role.";
        if (!str(r.entityJurisdiction)) fields[`${prefix}-jurisdiction`] = "Select the entity's incorporation country.";
        if (!meaningful(str(r.behind)) && !meaningful(str(r.behindExplanation))) {
          fields[`${prefix}-behind`] = "Name the natural persons behind this entity, or explain why they are not yet known.";
        }
      } else if (str(r.holderKind) === "person") {
        checkIdentity(fields, prefix, r, personNationalities(r, pickers, "cw-role-nat"));
      } else {
        fields[`${prefix}-kind`] = "Say whether a person or an entity holds this role.";
      }
    }
  }
  return result(fields);
}

/* ─── dispatch ──────────────────────────────────────────────────────────── */

export function validateCryptoFields(step: number, values: QuestionnaireValues, pickers: CountryPickers = {}): CryptoValidationResult | null {
  switch (step) {
    case 80:
      return validateCryptoQuickCheck(values, pickers);
    case 81:
      return validateCryptoContact(values);
    case 82:
      return validateCryptoEntityStep(values);
    case 83:
      return validateCryptoBusinessStep(values, pickers);
    case 84:
      return validateCryptoWallet(values);
    case 85:
      return validateCryptoAssets(values);
    case 86:
      return validateCryptoActivity(values);
    case 87:
      return validateCryptoFunding(values, pickers);
    case 88:
      return validateCryptoOwnership(values, pickers);
    default:
      return null;
  }
}

export function validateCryptoStep(step: number, values: QuestionnaireValues, pickers: CountryPickers = {}): string | null {
  return validateCryptoFields(step, values, pickers)?.message ?? null;
}

/** Pages validated in the full questionnaire (Quick Check is advisory and reuses the same answers). */
const ACTIVE_FULL_PAGES = [81, 82, 83, 84, 85, 86, 87, 88] as const;

/** Every active page is re-validated at Check results, in the browser and again on the server. */
export function validateCryptoAll(
  values: QuestionnaireValues,
  pickers: CountryPickers
): { step: number; result: CryptoValidationResult } | null {
  for (const step of ACTIVE_FULL_PAGES) {
    const r = validateCryptoFields(step, values, pickers);
    if (r) return { step, result: r };
  }
  return null;
}

export const CRYPTO_VALIDATED_PAGES: readonly number[] = CRYPTO_FLOW_PAGES;

export { cryptoCapacity, fundingKey, isCompanyForm, incomingSelection, outgoingSelection, CRYPTO_FIAT_OPERATIONS, CRYPTO_AUTHORITY_STATES };
