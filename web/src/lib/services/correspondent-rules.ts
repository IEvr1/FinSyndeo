/**
 * Server-side Correspondent / Payment Account rules (CR07, CR09, CR11).
 *
 * Page validators are never the only line of defence: before an assessment is confirmed for screening every active
 * page is validated again with the same active-branch helpers the browser uses. Saving a draft stays possible on any
 * page so progress is never lost.
 */

import { validateCorrespondentAll } from "@/lib/questionnaire/validate-correspondent";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

type TypedLike = {
  wizardDraft?: { values?: QuestionnaireValues; pickers?: CountryPickers; page?: number };
  context?: { fieldValues?: QuestionnaireValues; countryPickers?: CountryPickers };
};

export class CorrespondentRuleError extends Error {
  code: string;
  fields: Record<string, string>;
  constructor(code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

function recordOf(typed: unknown): { values: QuestionnaireValues; pickers: CountryPickers; page: number | null } | null {
  const t = (typed ?? {}) as TypedLike;
  const values = (t.wizardDraft?.values ?? t.context?.fieldValues ?? {}) as QuestionnaireValues;
  if (String(values.applicant ?? "") !== "institution") return null;
  return {
    values,
    pickers: (t.wizardDraft?.pickers ?? t.context?.countryPickers ?? {}) as CountryPickers,
    page: t.wizardDraft ? Number(t.wizardDraft.page ?? 0) : null,
  };
}

export function isCorrespondentTyped(typed: unknown): boolean {
  return recordOf(typed) !== null;
}

/** Throws {@link CorrespondentRuleError} when the typed record may not be confirmed for screening. */
export function assertCorrespondentServerRules(typed: unknown, stage: "draft" | "confirm"): void {
  const rec = recordOf(typed);
  if (!rec) return;
  // A draft saved from a full typed record (no wizard page) is a submission: treat it as the confirm stage.
  const full = stage === "confirm" || rec.page === null;
  if (!full) return;
  const failing = validateCorrespondentAll(rec.values, rec.pickers);
  if (failing) throw new CorrespondentRuleError("VALIDATION", failing.result.message, failing.result.fields);
}
