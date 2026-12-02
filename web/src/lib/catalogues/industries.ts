/**
 * G08 — Shared multi-select industry catalogue.
 * Stable IDs are used for matching, triggers and provider policy rows.
 */

export type IndustryDef = {
  id: string;
  label: string;
  /** Higher-risk provider eligibility row (platform policy grouping). */
  higherRisk?: boolean;
  /** Triggers client-funds / virtual-IBAN related questions. */
  clientFundsTrigger?: boolean;
  /** Provider-only high-risk activity also exposed on applicant side. */
  providerHighRisk?: boolean;
};

export const INDUSTRY_CATALOGUE: readonly IndustryDef[] = [
  { id: "agriculture_food", label: "Agriculture and food production" },
  { id: "construction_engineering", label: "Construction and engineering" },
  { id: "consulting_professional", label: "Consulting and professional services" },
  {
    id: "crypto_asset_services",
    label: "Crypto-asset services exchange custody or brokerage",
    higherRisk: true,
    clientFundsTrigger: true,
  },
  { id: "ecommerce_retail", label: "E-commerce and retail" },
  { id: "education_training", label: "Education and training" },
  { id: "energy_utilities", label: "Energy and utilities" },
  {
    id: "financial_services_fintech",
    label: "Financial services and fintech",
    clientFundsTrigger: true,
  },
  {
    id: "forex_cfd",
    label: "Forex brokerage and CFD dealing",
    higherRisk: true,
    clientFundsTrigger: true,
  },
  { id: "healthcare_pharma", label: "Healthcare and pharmaceuticals" },
  { id: "holding_investment", label: "Holding and investment companies" },
  { id: "hospitality_tourism", label: "Hospitality and tourism" },
  { id: "import_export_wholesale", label: "Import export and wholesale trade" },
  { id: "manufacturing", label: "Manufacturing" },
  { id: "marketing_media_entertainment", label: "Marketing media and entertainment" },
  {
    id: "gambling_betting",
    label: "Gambling and betting real-money wagering",
    higherRisk: true,
    clientFundsTrigger: true,
  },
  { id: "real_estate", label: "Real estate" },
  { id: "shipping_logistics", label: "Shipping transport and logistics" },
  { id: "software_it_telecom", label: "Software IT and telecommunications" },
  {
    id: "video_games_esports",
    label: "Video games and esports without gambling or wagering",
  },
  {
    id: "blockchain_crypto_software",
    label: "Blockchain or crypto software development without customer asset services",
  },
  { id: "adult_industry", label: "Adult industry", higherRisk: true },
  {
    id: "fiduciary_corporate",
    label: "Fiduciary and corporate services",
    clientFundsTrigger: true,
  },
  {
    id: "money_transfer_remittance",
    label: "Money transfer and remittance",
    higherRisk: true,
    clientFundsTrigger: true,
  },
  { id: "cbd_products", label: "CBD products", higherRisk: true },
  {
    id: "arms_defence",
    label: "Arms and defence",
    higherRisk: true,
    providerHighRisk: true,
  },
  {
    id: "precious_metals_stones",
    label: "Precious metals and stones",
    higherRisk: true,
    providerHighRisk: true,
  },
  {
    id: "tobacco_vaping",
    label: "Tobacco and vaping",
    higherRisk: true,
    providerHighRisk: true,
  },
] as const;

/** Legacy label → catalogue id (G08 migrate synonyms without silent delete). */
export const INDUSTRY_ALIASES: Record<string, string> = {
  "Agriculture & food production": "agriculture_food",
  "Agriculture and food production": "agriculture_food",
  "Construction & engineering": "construction_engineering",
  "Construction and engineering": "construction_engineering",
  "Consulting & professional services": "consulting_professional",
  "Consulting and professional services": "consulting_professional",
  "Crypto-asset services — exchange, custody or brokerage": "crypto_asset_services",
  "Crypto-asset services exchange custody or brokerage": "crypto_asset_services",
  "E-commerce & retail": "ecommerce_retail",
  "E-commerce and retail": "ecommerce_retail",
  "Education & training": "education_training",
  "Education and training": "education_training",
  "Energy & utilities": "energy_utilities",
  "Energy and utilities": "energy_utilities",
  "Financial services & fintech": "financial_services_fintech",
  "Financial services and fintech": "financial_services_fintech",
  "Forex brokerage & CFD dealing": "forex_cfd",
  "Forex brokerage and CFD dealing": "forex_cfd",
  "Healthcare & pharmaceuticals": "healthcare_pharma",
  "Healthcare and pharmaceuticals": "healthcare_pharma",
  "Holding & investment companies": "holding_investment",
  "Holding and investment companies": "holding_investment",
  "Hospitality & tourism": "hospitality_tourism",
  "Hospitality and tourism": "hospitality_tourism",
  "Import, export & wholesale trade": "import_export_wholesale",
  "Import export and wholesale trade": "import_export_wholesale",
  Manufacturing: "manufacturing",
  "Marketing, media & entertainment": "marketing_media_entertainment",
  "Marketing media and entertainment": "marketing_media_entertainment",
  "Gambling & betting — real-money wagering": "gambling_betting",
  "Gambling and betting real-money wagering": "gambling_betting",
  "Real estate": "real_estate",
  "Shipping, transport & logistics": "shipping_logistics",
  "Shipping transport and logistics": "shipping_logistics",
  "Software, IT & telecommunications": "software_it_telecom",
  "Software IT and telecommunications": "software_it_telecom",
  "Video games & esports — no gambling or wagering": "video_games_esports",
  "Video games and esports without gambling or wagering": "video_games_esports",
  "Blockchain / crypto software development — no customer asset services":
    "blockchain_crypto_software",
  "Blockchain or crypto software development without customer asset services":
    "blockchain_crypto_software",
  "Adult industry": "adult_industry",
  "Fiduciary and corporate services": "fiduciary_corporate",
  "Money transfer and remittance": "money_transfer_remittance",
  "CBD products": "cbd_products",
  "Arms and defence": "arms_defence",
  "Precious metals and stones": "precious_metals_stones",
  "Tobacco and vaping": "tobacco_vaping",
  // Explicitly unmapped — callers must prompt confirmation (no silent Other).
};

export function industryById(id: string): IndustryDef | undefined {
  return INDUSTRY_CATALOGUE.find((i) => i.id === id);
}

export function industryLabel(id: string): string {
  return industryById(id)?.label ?? id;
}

/** Resolve a stored label or id to a catalogue id; null if unmapped. */
export function resolveIndustryId(raw: string): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || trimmed === "Other") return null;
  if (industryById(trimmed)) return trimmed;
  return INDUSTRY_ALIASES[trimmed] ?? null;
}

export function industryLabels(): string[] {
  return INDUSTRY_CATALOGUE.map((i) => i.label);
}

export function higherRiskIndustryIds(): string[] {
  return INDUSTRY_CATALOGUE.filter((i) => i.higherRisk).map((i) => i.id);
}

export function clientFundsTriggerIndustryIds(): string[] {
  return INDUSTRY_CATALOGUE.filter((i) => i.clientFundsTrigger).map((i) => i.id);
}

export function hasClientFundsTrigger(industryIds: string[]): boolean {
  const triggers = new Set(clientFundsTriggerIndustryIds());
  return industryIds.some((id) => triggers.has(id));
}
