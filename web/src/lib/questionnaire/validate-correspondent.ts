import {
  CO_AMOUNT_LIMITS,
  CO_ACCOUNT_SCOPES,
  CO_AMLRO_CHOICES,
  CO_CONTACT_CAPACITIES,
  CO_CONTACT_KEYS as K,
  CO_COUNT_LIMITS,
  CO_MLRO_SHORTCUT_FOR_KEY,
  CO_MLRO_SHORTCUT_KEY,
  CO_OPERATOR_KEY,
  CO_OWNERSHIP_MODEL_KEY,
  CO_QC_KEYS,
  CO_REGULATORY_STATUS,
  CO_SERVICES,
  CO_TOOLS_NEED_KEY,
  CO_UBO_COVERAGE_TARGET,
  activeStructures,
  activeTools,
  clientFundsActive,
  coCurrLevelKey,
  coIsDirector,
  coMulticurrency,
  coNeedsAuthority,
  coSelectedCurrencies,
  coSvcKey,
  coClientTypeKey,
  CO_MULTICURRENCY_LEVEL_KEY,
  coCryptoServiceKey,
  CO_CRYPTO_SERVICES,
  currencyLevel,
  directAccessState,
  flowCountriesKey,
  flowKey,
  flowState,
  invalidCoCurrencies,
  isInstitutionCategoryId,
  normaliseCoCapacity,
  normaliseCountBand,
  otherCurrencyCodes,
  ownershipModel,
  parseJsonList,
  percentageBranch,
  selectedRegionIds,
  websiteUnavailableKey,
  type CoCorporateShareholder,
  type CoExistingProvider,
  type CoFlowScope,
  type CoUbo,
} from "./correspondent-config";
import { isAcceptableName, isPastDate, isValidEmail } from "./pb-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

function str(v: unknown): string {
  return String(v ?? "").trim();
}

function bool(v: unknown): boolean {
  return v === true;
}

function isFiller(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (t.length === 1) return true;
  if (/^(.)\1{2,}$/i.test(t)) return true;
  if (/^(test|asdf|xxx|n\/a|na|none)\s*$/i.test(t)) return true;
  return false;
}

function meaningful(text: string): boolean {
  return !isFiller(text);
}

function isUrl(raw: string): boolean {
  return /^https?:\/\/\S+\.\S+/i.test(raw) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(raw);
}

export type CoValidationResult = {
  message: string;
  fields: Record<string, string>;
  firstField?: string;
};

function fail(fields: Record<string, string>): CoValidationResult | null {
  const keys = Object.keys(fields);
  if (!keys.length) return null;
  return {
    message: fields[keys[0]] ?? "Please complete the required fields.",
    fields,
    firstField: keys[0],
  };
}

/* ─── Active-branch helpers (identical on save, Continue, review, export and matching) ───────────────────────── */

export function activeCorrespondentBranch(values: QuestionnaireValues, pickers: CountryPickers = {}) {
  const category = str(values["co-institution-category"]);
  const incorporation = str(values.incorporation);
  const isCrypto = category === "casp" || category === "vasp";
  const clientFunds = clientFundsActive(values);
  const model = ownershipModel(values);
  return {
    category,
    /** MSB AND Canadian incorporation both apply (CR01.3). */
    isMsbCanada: category === "msb" && /^canada$/i.test(incorporation),
    isCasp: category === "casp",
    isVasp: category === "vasp",
    isCrypto,
    /** MiCA details only for a stated EU crypto activity. */
    micaApplies: isCrypto && str(values["casp-eu"]) === "Yes",
    clientFunds,
    structures: activeStructures(values),
    ownershipModel: model,
    corporateYes: percentageBranch(values) && str(values.corporate) === "Yes",
    groupYes: str(values.group) === "Yes",
    selectedServices: CO_SERVICES.filter((s) => bool(values[coSvcKey(s.id)])),
    /** Concrete ISO codes (EUR/GBP/USD + Other). Multicurrency adds no code and no schedule. */
    selectedCurrencies: coSelectedCurrencies(values, pickers),
    multicurrency: coMulticurrency(values),
    tools: activeTools(values),
    regions: selectedRegionIds(values),
    directAccess: directAccessState(values),
    nestedYes: str(values["fi-downstream"]) === "Yes",
    auditYes: str(values["fi-audit"]) === "Yes",
  };
}

/* ─── Page validators ──────────────────────────────────────────────────────── */

export function validateCorrespondentStep(
  step: number,
  values: QuestionnaireValues,
  pickers: CountryPickers
): string | null {
  return validateCorrespondentFields(step, values, pickers)?.message ?? null;
}

function websiteChecks(values: QuestionnaireValues, fields: Record<string, string>, allowManual: boolean) {
  const website = str(values["fi-website"] ?? values.website);
  const unavailable = bool(values[websiteUnavailableKey()]);
  const manual = bool(values[CO_QC_KEYS.manual]);
  if (!website && !unavailable && !(allowManual && manual)) {
    fields["fi-website"] = allowManual
      ? "Enter the institution website, or choose Continue with manual details."
      : "Enter the institution website, or mark that it is unavailable / under development.";
  }
  if (unavailable && !meaningful(str(values["co-website-reason"]))) {
    fields["co-website-reason"] = "Please explain why the website is unavailable or under development.";
  }
  if (website && !unavailable && !isUrl(website)) {
    fields["fi-website"] = "Please enter a valid website URL.";
  }
}

function identityChecks(values: QuestionnaireValues, fields: Record<string, string>) {
  const category = str(values["co-institution-category"]);
  if (!category || !isInstitutionCategoryId(category)) {
    fields["co-institution-category"] = "Please select an institution category.";
  }
  if (!str(values["company-name"])) fields["company-name"] = "Please enter the registered legal name.";
  if (!str(values.incorporation)) fields.incorporation = "Please select the country of incorporation.";
  if (!str(values.registration) && !bool(values["registration-notissued"])) {
    fields.registration = "Please enter the registration number or mark the identifier exception.";
  }
  if (bool(values["registration-notissued"]) && !meaningful(str(values["registration-exception-reason"]))) {
    fields["registration-exception-reason"] = "Please explain why no official identifier is issued.";
  }
  if (values[CO_QC_KEYS.authSame] === false && !str(values[CO_QC_KEYS.authCountry])) {
    fields[CO_QC_KEYS.authCountry] = "Select the authorisation jurisdiction, or tick that it is the same as incorporation.";
  }
}

export function validateCorrespondentFields(
  step: number,
  values: QuestionnaireValues,
  pickers: CountryPickers
): CoValidationResult | null {
  const fields: Record<string, string> = {};
  const b = activeCorrespondentBranch(values, pickers);

  /* CR00 Quick Check */
  if (step === 70) {
    websiteChecks(values, fields, true);
    identityChecks(values, fields);
    if (!str(values["fi-status"])) {
      fields["fi-status"] = "Please select the regulatory status (Pending authorisation is accepted).";
    }
    const scope = str(values["co-account-scope"]);
    // A legacy `co-client-funds` boolean counts as an answer; a new answer must be one of the two choices.
    if (!CO_ACCOUNT_SCOPES.some((o) => o.id === scope) && values["co-client-funds"] === undefined) {
      fields["co-account-scope"] = "Please choose the requested account scope.";
    }
    if (!["individuals", "businesses", "other_fis"].some((id) => bool(values[coClientTypeKey(id)]))) {
      fields["co-clients"] = "Select at least one underlying client type.";
    }
    if (!b.regions.length) fields[`co-regions`] = "Select where your underlying clients are based.";
    currencyChecks(values, pickers, fields, true);
  }

  /* CR00A Main contact and authority */
  if (step === 71) {
    if (!str(values["company-name"])) fields["company-name"] = "Please enter the applicant legal name.";
    if (!str(values.incorporation)) fields.incorporation = "Please select the country of incorporation.";
    if (!str(values.registration) && !bool(values["registration-notissued"])) {
      fields.registration = "Please enter the registration number or reference.";
    }
    if (!str(values[K.name]) || !isAcceptableName(str(values[K.name]))) {
      fields[K.name] = "Please enter the main contact's full name.";
    }
    if (!isValidEmail(str(values[K.email]))) fields[K.email] = "Please enter a valid contact email.";
    const cap = normaliseCoCapacity(values[K.capacity], values[K.capacityOther]);
    if (!cap.capacity || !(CO_CONTACT_CAPACITIES as readonly string[]).includes(cap.capacity)) {
      fields[K.capacity] = "Please select your capacity in relation to the institution.";
    } else if (cap.capacity === "Other" && !meaningful(cap.other)) {
      fields[K.capacityOther] = "Please describe your capacity.";
    }
    if (values[K.privacyAck] !== true) fields[K.privacyAck] = "Please acknowledge the Privacy Notice to continue.";
    if (coIsDirector(values)) {
      if (values[K.declaration] !== true) fields[K.declaration] = "Please confirm your authority to act for the institution.";
    } else if (coNeedsAuthority(values)) {
      if (!str(values[K.signatoryName])) fields[K.signatoryName] = "Enter the name of the director / authorised signatory who will sign.";
      if (!isValidEmail(str(values[K.signatoryEmail]))) fields[K.signatoryEmail] = "Enter the director / authorised signatory's email address.";
      if (str(values[K.authorityStatus]) !== "accepted") {
        fields["co-authority"] =
          "Authority must be accepted before the questionnaire is unlocked. Upload an authority document or send the limited authorisation for signing.";
      }
    }
  }

  /* CR01 Institution details */
  if (step === 72) {
    websiteChecks(values, fields, false);
    identityChecks(values, fields);
    // Legacy unsupported entity types must be corrected, never silently converted.
    const entity = str(values["entity-type"]);
    if (entity && !/private limited/i.test(entity)) {
      fields["entity-type"] =
        "This route supports incorporated private companies only. Please correct the legal entity type rather than continuing with an unsupported type.";
    }
  }

  /* CR01 Institution profile */
  if (step === 30) {
    if (!b.category) fields["co-institution-category"] = "Institution category is required.";
    const status = str(values["fi-status"]);
    if (!status || !(CO_REGULATORY_STATUS as readonly string[]).includes(status)) {
      fields["fi-status"] = "Please select regulatory status.";
    }
    if (!meaningful(str(values["fi-regulatory"]))) {
      fields["fi-regulatory"] = "Please name the regulator or issuing authority.";
    }
    // A pending application has no reference yet; it is never treated as proof of permission.
    if (!str(values["fi-reference"]) && (status === "Licensed / authorised" || status === "Registered")) {
      fields["fi-reference"] = "Please enter the licence, registration or notification reference.";
    }
    const register = str(values["fi-register-link"]);
    if (register && !isUrl(register)) fields["fi-register-link"] = "Please enter a valid register URL.";
    if (b.isMsbCanada) {
      if (!str(values["msb-office"])) fields["msb-office"] = "Please answer the Canadian staffed-office question.";
      if (!str(values["msb-director"])) fields["msb-director"] = "Please answer the Canadian director question.";
      if (!str(values["msb-boc"])) fields["msb-boc"] = "Please select Bank of Canada PSP registration status.";
    }
    if (b.isCrypto) {
      if (!CO_CRYPTO_SERVICES.some((c) => bool(values[coCryptoServiceKey(c.id)]))) {
        fields["casp-services"] = "Select at least one crypto service you provide.";
      }
      if (!meaningful(str(values["casp-assets"]))) {
        fields["casp-assets"] = "Please describe crypto-assets and networks supported.";
      }
      if (!str(values["casp-eu"])) fields["casp-eu"] = "Please say whether you provide crypto-asset services to clients in the EU.";
      if (b.micaApplies && !str(values["casp-mica"])) fields["casp-mica"] = "Please select MiCA status.";
      if (!str(values["casp-wallets"])) fields["casp-wallets"] = "Please answer the self-hosted wallet question.";
      if (!str(values["casp-travel"])) fields["casp-travel"] = "Please select Travel Rule arrangements.";
      if (!str(values["casp-chain"])) fields["casp-chain"] = "Please select blockchain screening status.";
    }
  }

  /* CR02 Underlying clients */
  if (step === 31) {
    if (!["individuals", "businesses", "other_fis"].some((id) => bool(values[coClientTypeKey(id)]))) {
      fields["co-clients"] = "Select at least one underlying client type.";
    }
    if (!meaningful(str(values["fi-client-profile"]))) {
      fields["fi-client-profile"] = "Please describe main client industries and business activities.";
    }
    if (!b.regions.length) fields["co-regions"] = "Select where your underlying clients are based.";
    const nested = str(values["fi-downstream"]);
    if (!nested) fields["fi-downstream"] = "Please answer the nested institution processing question.";
    if (nested === "Yes" && !meaningful(str(values["fi-downstream-text"]))) {
      fields["fi-downstream-text"] = "Describe those institutions, their countries and the customers they serve.";
    }
    const access = directAccessState(values);
    if (!access) fields[CO_OPERATOR_KEY] = "Please say who will operate the requested account.";
    if (access === "yes" && !meaningful(str(values["co-operator-text"] ?? values["fi-access-text"]))) {
      fields["co-operator-text"] = "Explain how clients would give instructions through the provider and the controls in place.";
    }
  }

  /* CR03 / CR04 / CR10 Services & flows */
  if (step === 32) {
    const scope = str(values["co-account-scope"]);
    if (!CO_ACCOUNT_SCOPES.some((o) => o.id === scope) && values["co-client-funds"] === undefined) {
      fields["co-account-scope"] = "Please choose the requested account scope.";
    }
    if (bool(values[coSvcKey("client_funds_safeguarding")]) && !b.clientFunds) {
      fields["co-account-scope"] =
        "Safeguarding of client funds requires a dedicated client-funds account. Please confirm the client-funds account or remove safeguarding.";
    }
    if (bool(values[coSvcKey("other")]) && !meaningful(str(values["co-svc-other-text"]))) {
      fields["co-svc-other-text"] = "Please describe the other service.";
    }
    currencyChecks(values, pickers, fields, false);
    for (const code of b.selectedCurrencies) {
      validateFlowScope("operating", code, values, pickers, fields);
      if (b.clientFunds) validateFlowScope("client", code, values, pickers, fields);
    }
    const need = str(values[CO_TOOLS_NEED_KEY]);
    if (need === "Yes" && !b.tools.length) {
      fields["co-tools"] = "Select at least one tool or infrastructure need, or answer No.";
    }
  }

  /* CR05 Compliance */
  if (step === 33) {
    const amlro = str(values["fi-mlro"]);
    if (!(CO_AMLRO_CHOICES as readonly string[]).includes(amlro)) {
      fields["fi-mlro"] = "Please select Internal or External MLRO.";
    }
    const incorporation = str(values.incorporation);
    if (bool(values[CO_MLRO_SHORTCUT_KEY])) {
      if (!incorporation) fields[CO_MLRO_SHORTCUT_KEY] = "Select the country of incorporation first.";
      else if (str(values[CO_MLRO_SHORTCUT_FOR_KEY]) !== incorporation) {
        fields[CO_MLRO_SHORTCUT_KEY] = `The incorporation country changed. Please reconfirm that the MLRO is based in ${incorporation}.`;
      }
    } else if (!str(values["fi-mlro-country"])) {
      fields["fi-mlro-country"] = "Please select the country where the MLRO is based.";
    }
    if (!str(values["fi-aml"])) fields["fi-aml"] = "Please answer the documented AML/KYC controls question.";
    const audit = str(values["fi-audit"]);
    if (!audit) fields["fi-audit"] = "Please answer whether a recent independent AML review is available.";
    if (audit === "Yes" && !str(values["fi-audit-year"])) {
      fields["fi-audit-year"] = "Please select the year of the independent AML review.";
    }
  }

  /* Existing relationships: provider details optional, reason required */
  if (step === 39) {
    if (!meaningful(str(values["fi-reason"]))) {
      fields["fi-reason"] = "Please explain why you are seeking this relationship.";
    }
  }

  /* CR06 Ownership & control */
  if (step === 4) validateOwnership(values, pickers, fields);

  return fail(fields);
}

/* ─── currencies ───────────────────────────────────────────────────────────── */

function currencyChecks(
  values: QuestionnaireValues,
  pickers: CountryPickers,
  fields: Record<string, string>,
  quickCheck: boolean
) {
  const concrete = coSelectedCurrencies(values, pickers);
  const others = otherCurrencyCodes(pickers, values);
  const bad = invalidCoCurrencies(others);
  if (bad.length) fields["co-currencies"] = `${bad.join(", ")} ${bad.length > 1 ? "are" : "is"} not an ISO fiat currency code.`;
  if (!concrete.length) {
    fields["co-currencies"] = "Select at least one currency (EUR, GBP, USD or an Other ISO fiat currency).";
  }
  if (coMulticurrency(values) && concrete.length < 2) {
    fields["co-currencies"] =
      "Multicurrency means holding several balances: also select the actual currencies you need (at least two).";
  }
  for (const code of concrete) {
    if (!currencyLevel(values, code)) {
      fields[coCurrLevelKey(code)] = `Choose Must-have or Good to have for ${code}.`;
    }
  }
  if (coMulticurrency(values) && !["required", "preferred"].includes(str(values[CO_MULTICURRENCY_LEVEL_KEY]))) {
    fields[CO_MULTICURRENCY_LEVEL_KEY] = "Choose Must-have or Good to have for Multicurrency.";
  }
  void quickCheck;
}

function validateFlowScope(
  scope: CoFlowScope,
  currency: string,
  values: QuestionnaireValues,
  pickers: CountryPickers,
  fields: Record<string, string>
) {
  for (const dir of ["in", "out"] as const) {
    const state = flowState(values, scope, currency, dir);
    const amount = str(values[flowKey(scope, currency, dir, "amount")]);
    const count = normaliseCountBand(values[flowKey(scope, currency, dir, "count")]);
    const label = `${scope === "operating" ? "Operating" : "Client funds"} ${currency} ${dir === "in" ? "incoming" : "outgoing"}`;
    const stateKey = flowKey(scope, currency, dir, "state");
    if (!state) {
      fields[stateKey] = `${label}: choose Expected activity, No activity or Not yet known.`;
      continue;
    }
    if (state !== "expected") continue;
    if (!CO_AMOUNT_LIMITS[amount]) fields[flowKey(scope, currency, dir, "amount")] = `${label}: select an amount band.`;
    if (!CO_COUNT_LIMITS[count]) fields[flowKey(scope, currency, dir, "count")] = `${label}: select a transaction count band.`;
    const countries = pickers[flowCountriesKey(scope, currency, dir)] ?? [];
    if (!countries.length) {
      fields[flowCountriesKey(scope, currency, dir)] = `${label}: select main ${dir === "in" ? "sending" : "destination"} countries.`;
    }
    if (!meaningful(str(values[flowKey(scope, currency, dir, "purpose")]))) {
      fields[flowKey(scope, currency, dir, "purpose")] = `${label}: enter a meaningful purpose.`;
    }
  }
}

/* ─── ownership ────────────────────────────────────────────────────────────── */

export function uboCoveragePct(ubos: CoUbo[]): number {
  return ubos.reduce((sum, u) => sum + (Number(u.ownership) || 0), 0);
}

function validatePerson(
  row: CoUbo,
  prefix: string,
  fields: Record<string, string>,
  opts: { percentage: boolean; role: boolean }
) {
  if (!str(row.fullName) || !isAcceptableName(str(row.fullName))) {
    fields[`${prefix}-name`] = "Enter the full name (letters, spaces, accents, apostrophes and hyphens are accepted).";
  }
  if (!str(row.dob) || !isPastDate(str(row.dob))) {
    fields[`${prefix}-dob`] = "Enter a valid date of birth in the past.";
  }
  if (opts.percentage) {
    const pct = Number(row.ownership);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      fields[`${prefix}-pct`] = "Beneficial ownership of the applicant company (%) must be a number up to 100.";
    }
    if (row.mode !== "Directly" && row.mode !== "Indirectly") {
      fields[`${prefix}-mode`] = "Select how this ownership is held: Directly or Indirectly.";
    }
  }
  if (opts.role && !str(row.role)) fields[`${prefix}-role`] = "Select the control role.";
  if (!(row.nationalities?.length ?? 0)) fields[`${prefix}-nat`] = "Select nationality or nationalities.";
  if (!str(row.residence)) fields[`${prefix}-res`] = "Select country of residence.";
}

function validateOwnership(values: QuestionnaireValues, pickers: CountryPickers, fields: Record<string, string>) {
  void pickers;
  const model = ownershipModel(values);
  if (!str(values[CO_OWNERSHIP_MODEL_KEY])) {
    fields[CO_OWNERSHIP_MODEL_KEY] = "Please select how the applicant is owned and controlled.";
  }

  if (model === "listed") {
    if (!meaningful(str(values["co-listing-exchange"]))) fields["co-listing-exchange"] = "Enter the stock exchange.";
    if (!meaningful(str(values["co-listing-ticker"]))) fields["co-listing-ticker"] = "Enter the ticker or listing reference.";
    const url = str(values["co-listing-url"]);
    if (url && !isUrl(url)) fields["co-listing-url"] = "Please enter a valid URL.";
  } else if (model === "non_share") {
    const people = parseJsonList<CoUbo>(values["co-ubos"]);
    people.forEach((p) => validatePerson(p, `co-ubo-${p.id}`, fields, { percentage: false, role: true }));
    if (!people.length && !meaningful(str(values["ownership-clarification"]))) {
      fields["ownership-clarification"] =
        "Describe who holds ultimate control (governance, trustee or other roles), or add the control parties.";
    }
  } else {
    const corp = str(values.corporate);
    if (corp !== "Yes" && corp !== "No") fields.corporate = "Please answer whether any shareholders are legal entities.";
    let corpTotal = 0;
    if (corp === "Yes") {
      const corps = parseJsonList<CoCorporateShareholder>(values["co-corporate-shareholders"]);
      if (!corps.length) fields["co-corporate-shareholders"] = "Add at least one corporate shareholder, or answer No.";
      for (const row of corps) {
        if (!meaningful(str(row.name))) fields[`co-corp-${row.id}-name`] = "Enter the shareholder legal name.";
        if (!str(row.jurisdiction)) {
          fields[`co-corp-${row.id}-jurisdiction`] = "Enter the country of incorporation for each corporate shareholder.";
        }
        const pct = Number(row.shareholding);
        if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
          fields[`co-corp-${row.id}-pct`] = "Shareholding in the applicant company (%) must be a number up to 100.";
        } else corpTotal += pct;
      }
      if (corpTotal > 100) fields["co-corporate-shareholders"] = "Corporate shareholding percentages cannot exceed 100% in total.";
    }

    const ubos = parseJsonList<CoUbo>(values["co-ubos"]);
    ubos.forEach((u) => validatePerson(u, `co-ubo-${u.id}`, fields, { percentage: true, role: false }));
    const total = uboCoveragePct(ubos);
    if (total > 100) fields["co-ubos"] = "Beneficial ownership percentages cannot exceed 100% in total.";
    // Company holdings are looked through, never added to natural-person coverage; but a direct holding plus a
    // corporate shareholding must still fit inside the applicant's share capital.
    const direct = ubos.filter((u) => u.mode === "Directly").reduce((s, u) => s + (Number(u.ownership) || 0), 0);
    if (corp === "Yes" && direct + corpTotal > 100 && !fields["co-ubos"]) {
      fields["co-ubos"] = "Direct beneficial owners and corporate shareholders cannot hold more than 100% in total.";
    }
    if (total < CO_UBO_COVERAGE_TARGET && !meaningful(str(values["ownership-clarification"]))) {
      fields["ownership-clarification"] = ubos.length
        ? `Natural-person coverage is below the ${CO_UBO_COVERAGE_TARGET}% initial assessment target. Provide a meaningful explanation, or add further beneficial owners.`
        : "Add the natural-person beneficial owners, or explain the ownership and control structure (no owners are invented).";
    }
  }

  const group = str(values.group);
  if (group !== "Yes" && group !== "No") fields.group = "Please answer whether the company is part of a group.";
}

/* ─── whole-assessment validation (Check results, server confirm, export) ───────────────────────────────── */

export const CO_VALIDATED_PAGES: readonly number[] = [70, 71, 72, 30, 31, 32, 33, 39, 4];

export function validateCorrespondentAll(
  values: QuestionnaireValues,
  pickers: CountryPickers
): { step: number; result: CoValidationResult } | null {
  for (const step of CO_VALIDATED_PAGES) {
    const result = validateCorrespondentFields(step, values, pickers);
    if (result) return { step, result };
  }
  return null;
}

/** Existing-provider rows that carry any detail (empty rows are dropped from every active output). */
export function activeExistingProviders(values: QuestionnaireValues): CoExistingProvider[] {
  return parseJsonList<CoExistingProvider>(values["co-existing-providers"]).filter(
    (p) => str(p.name) || str(p.country) || str(p.status)
  );
}