/**
 * Only one country dropdown (single or multi-select) is open at a time (CB01.3 / CO03).
 * Shared by CountrySearchSelect and CountryMultiSelect.
 */

let openCountryPickerId: string | null = null;
const listeners = new Set<(id: string | null) => void>();

export function setOpenCountryPicker(id: string | null) {
  openCountryPickerId = id;
  listeners.forEach((fn) => fn(id));
}

export function getOpenCountryPicker(): string | null {
  return openCountryPickerId;
}

export function subscribeOpenCountryPicker(fn: (id: string | null) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
