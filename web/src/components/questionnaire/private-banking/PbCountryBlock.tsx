"use client";

import { CountryMultiSelect } from "@/components/questionnaire/CountryMultiSelect";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { addTaxResidence, removeTaxResidence } from "@/lib/questionnaire/pb-helpers";
import type { CountryPickers, FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { FieldError } from "./shared";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onChange: (key: string, value: FieldValue) => void;
  onPickerChange: (id: string, list: string[]) => void;
  fieldErrors?: Record<string, string>;
};

/**
 * PB01 / PB03 shared country order: Nationality / nationalities, Country of residence,
 * Country / countries of tax residence. One picker opens at a time (CountryMultiSelect handles Escape/outside click).
 */
export function PbCountryBlock({ values, pickers, onChange, onPickerChange, fieldErrors }: Props) {
  const nationalities = pickers["pb-nationality"] ?? [];
  const tax = pickers["pb-tax"] ?? [];
  const residence = String(values["pb-residence"] ?? "");
  const singleNat = nationalities.length === 1 ? nationalities[0] : "";

  return (
    <>
      <div data-field="pb-nationality">
        <CountryMultiSelect
          id="pb-nationality"
          label="Nationality / nationalities"
          required
          value={nationalities}
          onChange={(next) => onPickerChange("pb-nationality", next)}
        />
        <FieldError id="pb-nationality" errors={fieldErrors} />
      </div>

      <div data-field="pb-residence">
        <CountrySearchSelect
          id="pb-residence"
          label="Country of residence"
          required
          value={residence}
          onChange={(v) => onChange("pb-residence", v)}
        />
        <FieldError id="pb-residence" errors={fieldErrors} />
      </div>
      {singleNat && (
        <label className="checkline">
          <input
            type="checkbox"
            checked={residence === singleNat}
            onChange={(e) => {
              if (e.target.checked) onChange("pb-residence", singleNat);
              else if (residence === singleNat) onChange("pb-residence", "");
            }}
          />
          <span>I also live in {singleNat}</span>
        </label>
      )}

      {residence && (
        <label className="checkline">
          <input
            type="checkbox"
            checked={tax.includes(residence)}
            onChange={(e) =>
              onPickerChange(
                "pb-tax",
                e.target.checked ? addTaxResidence(tax, residence) : removeTaxResidence(tax, residence)
              )
            }
          />
          <span>{residence} is one of my countries of tax residence</span>
        </label>
      )}
      <div data-field="pb-tax">
        <CountryMultiSelect
          id="pb-tax"
          label="Country / countries of tax residence"
          required
          value={tax}
          onChange={(next) => onPickerChange("pb-tax", next)}
        />
        <FieldError id="pb-tax" errors={fieldErrors} />
      </div>
      <p className="text-sm text-[var(--muted)]">
        Select every country where you are tax resident. Shortcuts add one country and keep your other selections.
      </p>
    </>
  );
}
