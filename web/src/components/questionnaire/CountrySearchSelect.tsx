"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import countries from "@/data/countries.json";
import {
  getOpenCountryPicker,
  setOpenCountryPicker,
  subscribeOpenCountryPicker,
} from "./country-picker-registry";

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  required?: boolean;
};

export function CountrySearchSelect({ id, label, value, onChange, required }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return countries.slice(0, 80);
    return countries.filter((c) => c.toLowerCase().includes(q)).slice(0, 80);
  }, [search]);

  function close() {
    setOpen(false);
    setSearch("");
    if (getOpenCountryPicker() === id) setOpenCountryPicker(null);
  }

  // Only one selector is open at a time.
  useEffect(() => {
    return subscribeOpenCountryPicker((peerId) => {
      if (peerId !== id) setOpen(false);
    });
  }, [id]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
        if (getOpenCountryPicker() === id) setOpenCountryPicker(null);
      }
    }
    // Escape closes the open list and keeps the selection (CB01.3).
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && open) {
        setOpen(false);
        setSearch("");
        if (getOpenCountryPicker() === id) setOpenCountryPicker(null);
      }
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [id, open]);

  return (
    <div className="field country-search" ref={rootRef}>
      <span>
        {label}
        {!required && <small> (optional)</small>}
      </span>
      {value && (
        <div className="chips">
          <button type="button" className="chip" onClick={() => onChange("")}>
            {value} ×
          </button>
        </div>
      )}
      <input
        id={id}
        type="search"
        placeholder="Search countries…"
        value={open ? search : value || search}
        onFocus={() => {
          setOpenCountryPicker(id);
          setOpen(true);
        }}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpenCountryPicker(id);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            close();
          }
        }}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        autoComplete="off"
      />
      {open && (
        <ul id={`${id}-list`} className="country-dropdown" role="listbox">
          {filtered.map((country) => (
            <li key={country}>
              <button
                type="button"
                role="option"
                aria-selected={value === country}
                onClick={() => {
                  onChange(country);
                  close();
                }}
              >
                {country}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
