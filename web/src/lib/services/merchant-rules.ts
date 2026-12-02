/**
 * Server-side merchant acquiring rules (MC08.1, MC11.3).
 *
 * The page validators are never the only line of defence:
 *  - the applicant must already have a bank account in its own legal name before the assessment can go past
 *    Settlement (also when crypto settlement is requested);
 *  - every active questionnaire page is re-validated before an assessment is confirmed for screening.
 * Saving a draft ON the Settlement page stays possible so the acquiring draft is preserved.
 */

import {
  MERCHANT_FULL_QUESTIONNAIRE_PAGES,
  MERCHANT_OWN_BANK_BLOCK,
  MERCHANT_OWN_BANK_KEY,
  MERCHANT_STEP,
} from "@/lib/questionnaire/merchant-config";
import { validateMerchantAll } from "@/lib/questionnaire/validate-merchant";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

type TypedLike = {
  wizardDraft?: { values?: QuestionnaireValues; pickers?: CountryPickers; page?: number };
  context?: { fieldValues?: QuestionnaireValues; countryPickers?: CountryPickers };
};

export class MerchantRuleError extends Error {
  code: string;
  fields: Record<string, string>;
  constructor(code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

function recordOf(typed: unknown): {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  page: number | null;
} | null {
  const t = (typed ?? {}) as TypedLike;
  const values = (t.wizardDraft?.values ?? t.context?.fieldValues ?? {}) as QuestionnaireValues;
  const accountType = String(values["account-type"] ?? "");
  if (String(values.applicant ?? "") !== "company" || (accountType !== "merchant" && accountType !== "both")) return null;
  return {
    values,
    pickers: (t.wizardDraft?.pickers ?? t.context?.countryPickers ?? {}) as CountryPickers,
    page: t.wizardDraft ? Number(t.wizardDraft.page ?? 0) : null,
  };
}

export function isMerchantTyped(typed: unknown): boolean {
  return recordOf(typed) !== null;
}

/** Pages after Settlement in the merchant flow. */
const AFTER_SETTLEMENT = new Set<number>([MERCHANT_STEP.ownership, MERCHANT_STEP.review]);

/** Throws {@link MerchantRuleError} when the typed record may not be saved/confirmed. */
export function assertMerchantServerRules(typed: unknown, stage: "draft" | "confirm"): void {
  const rec = recordOf(typed);
  if (!rec) return;
  const own = String(rec.values[MERCHANT_OWN_BANK_KEY] ?? "").trim();
  // A draft saved from a full typed record (no wizard page) is a submission: treat it as the confirm stage.
  const full = stage === "confirm" || rec.page === null;
  const pastSettlement = full || (rec.page !== null && AFTER_SETTLEMENT.has(rec.page));
  if (pastSettlement && own !== "Yes") {
    throw new MerchantRuleError("OWN_BANK_REQUIRED", MERCHANT_OWN_BANK_BLOCK, {
      [MERCHANT_OWN_BANK_KEY]: MERCHANT_OWN_BANK_BLOCK,
    });
  }
  if (full) {
    const failing = validateMerchantAll(rec.values, rec.pickers);
    if (failing) {
      throw new MerchantRuleError("VALIDATION", failing.result.message, failing.result.fields);
    }
  }
}

export { MERCHANT_FULL_QUESTIONNAIRE_PAGES };
