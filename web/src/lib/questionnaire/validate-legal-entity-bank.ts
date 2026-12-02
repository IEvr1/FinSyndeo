/**
 * Field-level validation for the Legal Entity → Business bank account journey (LE19, CB00–CB07A).
 * Only active branches are validated — hidden/inactive fields never raise errors.
 */

import {
  LE_ACTIVITY_MIN_LENGTH,
  LE_BANK_STEPS,
  LE_BANK_REL_COUNT,
  LE_INDUSTRIES_KEY,
  LE_INCORPORATION_DATE_KEY,
  LE_MIN_COVERAGE,
  LE_QC_RUN_AT,
  LE_REMOTE_KEY,
  LE_REMOTE_OPTIONS,
  LE_STEP,
  LE_SUB_COUNT,
  LE_UNDERLYING_FACILITIES,
  activityConfirmed,
  capacityNeedsFirm,
  capacityOptions,
  clientFundsEligible,
  clientQuestion,
  controlMode,
  cbPurposes,
  euAgentApplicable,
  flowPurposes,
  flowState,
  isDescriptionOnlyRole,
  isMeaningfulText,
  isPublicCompany,
  isSelfAuthorisedCapacity,
  isTrust,
  leAmountKey,
  leBankRelKey,
  leClientDescKey,
  leCorpJurKey,
  leCorpPctKey,
  leCountKey,
  leCountriesId,
  leCountriesUnknownKey,
  leFlowPurposeKey,
  leFlowPurposeOtherKey,
  leQcKey,
  leStateKey,
  leSubKey,
  licenceActive,
  licenceImmediate,
  lePersonCountKey,
  lePersonKey,
  lePersonNatId,
  lePurposeKey,
  lePurposesGroupId,
  listedPlc,
  multicurrencyRequested,
  ownershipGroup,
  purposeQuestionApplies,
  rolesFor,
  rowCount,
  selectedAccounts,
  selectedCurrencies,
  selectedIndustries,
  structureByLabel,
  subsidiaryEntriesApply,
  underlyingClientFacilitiesApply,
  whoIsApplying,
  type LeDirection,
} from "./legal-entity-bank-config";
import { isAcceptableName, isPastDate, isValidEmail } from "./pb-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

function str(v: unknown): string {
  return String(v ?? "").trim();
}

function bool(v: unknown): boolean {
  return v === true;
}

function pct(v: unknown): number | null {
  const s = str(v);
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export type LeValidationResult = {
  message: string;
  fields: Record<string, string>;
  firstField?: string;
};

function finish(fields: Record<string, string>): LeValidationResult | null {
  const keys = Object.keys(fields);
  if (!keys.length) return null;
  const firstField = keys[0];
  const message =
    keys.length === 1
      ? fields[firstField]
      : `Please complete ${keys.length} required items below. First: ${fields[firstField]}`;
  return { message, fields, firstField };
}

const WEBSITE_RE = /^(https?:\/\/)?[^\s/$.?#][^\s]*\.[^\s]{2,}$/i;

/* ─── Identity (CB00 / CB01) ─────────────────────────────────────────────── */

function validateIdentity(values: QuestionnaireValues, fields: Record<string, string>) {
  const trust = isTrust(values);
  if (!str(values["entity-type"]) || !structureByLabel(values["entity-type"])) {
    fields["entity-type"] = "Please select the legal structure.";
  }
  if (!isMeaningfulText(values["company-name"], 2)) {
    fields["company-name"] = trust ? "Please enter the trust name." : "Please enter the registered entity name.";
  }
  if (!str(values.incorporation)) {
    fields.incorporation = trust
      ? "Please select the country where the trust is established."
      : "Please select the country / jurisdiction of incorporation.";
  }
  const notIssued = bool(values["registration-notissued"]);
  if (!notIssued && !str(values.registration)) {
    fields.registration = trust
      ? "Please enter the trust registration / reference number, or mark it as not applicable."
      : "Please enter the registration number or mark the identifier exception.";
  }
  if (notIssued && !trust && !isMeaningfulText(values["registration-exception-reason"])) {
    fields["registration-exception-reason"] = "Please explain why no official identifier is issued.";
  }
}

function validateEntity(values: QuestionnaireValues, fields: Record<string, string>) {
  validateIdentity(values, fields);
  if (str(values["entity-type"]) === "Other") {
    if (!isMeaningfulText(values["entity-type-other"])) {
      fields["entity-type-other"] = "Please specify the legal structure.";
    }
    if (!isMeaningfulText(values["entity-type-clarification"], LE_ACTIVITY_MIN_LENGTH)) {
      fields["entity-type-clarification"] =
        "Please explain how this structure is owned and controlled so SOPHIMA can classify it.";
    }
  }
  if (isTrust(values) && !str(values["trust-governing-law"])) {
    fields["trust-governing-law"] = "Please select the governing-law jurisdiction.";
  }
}

/* ─── Activity (CB02) ────────────────────────────────────────────────────── */

function validateDescription(values: QuestionnaireValues, fields: Record<string, string>) {
  const trust = isTrust(values);
  const group = ownershipGroup(values);
  const nonTrading = trust || group === "nonshare";
  const activity = str(values.activity);
  if (!isMeaningfulText(activity, LE_ACTIVITY_MIN_LENGTH)) {
    fields.activity = nonTrading
      ? "Please describe the purpose and activities of the entity in a meaningful sentence or two."
      : `Please describe the business activity in a meaningful sentence or two (at least ${LE_ACTIVITY_MIN_LENGTH} characters).`;
  }
  if (str(values["website-status"]) === "available" && !activityConfirmed(values)) {
    fields["le-activity-confirmed"] =
      "Please review the website information and confirm the activity description. A changed website needs a new confirmation.";
  }
}

function validateWebsite(values: QuestionnaireValues, fields: Record<string, string>) {
  const status = str(values["website-status"]);
  if (!status) {
    fields["website-status"] = "Please choose a website status.";
  } else if (status === "available") {
    const url = str(values.website);
    if (!url) fields.website = "Please enter the website address.";
    else if (!WEBSITE_RE.test(url)) fields.website = "Please enter a valid website address.";
  } else if (!isMeaningfulText(values["website-reason"], 4)) {
    fields["website-reason"] = "Please give a brief reason (not a single letter or filler).";
  }
}

function validateIndustries(values: QuestionnaireValues, fields: Record<string, string>) {
  if (!selectedIndustries(values).length) {
    fields[LE_INDUSTRIES_KEY] = "Please select at least one industry.";
  }
}

function validateLicensing(values: QuestionnaireValues, fields: Record<string, string>) {
  if (!selectedIndustries(values).length) return;
  if (!licenceImmediate(values) && !str(values.licence)) {
    fields.licence = "Please answer whether the activity is licensed or authorised.";
  }
  if (!licenceActive(values)) return;
  const status = str(values["licence-status"]);
  const authorised = status === "" || status === "Authorised";
  if (!authorised) {
    // Clarification path for unresolved licensing — a typed licence is never proof of verified authorisation.
    if (!isMeaningfulText(values["licence-clarification"], 10)) {
      fields["licence-clarification"] = "Please explain the current licensing position.";
    }
    return;
  }
  if (!isMeaningfulText(values["licence-name"])) fields["licence-name"] = "Please enter the licence name or type.";
  if (!str(values["licence-reference"])) fields["licence-reference"] = "Please enter the licence reference.";
  if (!isMeaningfulText(values["licence-authority"])) fields["licence-authority"] = "Please enter the issuing authority.";
  if (!str(values["licence-jurisdiction"])) fields["licence-jurisdiction"] = "Please select the licensing jurisdiction.";
}

function validateActivity(values: QuestionnaireValues, fields: Record<string, string>) {
  validateWebsite(values, fields);
  validateIndustries(values, fields);
  validateDescription(values, fields);
  validateLicensing(values, fields);

  if (euAgentApplicable(values) && !str(values.agent)) {
    fields.agent = "Please indicate whether an EU payment agent will be used.";
  }
  if (!str(values.employees)) fields.employees = "Please select the number of employees.";
  if (!str(values.offices)) {
    fields.offices = isTrust(values)
      ? "Please say where the trust is administered or operated."
      : "Please say where the entity has physical offices.";
  }
}

/* ─── Account choices, currencies and flows (CB00 / CB03) ───────────────── */

function accountChoiceMade(values: QuestionnaireValues): boolean {
  return str(values["le-account-choice"]) !== "" || typeof values["le-acct:client_funds"] === "boolean";
}

function validateAccountChoice(values: QuestionnaireValues, fields: Record<string, string>) {
  if (selectedIndustries(values).length && clientFundsEligible(values) && !accountChoiceMade(values)) {
    fields["le-account-choice"] =
      "Choose the company operating account, or the operating account plus a dedicated client-funds account.";
  }
  if (purposeQuestionApplies(values)) {
    const purposes = cbPurposes(values);
    if (!purposes.some((p) => bool(values[lePurposeKey(p.id)]))) {
      fields["le-purposes"] = "Please select at least one purpose for the account.";
    }
    if (bool(values[lePurposeKey("facility")]) && !isMeaningfulText(values["le-facility-text"])) {
      fields["le-facility-text"] = "Please describe the banking facility you need.";
    }
  }
}

function validateCurrencies(values: QuestionnaireValues, fields: Record<string, string>): string[] {
  const currencies = selectedCurrencies(values);
  if (!currencies.length) {
    fields["le-currencies"] = "Select at least one actual currency (for example EUR, GBP, USD or CHF).";
  } else if (multicurrencyRequested(values) && currencies.length < 2) {
    fields["le-currencies"] =
      "A Multicurrency account holds several balances. Select at least two actual currencies, or untick Multicurrency.";
  }
  return currencies;
}

function validateFlowDirection(
  dir: LeDirection,
  account: string,
  values: QuestionnaireValues,
  pickers: CountryPickers,
  currencies: string[],
  fields: Record<string, string>
) {
  const word = dir === "in" ? "incoming" : "outgoing";
  const accLabel = account === "client_funds" ? "client-funds account" : "operating account";
  for (const code of currencies) {
    const state = flowState(values, dir, account, code);
    const stateKey = leStateKey(dir, account, code);
    const cKey = leCountKey(dir, account, code);
    const aKey = leAmountKey(dir, account, code);
    if (!state) {
      fields[stateKey] = `Choose Expected activity, No activity expected or Not yet known for ${word} ${code} (${accLabel}).`;
      continue;
    }
    if (state !== "expected") continue;
    const count = str(values[cKey]);
    const amount = str(values[aKey]);
    if (!count || count === "none") fields[cKey] = `Select expected ${word} transactions per month for ${code} (${accLabel}).`;
    if (!amount || amount === "none") fields[aKey] = `Select expected ${word} amount per month for ${code} (${accLabel}).`;

    const countriesId = leCountriesId(dir, account, code);
    if (!bool(values[leCountriesUnknownKey(dir, account, code)]) && !(pickers[countriesId]?.length ?? 0)) {
      fields[countriesId] = `Select ${word} countries for ${code} (${accLabel}), or choose "Countries not yet known".`;
    }

    if (account === "client_funds") {
      const descKey = leClientDescKey(dir, account, code);
      if (!isMeaningfulText(values[descKey], 10)) {
        fields[descKey] = `${clientQuestion(dir)} Please describe the client money for ${code}.`;
      }
      continue;
    }
    const purposes = flowPurposes(dir, account);
    const purposesId = lePurposesGroupId(dir, account, code);
    if (!purposes.some((p) => bool(values[leFlowPurposeKey(dir, account, p.id, code)]))) {
      fields[purposesId] = `Select at least one purpose of ${word} ${code} payments for the ${accLabel}.`;
    }
    const otherKey = leFlowPurposeOtherKey(dir, account, code);
    if (bool(values[leFlowPurposeKey(dir, account, "other", code)]) && !isMeaningfulText(values[otherKey])) {
      fields[otherKey] = `Please specify the other ${word} purpose for ${code}.`;
    }
  }
}

function validateFacilities(values: QuestionnaireValues, fields: Record<string, string>) {
  if (!underlyingClientFacilitiesApply(values)) return;
  for (const f of LE_UNDERLYING_FACILITIES) {
    const answer = str(values[f.key]);
    if (answer !== "Yes" && answer !== "No") {
      fields[f.key] = `Please answer Yes or No: ${f.label}.`;
    } else if (answer === "Yes") {
      const level = str(values[`${f.key}-level`]);
      if (level !== "required" && level !== "preferred") {
        fields[`${f.key}-level`] = `Choose Must-have or Good to have for: ${f.label}.`;
      }
    }
  }
}

function validateAccounts(values: QuestionnaireValues, pickers: CountryPickers, fields: Record<string, string>) {
  validateAccountChoice(values, fields);
  const currencies = validateCurrencies(values, fields);
  const accounts = selectedAccounts(values);
  if (currencies.length) {
    for (const account of accounts) {
      validateFlowDirection("in", account, values, pickers, currencies, fields);
      validateFlowDirection("out", account, values, pickers, currencies, fields);
    }
  }
  validateFacilities(values, fields);
}

/* ─── Quick Check (CB00) ─────────────────────────────────────────────────── */

function validateSubsidiaries(values: QuestionnaireValues, fields: Record<string, string>) {
  if (!subsidiaryEntriesApply(values)) return;
  const has = str(values["le-has-subs"]);
  if (!has) {
    fields["le-has-subs"] = "Please say whether the holding company has subsidiaries.";
    return;
  }
  if (has !== "Yes") return;
  const n = rowCount(values, LE_SUB_COUNT);
  if (n < 1) {
    fields[LE_SUB_COUNT] = "Add at least one subsidiary, or answer No.";
    return;
  }
  for (let i = 0; i < n; i += 1) {
    const mode = str(values[leSubKey("mode", i)]);
    if (!mode) {
      fields[leSubKey("mode", i)] = `Choose Review website or Continue without a website for subsidiary ${i + 1}.`;
      continue;
    }
    if (mode === "website") {
      const url = str(values[leSubKey("website", i)]);
      if (!url || !WEBSITE_RE.test(url)) {
        fields[leSubKey("website", i)] = `Enter a valid website for subsidiary ${i + 1}, or continue without a website.`;
      }
    }
    if (!isMeaningfulText(values[leSubKey("name", i)], 2)) {
      fields[leSubKey("name", i)] = `Enter the legal name of subsidiary ${i + 1}.`;
    }
    if (!str(values[leSubKey("country", i)])) {
      fields[leSubKey("country", i)] = `Select the country of incorporation of subsidiary ${i + 1}.`;
    }
    if (!isMeaningfulText(values[leSubKey("activity", i)], LE_ACTIVITY_MIN_LENGTH)) {
      fields[leSubKey("activity", i)] = `Describe the main activities of subsidiary ${i + 1} in a meaningful sentence.`;
    }
    if (mode === "website" && !bool(values[leSubKey("confirmed", i)])) {
      fields[leSubKey("confirmed", i)] = `Confirm or correct the retrieved details of subsidiary ${i + 1}.`;
    }
  }
}

function validateQuick(values: QuestionnaireValues, fields: Record<string, string>) {
  validateWebsite(values, fields);
  validateIdentity(values, fields);
  if (!isPastDate(str(values[LE_INCORPORATION_DATE_KEY]))) {
    fields[LE_INCORPORATION_DATE_KEY] =
      "Please enter the incorporation date (the registry could not be checked, so it is entered manually and must be in the past).";
  }
  validateIndustries(values, fields);
  validateDescription(values, fields);
  validateSubsidiaries(values, fields);
  validateAccountChoice(values, fields);
  const currencies = validateCurrencies(values, fields);
  if (currencies.length) {
    for (const account of selectedAccounts(values)) {
      for (const dir of ["in", "out"] as const) {
        const key = leQcKey(dir, account);
        if (!str(values[key])) {
          fields[key] = `Select the expected monthly ${dir === "in" ? "incoming" : "outgoing"} value (EUR equivalent)${
            selectedAccounts(values).length > 1 ? ` for the ${account === "client_funds" ? "client-funds" : "operating"} account` : ""
          }.`;
        }
      }
    }
  }
}

/* ─── Contact and authority (CB07A) ──────────────────────────────────────── */

function validateAuthority(values: QuestionnaireValues, fields: Record<string, string>) {
  if (!isMeaningfulText(values["company-name"], 2)) {
    fields["company-name"] = "The applicant legal name is missing — complete Quick Check first.";
  }
  if (!str(values.registration) && !bool(values["registration-notissued"])) {
    fields.registration = "The registration or reference is missing — complete Quick Check first.";
  }
  if (!isAcceptableName(str(values["contact-name"]))) fields["contact-name"] = "Please enter the representative's name.";
  const email = str(values["contact-email"]);
  if (!email || !isValidEmail(email)) fields["contact-email"] = "Please enter a valid email for the main contact.";
  const role = str(values["representative-role"]);
  if (!role) {
    fields["representative-role"] = "Please select the capacity in which you are applying.";
  } else if (!capacityOptions(ownershipGroup(values)).includes(role)) {
    fields["representative-role"] = "Please re-select your capacity for this legal structure.";
  } else if (capacityNeedsFirm(role) && !isMeaningfulText(values["representative-firm"], 3)) {
    fields["representative-firm"] = "Please enter the firm name and your role.";
  }
  if (values.consent !== true) {
    fields["le-privacy-ack"] = "Please acknowledge the Privacy Notice (Start page) before continuing.";
  }
  if (role && isSelfAuthorisedCapacity(role)) {
    if (values["representative-authority"] !== true) {
      fields["representative-authority"] = "Please confirm you are authorised to act for this entity.";
    }
  } else if (role && whoIsApplying(values) === "representative") {
    if (str(values["le-authority-status"]) !== "accepted") {
      fields["le-authority"] =
        "Accepted written authority is required before the full questionnaire. Upload an existing authority or send the signing request.";
    }
  }
}

/* ─── Current banking (CB04) ─────────────────────────────────────────────── */

function validateCurrentBanking(values: QuestionnaireValues, fields: Record<string, string>) {
  // The whole page is optional. A row that has a country but no institution name is incomplete.
  const n = rowCount(values, LE_BANK_REL_COUNT);
  for (let i = 0; i < n; i += 1) {
    if (str(values[leBankRelKey("country", i)]) && !str(values[leBankRelKey("name", i)])) {
      fields[leBankRelKey("name", i)] = `Enter the institution name for row ${i + 1}, or remove the row.`;
    }
  }
}

/* ─── Ownership and control (CB05 / CB06) ────────────────────────────────── */

function validatePersonRows(
  prefix: string,
  values: QuestionnaireValues,
  pickers: CountryPickers,
  fields: Record<string, string>,
  opts: {
    percent: boolean;
    roleSelect: boolean;
    control?: boolean;
    holding?: boolean;
    entityRows?: boolean;
    roles?: ReadonlyArray<string>;
  }
) {
  const count = rowCount(values, lePersonCountKey(prefix));
  const entityRowNumbers = new Set<string>();
  const linked = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    if (opts.entityRows && str(values[lePersonKey(prefix, "holder", i)]) === "entity") entityRowNumbers.add(String(i + 1));
    const link = str(values[lePersonKey(prefix, "link", i)]);
    if (link) linked.add(link);
  }
  for (let i = 0; i < count; i += 1) {
    const role = str(values[lePersonKey(prefix, "role", i)]);
    if (opts.roleSelect && !role) {
      fields[lePersonKey(prefix, "role", i)] = `Select a role for row ${i + 1}.`;
      continue;
    }
    if (opts.roleSelect && opts.roles && !opts.roles.includes(role)) {
      fields[lePersonKey(prefix, "role", i)] = `Re-select the role for row ${i + 1} for this legal structure.`;
      continue;
    }
    if (isDescriptionOnlyRole(role)) {
      if (!isMeaningfulText(values[lePersonKey(prefix, "desc", i)], 4)) {
        fields[lePersonKey(prefix, "desc", i)] = `Describe the ${role.toLowerCase()} for row ${i + 1}.`;
      }
      continue;
    }

    const entity = opts.entityRows && str(values[lePersonKey(prefix, "holder", i)]) === "entity";
    if (entity) {
      if (!str(values[lePersonKey(prefix, "ejur", i)])) {
        fields[lePersonKey(prefix, "ejur", i)] = `Select the jurisdiction of the entity in row ${i + 1}.`;
      }
      // An entity is not the ultimate natural person: link an individual to it, or explain the structure.
      if (!linked.has(String(i + 1)) && !isMeaningfulText(values[lePersonKey(prefix, "desc", i)], 10)) {
        fields[lePersonKey(prefix, "desc", i)] =
          `Add the underlying individual(s) for the entity in row ${i + 1}, or explain why they cannot yet be identified.`;
      }
      continue;
    }

    if (!isAcceptableName(str(values[lePersonKey(prefix, "name", i)]))) {
      fields[lePersonKey(prefix, "name", i)] = `Enter the full name for row ${i + 1}.`;
    }
    if (!isPastDate(str(values[lePersonKey(prefix, "dob", i)]))) {
      fields[lePersonKey(prefix, "dob", i)] = `Enter a past date of birth for row ${i + 1}.`;
    }
    if (!(pickers[lePersonNatId(prefix, i)]?.length ?? 0)) {
      fields[lePersonNatId(prefix, i)] = `Select at least one nationality for row ${i + 1}.`;
    }
    if (!str(values[lePersonKey(prefix, "res", i)])) {
      fields[lePersonKey(prefix, "res", i)] = `Select the country of residence for row ${i + 1}.`;
    }
    if (opts.percent) {
      const v = pct(values[lePersonKey(prefix, "pct", i)]);
      if (v === null || v <= 0 || v > 100) {
        fields[lePersonKey(prefix, "pct", i)] = `Enter a percentage above 0 and up to 100 for row ${i + 1}.`;
      }
    }
    if (opts.holding && !["Directly", "Indirectly"].includes(str(values[lePersonKey(prefix, "hold", i)]))) {
      fields[lePersonKey(prefix, "hold", i)] = `Choose Directly or Indirectly for row ${i + 1}.`;
    }
    if (opts.control && !isMeaningfulText(values[lePersonKey(prefix, "basis", i)], 6)) {
      fields[lePersonKey(prefix, "basis", i)] = `Describe the decision-making basis for row ${i + 1}.`;
    }
  }
  return count;
}

function validatePercentCoverage(prefix: string, values: QuestionnaireValues, fields: Record<string, string>, noun: string) {
  const count = rowCount(values, lePersonCountKey(prefix));
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    const v = pct(values[lePersonKey(prefix, "pct", i)]);
    if (v !== null && v > 0) total += v;
  }
  const key = `le-${prefix}-coverage`;
  if (total > 100.0001) {
    fields[key] = `${noun} add up to ${total}% — the total cannot exceed 100%.`;
  } else if (total < LE_MIN_COVERAGE) {
    fields[key] = `${noun} must cover at least ${LE_MIN_COVERAGE}% (currently ${total}%).`;
  }
}

function validateEntityOwners(values: QuestionnaireValues, fields: Record<string, string>) {
  if (!str(values.corporate)) {
    fields.corporate = "Please say whether any owners are legal entities.";
  } else if (values.corporate === "Yes") {
    const n = rowCount(values, "le-corp-count");
    if (n < 1) fields["le-corp-count"] = "Add at least one entity owner (jurisdiction and interest %).";
    let total = 0;
    for (let i = 0; i < n; i += 1) {
      if (!str(values[leCorpJurKey(i)])) fields[leCorpJurKey(i)] = `Select the jurisdiction for entity owner ${i + 1}.`;
      const v = pct(values[leCorpPctKey(i)]);
      if (v === null || v <= 0 || v > 100) {
        fields[leCorpPctKey(i)] = `Enter an interest above 0 and up to 100% for entity owner ${i + 1}.`;
      } else total += v;
    }
    if (total > 100.0001) fields["le-corp-count"] = `Entity interests add up to ${total}% — the total cannot exceed 100%.`;
  }
}

function validateOwnership(values: QuestionnaireValues, pickers: CountryPickers, fields: Record<string, string>) {
  const group = ownershipGroup(values);

  if (group === "company") {
    if (isPublicCompany(values)) {
      if (!str(values["plc-listed"])) fields["plc-listed"] = "Please say whether the company is listed on a stock exchange.";
      else if (values["plc-listed"] === "Yes") {
        if (!isMeaningfulText(values["plc-exchange"])) fields["plc-exchange"] = "Please enter the stock exchange.";
        if (!str(values["plc-ticker"]) && !isMeaningfulText(values["plc-listing-ref"])) {
          fields["plc-ticker"] = "Please enter the ticker or listing reference.";
        }
        const url = str(values["plc-listing-url"]);
        if (url && !WEBSITE_RE.test(url)) fields["plc-listing-url"] = "Please enter a valid listing web address, or leave it blank.";
      }
    }
    if (!listedPlc(values)) {
      validateEntityOwners(values, fields);
      const control = controlMode(values);
      const count = validatePersonRows("bo", values, pickers, fields, {
        percent: !control,
        holding: !control,
        control,
        roleSelect: false,
      });
      if (count < 1) {
        fields["le-bo-count"] = control
          ? "Add at least one person with decision-making control."
          : "Add at least one beneficial owner (name, date of birth, nationality, residence and ownership %).";
      } else if (!control) validatePercentCoverage("bo", values, fields, "Beneficial ownership percentages");
    }
  }

  if (group === "partnership") {
    const route = str(values["le-partner-route"]);
    if (!route) {
      fields["le-partner-route"] = "Choose how to describe the partners' interests: percentages or control.";
    } else {
      validateEntityOwners(values, fields);
      const control = route === "control";
      const count = validatePersonRows("partner", values, pickers, fields, {
        percent: !control,
        holding: !control,
        control,
        roleSelect: false,
      });
      if (count < 1) {
        fields["le-partner-count"] = control
          ? "Add at least one person with decision-making control."
          : "Add at least one partner (name, date of birth, nationality, residence and interest %).";
      } else if (!control) validatePercentCoverage("partner", values, fields, "Partner interests");
    }
  }

  if (group === "nonshare") {
    const count = validatePersonRows("role", values, pickers, fields, {
      percent: false,
      roleSelect: true,
      entityRows: true,
      roles: rolesFor(values),
    });
    if (count < 1) fields["le-role-count"] = "Add at least one controlling role.";
    if (!isMeaningfulText(values["nonshare-structure"], LE_ACTIVITY_MIN_LENGTH)) {
      fields["nonshare-structure"] = "Please describe who controls or governs this entity.";
    }
  }

  if (group === "trust") {
    const count = validatePersonRows("trust", values, pickers, fields, {
      percent: false,
      roleSelect: true,
      entityRows: true,
      roles: rolesFor(values),
    });
    const roles = new Set<string>();
    for (let i = 0; i < count; i += 1) roles.add(str(values[lePersonKey("trust", "role", i)]));
    if (!roles.has("Settlor")) fields["le-trust-count"] = "Add at least one Settlor.";
    else if (!roles.has("Trustee")) fields["le-trust-count"] = "Add at least one Trustee.";
    else if (!roles.has("Beneficiary") && !roles.has("Beneficiary class")) {
      fields["le-trust-count"] = "Add at least one Beneficiary or class of beneficiaries.";
    }
    const protector = str(values["le-trust-protector"]);
    if (!protector) fields["le-trust-protector"] = "Please say whether the trust has a protector.";
    else if (protector === "Yes" && !roles.has("Protector")) {
      fields["le-trust-protector"] = "Add a Protector row, or answer No.";
    }
  }

  // Group membership is separate; group name and the same-institution request are optional.
  if (!str(values.group)) fields.group = "Please say whether the entity is part of a group.";
}

/* ─── Onboarding preferences (CB07) ──────────────────────────────────────── */

function validateOnboarding(values: QuestionnaireValues, fields: Record<string, string>) {
  const v = str(values[LE_REMOTE_KEY]);
  if (!LE_REMOTE_OPTIONS.some((o) => o.value === v)) {
    fields[LE_REMOTE_KEY] = "Please choose how important remote onboarding is to you.";
  }
}

/* ─── Entry points ───────────────────────────────────────────────────────── */

export function validateLegalEntityBankFields(
  step: number,
  values: QuestionnaireValues,
  pickers: CountryPickers
): LeValidationResult | null {
  const fields: Record<string, string> = {};
  // Step 1 is the shared route selector; "1" stays accepted as an alias of Entity details for older callers.
  if (step === LE_STEP.QUICK) validateQuick(values, fields);
  if (step === LE_STEP.AUTHORITY) validateAuthority(values, fields);
  if (step === LE_STEP.ENTITY || step === 1) validateEntity(values, fields);
  if (step === 2) validateActivity(values, fields);
  if (step === 3) validateAccounts(values, pickers, fields);
  if (step === 39) validateCurrentBanking(values, fields);
  if (step === 4) validateOwnership(values, pickers, fields);
  if (step === 5) validateOnboarding(values, fields);
  return finish(fields);
}

export function validateLegalEntityBankStep(
  step: number,
  values: QuestionnaireValues,
  pickers: CountryPickers
): string | null {
  return validateLegalEntityBankFields(step, values, pickers)?.message ?? null;
}

/** Validate every journey step in order; returns the first failing step and result. */
export function validateLegalEntityBankAll(
  values: QuestionnaireValues,
  pickers: CountryPickers
): { step: number; result: LeValidationResult } | null {
  for (const step of LE_BANK_STEPS) {
    const result = validateLegalEntityBankFields(step, values, pickers);
    if (result) return { step, result };
  }
  return null;
}

/** Steps whose custom bank UI replaces the dictionary renderer (the route selector, step 1, is not one). */
export function isLegalEntityBankStep(step: number): boolean {
  return (LE_BANK_STEPS as readonly number[]).includes(step);
}

/** Exported for tests: has Quick Check been run for this draft? */
export function quickCheckRun(values: QuestionnaireValues): boolean {
  return str(values[LE_QC_RUN_AT]) !== "";
}
