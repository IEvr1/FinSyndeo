"use client";

import { correspondentSummary } from "@/lib/questionnaire/correspondent-summary";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onEdit: (step: number) => void;
};

/**
 * CR07.2 — compact editable rows for ACTIVE answers only: early contact and authority, institution permissions,
 * regions/access, tools, multicurrency, account-specific flows and named owners. Hidden or retired fields are omitted.
 */
export function CorrespondentSummary({ values, pickers, onEdit }: Props) {
  const sections = correspondentSummary(values, pickers);
  return (
    <>
      {sections.map((section) => (
        <section key={section.step} className="panel summary-card">
          <header className="flex justify-between items-center gap-3 mb-3">
            <h2 className="mt-0">{section.title}</h2>
            <button type="button" className="mini" onClick={() => onEdit(section.step)}>
              Edit
            </button>
          </header>
          <dl className="summary">
            {section.rows.map((row) => (
              <div key={row.label} className="summary-row">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  );
}
