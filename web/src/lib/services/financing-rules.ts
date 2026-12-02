/**
 * Server-side Financing rules (FN01, FN15).
 *
 * The page validators are never the only line of defence:
 *  - FN01: only Private limited company, Partnership and LLP can go past Entity details or be confirmed, including
 *    restored drafts and direct API requests. An unsupported earlier draft is preserved (pages up to Entity details can
 *    still be saved) but cannot proceed;
 *  - FN15: every active questionnaire page is re-validated before an assessment is confirmed for screening.
 */

import { FINANCE_SCOPE_MESSAGE, FINANCE_STEP } from "@/lib/questionnaire/financing-config";
import { financeEntityTypeOf } from "@/lib/questionnaire/financing-helpers";
import { validateFinancingAll } from "@/lib/questionnaire/validate-financing";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

type TypedLike = {
  wizardDraft?: { values?: QuestionnaireValues; pickers?: CountryPickers; page?: number };
  context?: { fieldValues?: QuestionnaireValues; countryPickers?: CountryPickers };
};

export class FinancingRuleError extends Error {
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
  if (String(values.applicant ?? "") !== "company" || String(values["account-type"] ?? "") !== "financing") return null;
  return {
    values,
    pickers: (t.wizardDraft?.pickers ?? t.context?.countryPickers ?? {}) as CountryPickers,
    page: t.wizardDraft ? Number(t.wizardDraft.page ?? 0) : null,
  };
}

export function isFinancingTyped(typed: unknown): boolean {
  return recordOf(typed) !== null;
}

/**
 * FN16.2: identity, ownership, activity and authority facts. A change to any of them after the revision was confirmed
 * returns the affected revision to manual review (the released decision no longer covers the changed facts).
 */
export function financingMaterialFingerprint(typed: unknown): string | null {
  const rec = recordOf(typed);
  if (!rec) return null;
  const v = rec.values;
  const pick = (k: string) => String(v[k] ?? "").trim().toLowerCase();
  const parts = [
    // identity
    pick("company-name"),
    pick("registration"),
    pick("incorporation"),
    pick("incorporation-date"),
    pick("entity-type"),
    // activity
    pick("activity"),
    pick("website"),
    JSON.stringify((rec.pickers["finance-industries"] ?? []).slice().sort()),
    pick("licence"),
    pick("licence-name"),
    pick("licence-number"),
    pick("licence-jurisdiction"),
    // ownership and control
    pick("finance-persons"),
    pick("finance-entity-holders"),
    pick("finance-fixed-interests"),
    pick("corporate"),
    pick("group"),
    // authority
    pick("contact-name"),
    pick("representative-role"),
    pick("representative-role-other"),
    pick("finance-signatory-name"),
    pick("finance-signatory-email"),
  ];
  return parts.join("|");
}

export function financingMaterialChanged(previous: unknown, next: unknown): boolean {
  const a = financingMaterialFingerprint(previous);
  const b = financingMaterialFingerprint(next);
  return a !== null && b !== null && a !== b;
}

/** Pages beyond Entity details in the financing flow (Quick Check, contact and entity pages stay editable). */
const BEYOND_ENTITY = new Set<number>([
  FINANCE_STEP.business,
  FINANCE_STEP.need,
  FINANCE_STEP.project,
  FINANCE_STEP.security,
  FINANCE_STEP.banking,
  FINANCE_STEP.ownership,
  FINANCE_STEP.language,
  FINANCE_STEP.review,
]);

/** Throws {@link FinancingRuleError} when the typed record may not be saved/confirmed. */
export function assertFinancingServerRules(typed: unknown, stage: "draft" | "confirm"): void {
  const rec = recordOf(typed);
  if (!rec) return;
  // A draft saved from a full typed record (no wizard page) is a submission: treat it as the confirm stage.
  const full = stage === "confirm" || rec.page === null;
  const beyond = full || (rec.page !== null && BEYOND_ENTITY.has(rec.page));
  const et = financeEntityTypeOf(rec.values);
  if (beyond && et.raw && !et.allowed) {
    throw new FinancingRuleError("FINANCING_SCOPE", FINANCE_SCOPE_MESSAGE, { "entity-type": FINANCE_SCOPE_MESSAGE });
  }
  if (full) {
    if (!et.raw) {
      throw new FinancingRuleError("FINANCING_SCOPE", "Please select the legal entity type.", {
        "entity-type": "Please select the legal entity type.",
      });
    }
    const failing = validateFinancingAll(rec.values, rec.pickers);
    if (failing) throw new FinancingRuleError("VALIDATION", failing.result.message, failing.result.fields);
  }
}
