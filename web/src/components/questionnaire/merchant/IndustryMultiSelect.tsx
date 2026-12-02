"use client";

import { INDUSTRY_CATALOGUE } from "@/lib/catalogues/industries";

type Props = {
  id: string;
  label?: string;
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
  hint?: string;
};

/** G08 shared multi-select industry catalogue: no generic Other option; every selection keeps its stable id. */
export function IndustryMultiSelect({ id, label = "Industries", value, onChange, error, hint }: Props) {
  return (
    <fieldset className="field" data-field={id}>
      <legend className="field-label">{label}</legend>
      {hint && <p className="hint mb-2">{hint}</p>}
      <div className="checks-grid">
        {INDUSTRY_CATALOGUE.map((i) => (
          <label key={i.id} className="checkline">
            <input
              type="checkbox"
              checked={value.includes(i.id)}
              onChange={(e) => onChange(e.target.checked ? [...value, i.id] : value.filter((x) => x !== i.id))}
            />
            <span>{i.label}</span>
          </label>
        ))}
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
