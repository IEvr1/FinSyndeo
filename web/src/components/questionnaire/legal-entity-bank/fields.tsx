"use client";

import { useMemo, useState, type ReactNode } from "react";
import { INDUSTRY_CATALOGUE } from "@/lib/catalogues/industries";

export type Errors = Record<string, string> | undefined;

export function LevelToggle({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="level-toggle" role="group" aria-label={`Priority for ${name}`}>
      <label>
        <input type="radio" name={name} checked={value === "required"} onChange={() => onChange("required")} />
        Must-have
      </label>
      <label>
        <input type="radio" name={name} checked={value !== "required"} onChange={() => onChange("preferred")} />
        Good to have
      </label>
    </div>
  );
}

export function FieldError({ id, errors }: { id: string; errors: Errors }) {
  const msg = errors?.[id];
  if (!msg) return null;
  return (
    <p className="field-error" id={`${id}-error`} role="alert">
      {msg}
    </p>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-[var(--muted)] mt-1">{children}</p>;
}

export function TextField({
  id,
  label,
  value,
  onChange,
  errors,
  type = "text",
  placeholder,
  hint,
  multiline,
  max,
}: {
  id: string;
  label: string;
  value: unknown;
  onChange: (v: string) => void;
  errors: Errors;
  type?: string;
  placeholder?: string;
  hint?: string;
  multiline?: boolean;
  max?: string;
}) {
  return (
    <label className="field" data-field={id}>
      <span>{label}</span>
      {multiline ? (
        <textarea value={String(value ?? "")} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input
          type={type}
          value={String(value ?? "")}
          placeholder={placeholder}
          max={max}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {hint && <Hint>{hint}</Hint>}
      <FieldError id={id} errors={errors} />
    </label>
  );
}

export function SelectField({
  id,
  label,
  value,
  options,
  onChange,
  errors,
}: {
  id: string;
  label: string;
  value: unknown;
  options: ReadonlyArray<string | { value: string; label: string }>;
  onChange: (v: string) => void;
  errors: Errors;
}) {
  return (
    <label className="field" data-field={id}>
      <span>{label}</span>
      <select value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
        <option value="">Select…</option>
        {options.map((o) => {
          const v = typeof o === "string" ? o : o.value;
          const l = typeof o === "string" ? o : o.label;
          return (
            <option key={v} value={v}>
              {l}
            </option>
          );
        })}
      </select>
      <FieldError id={id} errors={errors} />
    </label>
  );
}

export function RadioList({
  id,
  legend,
  name,
  value,
  options,
  onChange,
  errors,
}: {
  id: string;
  legend: string;
  name: string;
  value: unknown;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (v: string) => void;
  errors: Errors;
}) {
  return (
    <fieldset className="mb-4" data-field={id}>
      <legend className="field-label">{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="checkline">
          <input type="radio" name={name} checked={String(value ?? "") === o.value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
      <FieldError id={id} errors={errors} />
    </fieldset>
  );
}

export function YesNo({
  id,
  label,
  value,
  onChange,
  errors,
  options = ["Yes", "No"],
}: {
  id: string;
  label: string;
  value: unknown;
  onChange: (v: string) => void;
  errors: Errors;
  options?: ReadonlyArray<string>;
}) {
  return (
    <RadioList
      id={id}
      legend={label}
      name={id}
      value={value}
      options={options.map((o) => ({ value: o, label: o }))}
      onChange={onChange}
      errors={errors}
    />
  );
}

export function BandSelect({
  id,
  label,
  value,
  bands,
  onChange,
  errors,
}: {
  id: string;
  label: string;
  value: unknown;
  bands: ReadonlyArray<{ id: string; label: string }>;
  onChange: (v: string) => void;
  errors: Errors;
}) {
  return (
    <label className="field" data-field={id}>
      <span>{label}</span>
      <select value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
        <option value="">Select…</option>
        {bands.map((b) => (
          <option key={b.id} value={b.id}>
            {b.label}
          </option>
        ))}
      </select>
      <FieldError id={id} errors={errors} />
    </label>
  );
}

/**
 * Shared multi-select industry catalogue (G08): searchable, removable chips, no generic "Other".
 * Closes on Escape and on outside focus loss; Done closes the list.
 */
export function IndustryPicker({
  id,
  label,
  value,
  onChange,
  errors,
}: {
  id: string;
  label: string;
  value: string[];
  onChange: (next: string[]) => void;
  errors: Errors;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const options = useMemo(() => {
    const q = search.trim().toLowerCase();
    return INDUSTRY_CATALOGUE.filter((i) => !q || i.label.toLowerCase().includes(q));
  }, [search]);

  function toggle(industryLabel: string) {
    onChange(value.includes(industryLabel) ? value.filter((x) => x !== industryLabel) : [...value, industryLabel]);
  }

  return (
    <div
      className="field country-search"
      data-field={id}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <span>{label}</span>
      <div className="chips" aria-live="polite">
        {value.map((l) => (
          <button key={l} type="button" className="chip" onClick={() => toggle(l)} aria-label={`Remove ${l}`}>
            {l} ×
          </button>
        ))}
        {!value.length && <span className="hint">No industries selected.</span>}
      </div>
      <input
        type="search"
        placeholder="Search and add industries…"
        value={search}
        aria-label={`Search industries for ${label}`}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <div className="country-dropdown-panel">
          <ul className="country-dropdown" role="listbox" aria-multiselectable="true">
            {options.map((i) => (
              <li key={i.id}>
                <button type="button" role="option" aria-selected={value.includes(i.label)} onClick={() => toggle(i.label)}>
                  {value.includes(i.label) ? "✓ " : ""}
                  {i.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="country-dropdown-actions">
            <button
              type="button"
              className="btn mini"
              onClick={() => {
                setOpen(false);
                setSearch("");
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}
      <FieldError id={id} errors={errors} />
    </div>
  );
}
