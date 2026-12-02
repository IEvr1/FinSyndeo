import {
  PB_FX_REASONS,
  PB_INCOMING_PURPOSES,
  PB_MIN_PLACEMENT_EUR,
  PB_OUTGOING_PURPOSES,
  PB_WEALTH_SOURCES,
  PB_CRYPTO_REASONS,
  amountInPlacementBand,
  currLevelKey,
  cxReasonKey,
  fxReasonKey,
  inAmountKey,
  inCountKey,
  inPurposeKey,
  inStateKey,
  outAmountKey,
  outCountKey,
  outPurposeKey,
  outStateKey,
  placementBandById,
  svcKey,
  wealthKey,
} from "./private-banking-config";
import {
  PB_MULTICURRENCY_KEY,
  isAcceptableName,
  isPastDate,
  isValidEmail,
  parseFxRows,
  pbFxApplies,
  pbSelectedCurrencies,
} from "./pb-helpers";
import type { CountryPickers, QuestionnaireValues } from "./types";

function str(v: unknown): string {
  return String(v ?? "").trim();
}

function bool(v: unknown): boolean {
  return v === true;
}

export type PbValidationResult = {
  message: string;
  fields: Record<string, string>;
  firstField?: string;
};

/** Steps owned by the private-banking validator (includes Quick Check 19, contact 24, FX/crypto 25). */
export const PB_VALIDATED_STEPS = [19, 20, 21, 22, 23, 24, 25] as const;

export function isPbValidatedStep(step: number): boolean {
  return (PB_VALIDATED_STEPS as readonly number[]).includes(step);
}

export function validatePrivateBankingStep(
  step: number,
  values: QuestionnaireValues,
  pickers: CountryPickers
): string | null {
  const result = validatePrivateBankingFields(step, values, pickers);
  return result?.message ?? null;
}

function validateCurrencies(
  values: QuestionnaireValues,
  pickers: CountryPickers,
  fields: Record<string, string>
) {
  const codes = pbSelectedCurrencies(values, pickers);
  if (!codes.length) {
    fields["pb-currencies"] =
      "Select at least one actual currency. Multicurrency alone is not a currency.";
    return;
  }
  if (bool(values[PB_MULTICURRENCY_KEY]) && codes.length < 2) {
    fields["pb-currencies"] =
      "Multicurrency holds several balances in one account — select at least two currencies.";
  }
  for (const code of codes) {
    const level = str(values[currLevelKey(code)]) || "preferred";
    if (level !== "required" && level !== "preferred") {
      fields[`pb-curr-level:${code}`] = `Choose Must-have or Good to have for ${code}.`;
    }
  }
}

export function validatePrivateBankingFields(
  step: number,
  values: QuestionnaireValues,
  pickers: CountryPickers
): PbValidationResult | null {
  const fields: Record<string, string> = {};

  // PB01 — Quick Check (same predicates for both modes).
  if (step === 19) {
    if (!(pickers["pb-nationality"]?.length ?? 0)) {
      fields["pb-nationality"] = "Please select at least one nationality.";
    }
    if (!str(values["pb-residence"])) fields["pb-residence"] = "Please select your country of residence.";
    if (!(pickers["pb-tax"]?.length ?? 0)) {
      fields["pb-tax"] = "Please select at least one country of tax residence.";
    }
    const band = placementBandById(str(values["pb-placement-band"]));
    if (!band) fields["pb-placement-band"] = "Please choose your expected placement band.";
    if (!str(values["pb-wealth-main"])) fields["pb-wealth-main"] = "Please choose your main source of wealth.";
    validateCurrencies(values, pickers, fields);
  }

  // PB02 — main contact and written authority.
  if (step === 24) {
    const who = str(values["pb-who"]);
    if (who !== "self" && who !== "representative") {
      fields["pb-who"] = "Please tell us who is completing this assessment.";
    }
    if (!isAcceptableName(str(values["pb-contact-name"]))) {
      fields["pb-contact-name"] = "Please enter the main contact name.";
    }
    if (!isValidEmail(str(values["pb-contact-email"]))) {
      fields["pb-contact-email"] = "Please enter a valid main contact email.";
    }
    if (!bool(values["pb-privacy-ack"])) {
      fields["pb-privacy-ack"] = "Please acknowledge the Privacy Notice.";
    }
    if (who === "representative") {
      if (!str(values["pb-rep-capacity"])) fields["pb-rep-capacity"] = "Please state your capacity.";
      if (str(values["pb-rep-capacity"]) === "Other" && !str(values["pb-rep-capacity-other"])) {
        fields["pb-rep-capacity-other"] = "Please describe your capacity.";
      }
      if (!isAcceptableName(str(values["pb-client-name"]))) {
        fields["pb-client-name"] = "Please enter the client's full name.";
      }
      if (!isValidEmail(str(values["pb-client-email"]))) {
        fields["pb-client-email"] = "Please enter the client's own email address.";
      } else if (
        str(values["pb-client-email"]).toLowerCase() === str(values["pb-contact-email"]).toLowerCase()
      ) {
        fields["pb-client-email"] =
          "The client's email must be different from your own contact email.";
      }
      // A representative's declaration alone never unlocks the questionnaire; status comes from the server.
      if (str(values["pb-authority-status"]) !== "accepted") {
        fields["pb-authority"] =
          "Written authority from the client must be accepted before you can continue to the full questionnaire.";
      }
    }
  }

  // PB03 — personal details.
  if (step === 20) {
    if (!isAcceptableName(str(values["pb-name"]))) fields["pb-name"] = "Please enter your name.";
    if (!isAcceptableName(str(values["pb-surname"]))) fields["pb-surname"] = "Please enter your surname.";
    if (!isPastDate(str(values["pb-dob"]))) fields["pb-dob"] = "Please enter a valid date of birth in the past.";
    if (!isValidEmail(str(values["pb-email"]))) {
      fields["pb-email"] = "Please enter a valid email address for the applicant record.";
    }
    if (!(pickers["pb-nationality"]?.length ?? 0)) {
      fields["pb-nationality"] = "Please select at least one nationality.";
    }
    if (!str(values["pb-residence"])) fields["pb-residence"] = "Please select your country of residence.";
    if (!(pickers["pb-tax"]?.length ?? 0)) {
      fields["pb-tax"] = "Please select all countries where you are tax resident.";
    }
  }

  // PB04 — banking needs and existing relationships.
  if (step === 21) {
    if (bool(values[svcKey("other")]) && !str(values["pb-needs-text"])) {
      fields["pb-needs-text"] = "Please describe the other additional service you need.";
    }
    const raw = str(values["pb-transfer"]);
    if (!raw) {
      fields["pb-transfer"] = "Please enter the amount you expect to place (EUR equivalent).";
    } else {
      const amount = Number(raw);
      if (!Number.isFinite(amount) || amount < 0) {
        fields["pb-transfer"] = "Please enter a valid EUR-equivalent placement amount.";
      } else if (amount < PB_MIN_PLACEMENT_EUR) {
        fields["pb-transfer"] = "The minimum expected placement is €50,000 (EUR equivalent).";
      } else {
        const band = placementBandById(str(values["pb-placement-band"]));
        if (band && band.min !== null && !amountInPlacementBand(amount, band)) {
          fields["pb-transfer"] =
            `This amount is outside the Quick Check band (${band.label}). Update the amount or return to Quick Check.`;
        }
      }
    }
    const inv = str(values["pb-investment"]);
    if (inv) {
      const n = Number(inv);
      if (!Number.isFinite(n) || n < 0) fields["pb-investment"] = "Please enter a valid investment amount.";
    }
    validateCurrencies(values, pickers, fields);
    if (str(values["pb-language"]) === "Other" && !str(values["pb-language-other"])) {
      fields["pb-language-other"] = "Please name the other language.";
    }
  }

  // PB05 (background) — professional status and wealth.
  if (step === 22) {
    if (!str(values["pb-occupation"])) fields["pb-occupation"] = "Please select your current professional status.";
    if (values["pb-occupation"] === "Other" && !str(values["pb-occupation-other"])) {
      fields["pb-occupation-other"] = "Please briefly describe your professional status.";
    }
    const anyWealth = PB_WEALTH_SOURCES.some((s) => bool(values[wealthKey(s.id)]));
    if (!anyWealth) fields["pb-wealth"] = "Please select at least one source of wealth.";
    if (bool(values[wealthKey("other")]) && !str(values["pb-wealth-other-text"])) {
      fields["pb-wealth-other-text"] = "Please describe how your wealth was accumulated.";
    }
  }

  // PB05 — initial funding and transfers.
  if (step === 23) {
    const method = str(values["pb-fund-method"]);
    if (!method) fields["pb-fund-method"] = "Please choose how you will fund the account.";

    if (method === "bank_transfer") {
      const own = str(values["pb-own-funds"]);
      if (!own) fields["pb-own-funds"] = "Please tell us whose account the funds will come from.";
      if (own === "No") {
        if (!str(values["pb-third-party-relationship"])) {
          fields["pb-third-party-relationship"] = "Please select the sender's relationship to you.";
        }
        if (
          values["pb-third-party-relationship"] === "Other" &&
          !str(values["pb-third-party-relationship-other"])
        ) {
          fields["pb-third-party-relationship-other"] = "Please describe the relationship.";
        }
        if (!str(values["pb-third-party-reason"])) {
          fields["pb-third-party-reason"] = "Please provide a brief reason for third-party funding.";
        }
        // Sender name is optional (PB05 acceptance check).
      }
    }

    if (method === "crypto_wallet") {
      const origin = str(values["pb-crypto-origin"]);
      if (!origin) fields["pb-crypto-origin"] = "Please say whether the funds are at an exchange/platform or a self-custody wallet.";
      if (origin === "exchange" && !str(values["pb-crypto-platform"])) {
        fields["pb-crypto-platform"] = "Please name the exchange / platform.";
      }
      const conv = str(values["pb-crypto-conversion"]);
      if (!conv) fields["pb-crypto-conversion"] = "Please choose how the funds will arrive.";
      if (conv === "fiat" && !str(values["pb-crypto-fiat-currency"])) {
        fields["pb-crypto-fiat-currency"] = "Please choose the receiving currency.";
      }
      if (conv === "direct") {
        if (!str(values["pb-crypto-asset"])) fields["pb-crypto-asset"] = "Please name the crypto asset.";
        if (!str(values["pb-crypto-network"])) fields["pb-crypto-network"] = "Please name the network.";
      }
    }

    const codes = pbSelectedCurrencies(values, pickers);
    let anyIn = false;
    let anyOut = false;
    for (const code of codes) {
      for (const dir of ["in", "out"] as const) {
        const stateKey = dir === "in" ? inStateKey(code) : outStateKey(code);
        const state = str(values[stateKey]);
        if (!state) {
          fields[stateKey] = `Choose expected, none or not yet known for ${dir === "in" ? "incoming" : "outgoing"} ${code}.`;
          continue;
        }
        if (state !== "expected") continue;
        if (dir === "in") anyIn = true;
        else anyOut = true;
        const countKey = dir === "in" ? inCountKey(code) : outCountKey(code);
        const amountKey = dir === "in" ? inAmountKey(code) : outAmountKey(code);
        if (!str(values[countKey])) {
          fields[countKey] = `Select expected ${dir === "in" ? "incoming" : "outgoing"} transfers per month for ${code}.`;
        }
        if (!str(values[amountKey])) {
          fields[amountKey] = `Select expected ${dir === "in" ? "incoming" : "outgoing"} amount per month for ${code}.`;
        }
      }
    }
    if (anyIn) {
      if (!(pickers["pb-incoming"]?.length ?? 0)) fields["pb-incoming"] = "Please select the main countries funds come from.";
      if (!PB_INCOMING_PURPOSES.some((p) => bool(values[inPurposeKey(p.id)]))) {
        fields["pb-in-purposes"] = "Select at least one purpose of incoming transfers.";
      }
      if (bool(values[inPurposeKey("other")]) && !str(values["pb-in-purpose-other"])) {
        fields["pb-in-purpose-other"] = "Please specify the other incoming purpose.";
      }
    }
    if (anyOut) {
      if (!(pickers["pb-outgoing"]?.length ?? 0)) fields["pb-outgoing"] = "Please select the main countries funds are sent to.";
      if (!PB_OUTGOING_PURPOSES.some((p) => bool(values[outPurposeKey(p.id)]))) {
        fields["pb-out-purposes"] = "Select at least one purpose of outgoing transfers.";
      }
      if (bool(values[outPurposeKey("other")]) && !str(values["pb-out-purpose-other"])) {
        fields["pb-out-purpose-other"] = "Please specify the other outgoing purpose.";
      }
    }
  }

  // PB06 — FX and crypto account activity.
  if (step === 25) {
    if (pbFxApplies(values, pickers)) {
      const fx = str(values["pb-fx"]);
      if (!fx) fields["pb-fx"] = "Please say whether you expect to exchange currencies.";
      if (fx === "Yes") {
        const rows = parseFxRows(values);
        rows.forEach((r, i) => {
          if (!r.source) fields[`pb-fx-source:${i}`] = "Choose the source currency.";
          if (!r.target) fields[`pb-fx-target:${i}`] = "Choose the target currency.";
          if (r.source && r.target && r.source === r.target) {
            fields[`pb-fx-target:${i}`] = "Source and target currencies must differ.";
          }
          const vol = Number(r.volume);
          if (!r.volume || !Number.isFinite(vol) || vol <= 0) {
            fields[`pb-fx-volume:${i}`] = "Enter a positive monthly volume in the source currency.";
          }
          if (!r.count) fields[`pb-fx-count:${i}`] = "Choose the number of exchanges per month.";
        });
        if (!PB_FX_REASONS.some((r) => bool(values[fxReasonKey(r.id)]))) {
          fields["pb-fx-reasons"] = "Select at least one reason for exchanging currencies.";
        }
        if (bool(values[fxReasonKey("other")]) && !str(values["pb-fx-reason-other"])) {
          fields["pb-fx-reason-other"] = "Please explain the other reason.";
        }
      }
    }

    const cx = str(values["pb-cx"]);
    if (!cx) fields["pb-cx"] = "Please say whether you want to convert funds into crypto for your own wallet.";
    if (cx === "Yes") {
      if (!str(values["pb-cx-fiat"])) fields["pb-cx-fiat"] = "Please choose the fiat currency.";
      if (!str(values["pb-cx-asset"])) fields["pb-cx-asset"] = "Please name the crypto asset.";
      if (!str(values["pb-cx-destination"])) fields["pb-cx-destination"] = "Please choose the destination.";
      if (str(values["pb-cx-destination"]) === "exchange" && !str(values["pb-cx-platform"])) {
        fields["pb-cx-platform"] = "Please name the exchange / platform.";
      }
      const amt = Number(str(values["pb-cx-amount"]));
      if (!str(values["pb-cx-amount"]) || !Number.isFinite(amt) || amt <= 0) {
        fields["pb-cx-amount"] = "Enter a positive monthly fiat amount.";
      }
      if (!str(values["pb-cx-count"])) fields["pb-cx-count"] = "Choose the number of transfers per month.";
      if (!PB_CRYPTO_REASONS.some((r) => bool(values[cxReasonKey(r.id)]))) {
        fields["pb-cx-reasons"] = "Select at least one reason.";
      }
      if (bool(values[cxReasonKey("other")]) && !str(values["pb-cx-reason-other"])) {
        fields["pb-cx-reason-other"] = "Please explain the other reason.";
      }
      if (!bool(values["pb-cx-own-wallet"])) {
        fields["pb-cx-own-wallet"] = "Please confirm the wallet belongs to you.";
      }
    }
  }

  const keys = Object.keys(fields);
  if (!keys.length) return null;
  const firstField = keys[0];
  const message =
    keys.length === 1
      ? fields[firstField]
      : `Please complete ${keys.length} required items below. First: ${fields[firstField]}`;
  return { message, fields, firstField };
}
