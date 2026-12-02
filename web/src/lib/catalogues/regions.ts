/**
 * G08 — Agreed regions with versioned country/territory mapping.
 */

export type RegionDef = {
  id: string;
  label: string;
  /** ISO 3166-1 alpha-2 codes (and selected territories). */
  countryCodes: readonly string[];
};

export const REGION_CATALOGUE_VERSION = "2026-11-19";

export const REGION_CATALOGUE: readonly RegionDef[] = [
  {
    id: "eu",
    label: "European Union",
    countryCodes: [
      "AT",
      "BE",
      "BG",
      "HR",
      "CY",
      "CZ",
      "DK",
      "EE",
      "FI",
      "FR",
      "DE",
      "GR",
      "HU",
      "IE",
      "IT",
      "LV",
      "LT",
      "LU",
      "MT",
      "NL",
      "PL",
      "PT",
      "RO",
      "SK",
      "SI",
      "ES",
      "SE",
    ],
  },
  {
    id: "uk",
    label: "United Kingdom",
    countryCodes: ["GB"],
  },
  {
    id: "europe_ex_eu_uk",
    label: "Europe outside the EU and UK",
    countryCodes: [
      "AL",
      "AD",
      "BA",
      "BY",
      "CH",
      "FO",
      "GI",
      "GG",
      "IS",
      "IM",
      "JE",
      "XK",
      "LI",
      "MK",
      "MD",
      "MC",
      "ME",
      "NO",
      "RU",
      "SM",
      "RS",
      "SJ",
      "UA",
      "VA",
    ],
  },
  {
    id: "mena",
    label: "Middle East and North Africa",
    countryCodes: [
      "DZ",
      "BH",
      "EG",
      "IR",
      "IQ",
      "IL",
      "JO",
      "KW",
      "LB",
      "LY",
      "MA",
      "OM",
      "PS",
      "QA",
      "SA",
      "SY",
      "TN",
      "AE",
      "YE",
    ],
  },
  {
    id: "sub_saharan_africa",
    label: "Sub-Saharan Africa",
    countryCodes: [
      "AO",
      "BJ",
      "BW",
      "BF",
      "BI",
      "CV",
      "CM",
      "CF",
      "TD",
      "KM",
      "CG",
      "CD",
      "CI",
      "DJ",
      "GQ",
      "ER",
      "SZ",
      "ET",
      "GA",
      "GM",
      "GH",
      "GN",
      "GW",
      "KE",
      "LS",
      "LR",
      "MG",
      "MW",
      "ML",
      "MR",
      "MU",
      "MZ",
      "NA",
      "NE",
      "NG",
      "RW",
      "ST",
      "SN",
      "SC",
      "SL",
      "SO",
      "ZA",
      "SS",
      "SD",
      "TZ",
      "TG",
      "UG",
      "ZM",
      "ZW",
    ],
  },
  {
    id: "asia_pacific",
    label: "Asia-Pacific",
    countryCodes: [
      "AF",
      "AM",
      "AZ",
      "BD",
      "BT",
      "BN",
      "KH",
      "CN",
      "GE",
      "HK",
      "IN",
      "ID",
      "JP",
      "KZ",
      "KP",
      "KR",
      "KG",
      "LA",
      "MO",
      "MY",
      "MV",
      "MN",
      "MM",
      "NP",
      "NZ",
      "PK",
      "PH",
      "SG",
      "LK",
      "TW",
      "TJ",
      "TH",
      "TL",
      "TM",
      "UZ",
      "VN",
      "AU",
      "FJ",
      "PG",
      "SB",
      "VU",
      "WS",
      "TO",
    ],
  },
  {
    id: "north_america",
    label: "North America",
    countryCodes: ["US", "CA", "MX", "BM", "GL", "PM"],
  },
  {
    id: "latam_caribbean",
    label: "Latin America and Caribbean",
    countryCodes: [
      "AR",
      "BO",
      "BR",
      "CL",
      "CO",
      "CR",
      "CU",
      "DO",
      "EC",
      "SV",
      "GT",
      "HT",
      "HN",
      "JM",
      "NI",
      "PA",
      "PY",
      "PE",
      "PR",
      "TT",
      "UY",
      "VE",
      "BS",
      "BB",
      "BZ",
      "GY",
      "SR",
    ],
  },
] as const;

/** Legacy region label → id. */
export const REGION_ALIASES: Record<string, string> = {
  "European Union": "eu",
  EU: "eu",
  "United Kingdom": "uk",
  UK: "uk",
  "Europe outside the EU and UK": "europe_ex_eu_uk",
  "Europe (non-EU/UK)": "europe_ex_eu_uk",
  "Middle East and North Africa": "mena",
  MENA: "mena",
  "Sub-Saharan Africa": "sub_saharan_africa",
  "Asia-Pacific": "asia_pacific",
  "Asia Pacific": "asia_pacific",
  Oceania: "asia_pacific",
  "North America": "north_america",
  "US / Canada": "north_america",
  "United States / Canada": "north_america",
  "Latin America and Caribbean": "latam_caribbean",
  "Latin America": "latam_caribbean",
  "Latin America / Caribbean": "latam_caribbean",
};

export function regionById(id: string): RegionDef | undefined {
  return REGION_CATALOGUE.find((r) => r.id === id);
}

export function regionLabels(): string[] {
  return REGION_CATALOGUE.map((r) => r.label);
}

export function resolveRegionId(raw: string): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return null;
  if (regionById(trimmed)) return trimmed;
  return REGION_ALIASES[trimmed] ?? null;
}

export function countriesInRegion(regionId: string): readonly string[] {
  return regionById(regionId)?.countryCodes ?? [];
}

/**
 * For merchant allocation: exclude separately listed countries from their region
 * when computing region remainder shares.
 */
export function regionCodesExcluding(regionId: string, excludeCodes: string[]): string[] {
  const set = new Set(excludeCodes.map((c) => c.toUpperCase()));
  return countriesInRegion(regionId).filter((c) => !set.has(c));
}
