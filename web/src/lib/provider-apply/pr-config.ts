/**
 * Doc 07 Provider Registration (PR01-PR16) — catalogues, stable ids and copy.
 *
 * Kept apart from `config.ts` (shared with the earlier provider journey) so the PR catalogues can be reasoned about and
 * tested on their own. Everything here is plain data: no React, no I/O.
 */

import { INDUSTRY_CATALOGUE, higherRiskIndustryIds } from "@/lib/catalogues/industries";
import { PAYMENT_ROUTES } from "./config";

/* ─── PR01 institution types (shared catalogue; PSP appears once; no Fund Manager / AIFM) ─────────────────────── */

export const PR_INSTITUTION_TYPES = [
  { id: "acquiring_bank", label: "Acquiring bank" },
  { id: "commercial_bank", label: "Commercial bank" },
  { id: "private_bank", label: "Private bank" },
  { id: "commercial_private_bank", label: "Commercial & private bank" },
  { id: "emi", label: "Electronic money institution (EMI)" },
  { id: "payment_institution", label: "Payment institution" },
  { id: "psp", label: "Payment service provider (PSP)" },
  { id: "msb", label: "Money services business (MSB)" },
  { id: "casp", label: "Crypto-asset service provider (CASP)" },
  { id: "vasp", label: "Virtual asset service provider (VASP)" },
  { id: "investment_firm", label: "Investment firm" },
  { id: "lender", label: "Lender / financing provider" },
  { id: "investment_fund", label: "Investment Fund / Private Debt Fund" },
] as const;

export type PrInstitutionTypeId = (typeof PR_INSTITUTION_TYPES)[number]["id"];

/** Legacy labels that existing drafts may carry, mapped onto the shared catalogue. Fund Manager / AIFM is NOT mapped. */
export const PR_INSTITUTION_ALIASES: Record<string, PrInstitutionTypeId> = {
  "Crypto-asset service provider (CASP)": "casp",
  "Money services business (MSB)": "msb",
  "Payment service provider (PSP)": "psp",
  "Commercial & private bank": "commercial_private_bank",
};

export function institutionTypeId(raw: unknown): PrInstitutionTypeId | "" {
  const v = String(raw ?? "").trim();
  if (!v) return "";
  const byId = PR_INSTITUTION_TYPES.find((t) => t.id === v);
  if (byId) return byId.id;
  const byLabel = PR_INSTITUTION_TYPES.find((t) => t.label === v);
  if (byLabel) return byLabel.id;
  return PR_INSTITUTION_ALIASES[v] ?? "";
}

export function institutionTypeLabel(raw: unknown): string {
  const id = institutionTypeId(raw);
  return PR_INSTITUTION_TYPES.find((t) => t.id === id)?.label ?? "";
}

/* ─── PR03 product families ───────────────────────────────────────────────────────────────────────────────── */

export const PR_FAMILIES = {
  bank: "Business bank accounts",
  merchant: "Merchant accounts",
  private: "Private banking",
  finance: "Financing",
  correspondent: "Correspondent / payment accounts",
  crypto: "Crypto & Digital Asset Services",
  tools: "Operational software & infrastructure",
} as const;

export type PrFamily = keyof typeof PR_FAMILIES;

export const PR_FAMILY_ORDER: readonly PrFamily[] = [
  "bank",
  "merchant",
  "private",
  "finance",
  "correspondent",
  "crypto",
  "tools",
];

/** Distinct matching destinations (PR03.3). Business bank account, Merchant Acquiring, Private Banking, Financing,
 *  Correspondent and company Crypto Wallet stay separate; tools are a seventh, free destination. */
export const PR_MATCHING_DESTINATION: Record<PrFamily, string> = {
  bank: "business_bank_account",
  merchant: "merchant_acquiring",
  private: "private_banking",
  finance: "financing",
  correspondent: "correspondent_account",
  crypto: "company_crypto_wallet",
  tools: "tools_infrastructure",
};

type Availability = { default: PrFamily[]; withBasis: PrFamily[] };

/**
 * PR03.2 — which families an institution type sees. `default` families are shown; `withBasis` families are hidden
 * until the provider asks for them and then need a distinct verified legal basis and an actual offered capability
 * before publication. Families in neither list are never offered (a private bank has no Merchant accounts; a fund goes
 * directly to Financing only).
 */
export const PR_FAMILY_AVAILABILITY: Record<PrInstitutionTypeId, Availability> = {
  acquiring_bank: { default: ["bank", "merchant", "finance", "correspondent", "tools"], withBasis: ["private", "crypto"] },
  commercial_bank: { default: ["bank", "merchant", "finance", "correspondent", "tools"], withBasis: ["private", "crypto"] },
  private_bank: { default: ["bank", "private", "finance", "correspondent", "tools"], withBasis: ["crypto"] },
  commercial_private_bank: {
    default: ["bank", "merchant", "private", "finance", "correspondent", "tools"],
    withBasis: ["crypto"],
  },
  emi: { default: ["bank", "merchant", "correspondent", "tools"], withBasis: ["finance", "private", "crypto"] },
  payment_institution: { default: ["bank", "merchant", "correspondent", "tools"], withBasis: ["finance", "crypto"] },
  psp: { default: ["merchant", "correspondent", "tools"], withBasis: ["bank", "finance", "crypto"] },
  msb: { default: ["merchant", "correspondent", "tools"], withBasis: ["bank", "finance", "crypto"] },
  casp: { default: ["crypto", "finance", "tools"], withBasis: ["bank", "merchant", "correspondent"] },
  vasp: { default: ["crypto", "finance", "tools"], withBasis: ["bank", "merchant", "correspondent"] },
  investment_firm: { default: ["private", "finance", "tools"], withBasis: ["bank", "correspondent", "crypto"] },
  lender: { default: ["finance", "tools"], withBasis: ["bank", "correspondent"] },
  investment_fund: { default: ["finance"], withBasis: [] },
};

export const SOFTWARE_ONLY_FAMILIES: PrFamily[] = ["tools"];

/* ─── PR02 authorisation frameworks ───────────────────────────────────────────────────────────────────────── */

export type AuthFramework = {
  id: string;
  label: string;
  /** Needs the "financial-institution category" (applicable Article 60 notification). */
  needsFiCategory?: boolean;
  /** CASP / VASP frameworks. */
  crypto?: boolean;
  /** No authority / reference / jurisdiction needed (explain instead). */
  noAuthorisation?: boolean;
  /** Families this authorisation can support (a registration alone never approves a service). */
  families: PrFamily[];
};

export const AUTH_FRAMEWORKS: readonly AuthFramework[] = [
  { id: "bank_licence", label: "Banking / credit institution licence", families: ["bank", "merchant", "private", "finance", "correspondent"] },
  { id: "emi", label: "Electronic money institution (EMI) authorisation", families: ["bank", "merchant", "correspondent"] },
  { id: "payment_institution", label: "Payment institution authorisation or registration", families: ["bank", "merchant", "correspondent"] },
  { id: "msb", label: "Money services business (MSB) registration", families: ["merchant", "correspondent"] },
  { id: "investment_firm", label: "Investment firm / MiFID authorisation", families: ["private", "finance"] },
  { id: "fund", label: "Fund / alternative investment fund authorisation or registration", families: ["finance"] },
  { id: "lender", label: "Lending / credit-provider licence or registration", families: ["finance"] },
  { id: "mica_casp", label: "MiCA CASP authorisation", crypto: true, families: ["crypto", "finance"] },
  {
    id: "mica_art60",
    label: "MiCA Article 60 notification",
    crypto: true,
    needsFiCategory: true,
    families: ["crypto"],
  },
  { id: "national_vasp", label: "National VASP registration or licence", crypto: true, families: ["crypto", "finance"] },
  { id: "other", label: "Other authorisation (explain)", families: ["bank", "merchant", "private", "finance", "correspondent", "crypto", "tools"] },
  { id: "none", label: "No authorisation required (explain)", noAuthorisation: true, families: ["tools"] },
];

export function authFramework(id: unknown): AuthFramework | undefined {
  return AUTH_FRAMEWORKS.find((f) => f.id === String(id ?? ""));
}

export const AUTH_STATUSES = [
  { id: "authorised", label: "Authorised / licensed" },
  { id: "registered", label: "Registered" },
  { id: "notified", label: "Notified" },
  { id: "pending", label: "Application pending" },
] as const;

/** Only these statuses can ever back a service — and only after the approved source verifies them (PR02.2). */
export const AUTH_ACTIVE_STATUSES = ["authorised", "registered", "notified"] as const;

/** Legacy `status` strings carried by the earlier wizard, mapped onto framework + status. */
export function migrateLegacyAuthStatus(status: string): { framework?: string; status?: string } {
  switch (status) {
    case "Authorised / licensed":
      return { status: "authorised" };
    case "Registered":
      return { status: "registered" };
    case "SRO membership":
      return { framework: "other", status: "registered" };
    case "Article 60 MiCA notification":
      return { framework: "mica_art60", status: "notified" };
    case "Application pending":
      return { status: "pending" };
    case "No authorisation required — explain":
      return { framework: "none" };
    default:
      return {};
  }
}

export const FI_CATEGORIES = [
  "Credit institution",
  "Investment firm",
  "Electronic money institution",
  "Payment institution",
  "Insurance undertaking",
  "UCITS / AIF manager",
  "Other financial entity",
] as const;

/** Services whose delivery can differ from the registering entity ("Who provides this service?"). */
export const DELIVERY_SERVICES: Array<{ key: string; family: PrFamily; label: string }> = [
  { key: "bank.fx", family: "bank", label: "Foreign exchange" },
  { key: "bank.cards", family: "bank", label: "Corporate cards" },
  { key: "merchant.crypto_settlement", family: "merchant", label: "Crypto settlement" },
  { key: "correspondent.baas", family: "correspondent", label: "Banking-as-a-Service (BaaS)" },
  { key: "correspondent.card_issuing", family: "correspondent", label: "Card issuing for clients" },
  { key: "correspondent.crypto_onramp", family: "correspondent", label: "Crypto on-ramp" },
  { key: "correspondent.crypto_offramp", family: "correspondent", label: "Crypto off-ramp" },
  { key: "crypto.custody", family: "crypto", label: "Custody / wallets" },
  { key: "crypto.fiat", family: "crypto", label: "Fiat deposits, withdrawals and balances" },
  { key: "tools.baas", family: "tools", label: "Banking-as-a-Service (BaaS)" },
];

export const DELIVERY_CHOICES = [
  { id: "self", label: "Our institution" },
  { id: "group", label: "Another entity in our group" },
  { id: "partner", label: "An external partner" },
] as const;

/* ─── PR01 declaration ────────────────────────────────────────────────────────────────────────────────────── */

export const PR_DECLARATION_VERSION = "PR-DECL-2026-11-19-DRAFT";

export const PR_DECLARATIONS: Array<{ id: string; text: string }> = [
  { id: "authorised", text: "I am authorised to provide this information on behalf of the institution." },
  {
    id: "accurate",
    text: "The legal, corporate and regulatory facts provided are accurate to the best of my knowledge.",
  },
  {
    id: "permissions",
    text: "The regulated services declared as offered are covered by valid permissions held by the delivering entity.",
  },
  { id: "updates", text: "I will update SOPHIMA when material changes occur." },
];

export const PR_DECLARATION_NOTE =
  "This declaration is not independent verification and does not activate your profile. SOPHIMA verifies your entity, permissions and offering separately.";

/* ─── PR04 higher-risk industries, decisions, flows ───────────────────────────────────────────────────────── */

export const DECISIONS = [
  { id: "accepted", label: "Accepted" },
  { id: "case_by_case", label: "Case by case" },
  { id: "prohibited", label: "Prohibited" },
  { id: "unconfirmed", label: "Not confirmed" },
] as const;
export type Decision = (typeof DECISIONS)[number]["id"];

/** Existing status codes of the earlier wizard / legacy engine ↔ decisions. */
export function decisionFromStatus(status: unknown): Decision {
  switch (String(status ?? "")) {
    case "yes":
    case "accepted":
      return "accepted";
    case "review":
    case "edd":
    case "case_by_case":
      return "case_by_case";
    case "no":
    case "prohibited":
      return "prohibited";
    default:
      return "unconfirmed";
  }
}

export function statusFromDecision(d: Decision): "yes" | "review" | "no" | "unknown" {
  return d === "accepted" ? "yes" : d === "case_by_case" ? "review" : d === "prohibited" ? "no" : "unknown";
}

export const HIGHER_RISK_IDS: string[] = higherRiskIndustryIds();

/** Forex and Gambling carry EU / Non-EU licence tick boxes (PR04.3). */
export const LICENCE_SPLIT_INDUSTRIES = ["forex_cfd", "gambling_betting"] as const;
/** Account + flow split applies to these four (PR04.3). */
export const ACCOUNT_FLOW_INDUSTRIES = ["forex_cfd", "gambling_betting", "crypto_asset_services", "money_transfer_remittance"] as const;
/** Underlying-client virtual IBAN / BaaS facilities are scoped here (PR04.5, PR07.4). */
export const UNDERLYING_FACILITY_INDUSTRIES = ["forex_cfd", "gambling_betting"] as const;

export const LICENCE_SCOPES = [
  { id: "eu", label: "EU licence" },
  { id: "non_eu", label: "Non-EU licence" },
] as const;
export type LicenceScope = "eu" | "non_eu" | "any";

export const ACCOUNT_KEYS = [
  { id: "operating", label: "Operating account — company’s own funds and operating expenses" },
  { id: "client_funds", label: "Client-funds account" },
] as const;
export type AccountKey = (typeof ACCOUNT_KEYS)[number]["id"];

export const FLOW_TYPES = [
  { id: "b2b", label: "B2B" },
  { id: "c2b", label: "C2B" },
  { id: "b2c", label: "B2C" },
] as const;
export type FlowType = (typeof FLOW_TYPES)[number]["id"];

export const CLIENT_FUNDS_STRUCTURES = [
  { id: "dedicated_account", label: "Named or dedicated client-funds account" },
  { id: "dedicated_iban", label: "Dedicated IBAN" },
  { id: "pooled_omnibus", label: "Pooled omnibus account" },
  { id: "sub_account", label: "Sub-account" },
  { id: "separate_company_account", label: "Separate account in the company’s name" },
] as const;

export const TRI = [
  { id: "unconfirmed", label: "Not confirmed" },
  { id: "yes", label: "Yes" },
  { id: "no", label: "No" },
  { id: "case_by_case", label: "Case by case" },
] as const;
export type Tri = (typeof TRI)[number]["id"];

export const BANK_FACILITIES = ["Corporate cards", "Savings / fixed deposits", "Foreign exchange (FX)"] as const;

/** Rail catalogue used for incoming / outgoing capability per account (extends the payment-route catalogue). */
export const RAIL_OPTIONS = PAYMENT_ROUTES;

/* ─── PR05 Private banking ────────────────────────────────────────────────────────────────────────────────── */

export const PRIVATE_SERVICES = [
  "Personal banking accounts",
  "Foreign exchange (FX)",
  "Savings / fixed-term deposits",
  "Investment advice / management",
  "Securities custody",
] as const;

export const PRIVATE_MINIMA = [
  { id: "initialPlacement", label: "Minimum initial placement" },
  { id: "liquidAssets", label: "Minimum liquid assets" },
  { id: "investmentAllocation", label: "Minimum investment allocation" },
] as const;

export const MINIMUM_MODES = [
  { id: "none", label: "No minimum" },
  { id: "applies", label: "Minimum applies" },
  { id: "unconfirmed", label: "Not confirmed" },
] as const;

export const FUNDING_POLICIES = [
  { id: "own_bank", label: "Own-name bank funding" },
  { id: "joint", label: "Joint accounts" },
  { id: "third_party", label: "Third-party funding" },
  { id: "fiat_from_crypto", label: "Fiat from own crypto" },
  { id: "direct_crypto", label: "Direct crypto receipt" },
] as const;

export const FUNDING_DECISIONS = [
  { id: "accepted", label: "Accepted" },
  { id: "conditional", label: "Conditional" },
  { id: "declined", label: "Declined" },
  { id: "unconfirmed", label: "Not confirmed" },
] as const;

/* ─── PR06 Merchant acquiring ─────────────────────────────────────────────────────────────────────────────── */

export const MERCHANT_CHANNELS = [
  { id: "online", label: "Online payments" },
  { id: "pos", label: "In-person POS" },
] as const;

export const MERCHANT_METHODS = [
  { id: "cards", label: "Cards" },
  { id: "ewallets", label: "E-wallets (PayPal, Apple Pay, Google Pay)" },
  { id: "wire", label: "Wire transfers" },
  { id: "local_a2a", label: "Local account-to-account payments" },
  { id: "open_banking", label: "Open banking" },
  { id: "crypto", label: "Crypto payment" },
] as const;
export type MerchantMethodId = (typeof MERCHANT_METHODS)[number]["id"];

export const MERCHANT_SALES_MODELS = [
  { id: "own", label: "Own sales" },
  { id: "marketplace", label: "Marketplace" },
] as const;

export const MERCHANT_SETTLEMENT_EU_SUBSIDIARY = [
  { id: "subsidiary_only", label: "EU subsidiary only" },
  { id: "parent_only", label: "Parent only" },
  { id: "both", label: "Both, subject to separate checks" },
  { id: "none", label: "No" },
  { id: "unconfirmed", label: "Not confirmed" },
] as const;

export const CHARGEBACK_METRICS = [
  { id: "count_ratio", label: "Chargeback count ÷ transaction count" },
  { id: "value_ratio", label: "Chargeback value ÷ sales value" },
] as const;

/* ─── PR07 Correspondent ──────────────────────────────────────────────────────────────────────────────────── */

export const CORRESPONDENT_SERVICES = [
  "API connectivity",
  "Bulk payments",
  "Foreign exchange (FX)",
  "Cross-border collection and payouts",
  "Banking-as-a-Service (BaaS)",
  "White Label",
  "Card issuing for clients",
  "Crypto on-ramp",
  "Crypto off-ramp",
  "Fixed-term deposits (own funds)",
] as const;

/** Retired from the matching catalogue (PR07.2); stored values stay as inactive history. */
export const CORRESPONDENT_RETIRED_SERVICES = [
  "Payment clearing and settlement",
  "Safeguarding of client funds",
  "Card issuing",
  "Currency conversion and FX",
  "Banking as a Service (BaaS)",
  "Crypto on ramp (fiat to crypto)",
  "Crypto off ramp (crypto to fiat)",
  "Fixed term deposits (institution own funds)",
  "Other",
];

export const CORRESPONDENT_STRUCTURES = [
  { id: "virtual_ibans", label: "Dedicated virtual IBANs" },
  { id: "pooled_omnibus", label: "Pooled omnibus" },
  { id: "safeguarding", label: "Safeguarding of client funds" },
] as const;

export const CORRESPONDENT_APPLICANT_CATEGORIES = [
  { id: "bank", label: "Bank" },
  { id: "private_bank", label: "Private bank" },
  { id: "payment_institution", label: "Payment institution" },
  { id: "emi", label: "Electronic money institution" },
  { id: "msb", label: "Money services business (MSB)" },
  { id: "casp", label: "Crypto-asset service provider (CASP)" },
  { id: "vasp", label: "Virtual asset service provider (VASP)" },
  { id: "investment_firm", label: "Investment firm / forex broker" },
  { id: "investment_fund", label: "Investment Fund / Private Debt Fund" },
] as const;

export const CORRESPONDENT_REG_STATUSES = [
  { id: "authorised", label: "Authorised / licensed" },
  { id: "registered", label: "Registered" },
  { id: "pending", label: "Pending authorisation" },
] as const;

export const UNDERLYING_CLIENT_TYPES = [
  { id: "individuals", label: "Individuals" },
  { id: "businesses", label: "Businesses" },
  { id: "financial_institutions", label: "Financial institutions" },
] as const;

export const PROCESSING_POLICIES = [
  { id: "accepted", label: "Accepted" },
  { id: "case_by_case", label: "Case by case" },
  { id: "not_accepted", label: "Not accepted" },
] as const;

/* ─── PR08 Financing product tabs ─────────────────────────────────────────────────────────────────────────── */

export type FinanceTabId =
  | "business_loans"
  | "credit_facilities"
  | "trade_finance"
  | "lombard"
  | "project_finance"
  | "shipping"
  | "private_debt"
  | "venture_debt"
  | "mezzanine"
  | "bridge"
  | "real_estate_debt"
  | "crypto_backed"
  | "defi"
  | "other_specialised";

export const FINANCE_TABS: Array<{ id: FinanceTabId; label: string; purposes: string[] }> = [
  { id: "business_loans", label: "Business loans", purposes: ["working_capital", "business_expansion", "equipment_asset_purchase", "business_acquisition", "refinancing"] },
  { id: "credit_facilities", label: "Credit facilities / credit lines", purposes: ["working_capital"] },
  { id: "trade_finance", label: "Trade finance", purposes: ["trade_inventory_finance"] },
  { id: "lombard", label: "Lombard / asset-backed lending", purposes: ["working_capital", "business_expansion"] },
  { id: "project_finance", label: "Project finance", purposes: ["project_finance"] },
  { id: "shipping", label: "Shipping / vessel finance", purposes: ["maritime_vessel_finance"] },
  { id: "private_debt", label: "Private Debt / Direct Lending", purposes: ["working_capital", "business_expansion", "business_acquisition", "refinancing"] },
  { id: "venture_debt", label: "Venture Debt", purposes: ["business_expansion", "working_capital"] },
  { id: "mezzanine", label: "Mezzanine", purposes: ["business_expansion", "business_acquisition"] },
  { id: "bridge", label: "Bridge", purposes: ["working_capital", "refinancing", "property_acquisition_development"] },
  { id: "real_estate_debt", label: "Real Estate Debt", purposes: ["property_acquisition_development"] },
  { id: "crypto_backed", label: "Crypto-Backed Lending", purposes: ["working_capital"] },
  { id: "defi", label: "DeFi Lending / Borrowing", purposes: ["working_capital"] },
  { id: "other_specialised", label: "Other Specialised Debt Financing", purposes: [] },
];

export function financeTab(id: string) {
  return FINANCE_TABS.find((t) => t.id === id);
}

/** CASP/VASP see only eligible crypto financing (PR03.2). */
export const CRYPTO_FINANCE_TABS: FinanceTabId[] = ["crypto_backed", "defi"];

export const FINANCE_STAGES = ["Start-up / pre-revenue", "Early stage", "Growth", "Established", "Mature"] as const;
export const SECURITY_POLICIES = [
  { id: "none", label: "Unsecured" },
  { id: "required", label: "Security required" },
  { id: "case_by_case", label: "Case by case" },
] as const;
export const AMOUNT_POLICIES = [
  { id: "not_specified", label: "Not specified" },
  { id: "range", label: "Set ranges by currency" },
  { id: "case_by_case", label: "Case by case" },
] as const;
export const CREDIT_LINE_TYPES = ["Revolving", "Overdraft", "Committed line"] as const;
export const TRADE_TYPES = ["Import", "Export", "Letters of credit", "Trade guarantees", "Receivables"] as const;
export const LOMBARD_COLLATERAL = ["Blocked cash", "Listed shares", "Bonds", "Fund units", "Other eligible collateral"] as const;
export const LOMBARD_CUSTODY = ["Custody with lender", "Approved external custodian", "Case by case"] as const;
export const PROJECT_STRUCTURES = ["Debt", "Equity", "Debt and equity combined", "Convertible loan"] as const;
export const PROJECT_STAGES = ["Planning", "Permitting", "Construction", "Commissioning", "Operating"] as const;
export const PROJECT_SECTORS = ["Energy and renewables", "Infrastructure", "Real estate", "Telecommunications", "Mining and resources", "Technology", "Other"] as const;
export const SHIPPING_PURPOSES = ["Acquisition", "Newbuild", "Refinancing", "Fleet expansion"] as const;
export const VESSEL_TYPES = ["Bulk carrier", "Container ship", "Tanker", "Passenger", "Offshore / support", "Other"] as const;
export const VESSEL_SECURITY = [
  { id: "vessel_mortgage", label: "Vessel mortgage" },
  { id: "insurance_proceeds", label: "Assignment of insurance / charter earnings" },
  { id: "guarantee", label: "Sponsor / corporate guarantee" },
] as const;
export const DEBT_RANKING = ["Senior", "Subordinated", "Case by case"] as const;
export const BORROWER_TYPES = ["Established companies", "Growth companies", "Start-ups", "Holding / SPV", "Funds"] as const;
export const MEZZANINE_TYPES = ["Subordinated debt", "Convertible debt", "Debt with warrants"] as const;
export const BRIDGE_EXITS = ["Refinancing", "Asset sale", "Equity raise", "Other"] as const;
export const PROPERTY_TYPES = ["Residential", "Commercial", "Mixed use", "Land / development", "Hospitality"] as const;
export const PROPERTY_PURPOSES = ["Acquisition", "Development", "Refinancing", "Investment"] as const;
export const DEFI_ACTIVITIES = ["Borrow", "Supply"] as const;
export const DEFI_ACCESS = ["Direct protocol", "Through lender-operated interface", "Institutional access"] as const;
export const INTEREST_METHODS = ["Fixed", "Floating", "Fixed or floating", "Case by case"] as const;

/* ─── PR09 Crypto & Digital Asset Services ────────────────────────────────────────────────────────────────── */

export const CRYPTO_SERVICES = [
  { id: "custody_wallets", label: "Custody / wallets" },
  { id: "non_custodial", label: "Non-custodial connectivity" },
  { id: "send_receive", label: "Send and receive" },
  { id: "crypto_to_crypto", label: "Crypto-to-crypto exchange" },
  { id: "fiat_to_crypto", label: "Fiat-to-crypto" },
  { id: "crypto_to_fiat", label: "Crypto-to-fiat" },
  { id: "fiat_deposits", label: "Fiat deposits" },
  { id: "fiat_withdrawals", label: "Fiat withdrawals" },
  { id: "fiat_balances", label: "Fiat balances" },
] as const;
export type CryptoServiceId = (typeof CRYPTO_SERVICES)[number]["id"];

/** Services that touch fiat; a crypto-only offering skips fiat intake entirely (PR09.2). */
export const CRYPTO_FIAT_OPERATIONS: CryptoServiceId[] = ["fiat_to_crypto", "crypto_to_fiat", "fiat_deposits", "fiat_withdrawals", "fiat_balances"];

export const CRYPTO_DIRECTIONS = [
  { id: "incoming", label: "Incoming" },
  { id: "outgoing", label: "Outgoing" },
] as const;

export const CRYPTO_WALLET_POLICY = [
  { id: "hosted", label: "Hosted wallets" },
  { id: "self_hosted", label: "Self-hosted wallets" },
  { id: "third_party", label: "Third-party wallets" },
] as const;

export const CRYPTO_CONTROLS = [
  { id: "segregation", label: "Client assets are segregated" },
  { id: "client_funds_permission", label: "Client-funds permissions held" },
  { id: "multi_user_approval", label: "Multi-user approval controls" },
  { id: "api", label: "API available" },
] as const;

export const CRYPTO_ASSET_TYPES = [
  { id: "digital_asset", label: "Digital asset" },
  { id: "stablecoin", label: "Stablecoin" },
] as const;

/* ─── PR10 Tools ──────────────────────────────────────────────────────────────────────────────────────────── */

export const TOOL_CATALOGUE = [
  { id: "core_banking_payments", label: "Core banking or payments software" },
  { id: "onboarding_identity", label: "Customer onboarding and identity verification" },
  { id: "kyb", label: "Business verification (KYB)" },
  { id: "compliance_monitoring", label: "Compliance and monitoring tools" },
  { id: "baas", label: "Banking-as-a-Service (BaaS)" },
] as const;
export type ToolId = (typeof TOOL_CATALOGUE)[number]["id"];

export const TOOL_INSTITUTION_TYPES = [
  "Banks",
  "Payment institutions / EMIs",
  "PSPs / MSBs",
  "Crypto-asset service providers",
  "Investment firms / funds",
  "Non-regulated businesses",
] as const;

export const TOOLS_FEE_NOTE =
  "All tools introductions are free, preserve the free non-bank account entitlement and count toward the same overall three introduction opportunities.";

/* ─── PR11 limits, policy upload, onboarding ──────────────────────────────────────────────────────────────── */

export const LIMIT_ANSWERS = [
  { id: "yes", label: "Yes" },
  { id: "no", label: "No" },
  { id: "unconfirmed", label: "Not confirmed" },
] as const;
export type LimitAnswer = (typeof LIMIT_ANSWERS)[number]["id"];

export const POLICY_UPLOAD_FORMATS = [".pdf", ".docx", ".xlsx", ".csv"] as const;
/** Legacy Word/Excel binary formats cannot be read by the extractor; they route to manual entry, not silently ignored. */
export const POLICY_UPLOAD_UNREADABLE = [".doc", ".xls"] as const;

export const ONBOARDING_OPTIONS = [
  { id: "remote_online", label: "Remote online" },
  { id: "recorded_video", label: "Recorded video" },
  { id: "live_video", label: "Live video" },
  { id: "in_person", label: "In-person" },
] as const;

export const ONBOARDING_LANGUAGES = ["English", "Greek", "French", "German", "Spanish", "Italian", "Hebrew", "Arabic", "Other"] as const;

/* ─── PR12 referral agreement ─────────────────────────────────────────────────────────────────────────────── */

export const AGREEMENT_FILE_TYPES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/msword": [".doc"],
};
export const AGREEMENT_MAX_BYTES = 8 * 1024 * 1024;

export const UPLOAD_KINDS = ["signed_agreement", "template_agreement", "introducer_onboarding", "pre_approval_form", "policy"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

/* ─── PR13 states ─────────────────────────────────────────────────────────────────────────────────────────── */

export const PROFILE_STATES = ["draft", "submitted", "in_review", "changes_required", "approved", "paused"] as const;
export type ProfileState = (typeof PROFILE_STATES)[number];

export const PROFILE_STATE_LABELS: Record<ProfileState, string> = {
  draft: "Draft",
  submitted: "Submitted",
  in_review: "In review",
  changes_required: "Needs changes",
  approved: "Approved",
  paused: "Paused",
};

export const INDUSTRY_LOOKUP = new Map(INDUSTRY_CATALOGUE.map((i) => [i.id, i]));
