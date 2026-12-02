/**
 * Active-answer rows for the correspondent review page and the Admin DOCX profile (CR07.2 / CR11.2).
 * Hidden, inactive and retired fields are omitted. Pure: no React.
 */

import {
  CO_ACCOUNT_STRUCTURES,
  CO_CLIENT_TYPES,
  CO_CRYPTO_SERVICES,
  CO_NON_SHARE_ROLES,
  CO_OPERATOR_OPTIONS,
  CO_OWNERSHIP_MODELS,
  CO_PAYMENT_ROUTES,
  CO_QC_KEYS,
  CO_TOOLS,
  accountScopeLabel,
  amountBandLabel,
  authorisationJurisdiction,
  coCapacityLabel,
  coCryptoServiceKey,
  coRailKey,
  currencyLevel,
  directAccessState,
  flowCountriesKey,
  flowKey,
  flowState,
  institutionCategoryLabel,
  normaliseCountBand,
  parseJsonList,
  regionDisplayLabel,
  websiteUnavailableKey,
  type CoCorporateShareholder,
  type CoFlowScope,
  type CoUbo,
} from "./correspondent-config";
import { underlyingIndustryIds } from "./correspondent-typed";
import { PB_EXCLUSIONS_PICKER } from "./pb-helpers";
import { activeCorrespondentBranch, activeExistingProviders } from "./validate-correspondent";
import { industryLabel } from "@/lib/catalogues/industries";
import type { CountryPickers, QuestionnaireValues } from "./types";

export type CoSummaryRow = { label: string; value: string };
export type CoSummarySection = { title: string; step: number; rows: CoSummaryRow[] };

function s(v: unknown): string {
  return String(v ?? "").trim();
}

function levelLabel(v: string): string {
  return v === "required" ? "Must-have" : v === "preferred" ? "Good to have" : "—";
}

function flowLines(scope: CoFlowScope, currencies: readonly string[], values: QuestionnaireValues, pickers: CountryPickers): string {
  const lines: string[] = [];
  for (const code of currencies) {
    for (const dir of ["in", "out"] as const) {
      const state = flowState(values, scope, code, dir);
      if (!state) continue;
      const dirLabel = dir === "in" ? "Incoming" : "Outgoing";
      if (state === "none") lines.push(`${code} ${dirLabel}: no activity`);
      else if (state === "unknown") lines.push(`${code} ${dirLabel}: not yet known`);
      else {
        const amount = s(values[flowKey(scope, code, dir, "amount")]);
        const count = normaliseCountBand(values[flowKey(scope, code, dir, "count")]);
        const countries = (pickers[flowCountriesKey(scope, code, dir)] ?? []).join(", ");
        const purpose = s(values[flowKey(scope, code, dir, "purpose")]);
        lines.push(
          `${code} ${dirLabel}: ${amount ? amountBandLabel(amount, code) : "—"}, ${count || "—"} payments/month` +
            (countries ? `; countries ${countries}` : "") +
            (purpose ? `; purpose ${purpose}` : "")
        );
      }
    }
  }
  return lines.join(" · ");
}

export function correspondentSummary(values: QuestionnaireValues, pickers: CountryPickers): CoSummarySection[] {
  const b = activeCorrespondentBranch(values, pickers);
  const underlying = underlyingIndustryIds(values);
  const clients = CO_CLIENT_TYPES.filter((t) => values[`co-client:${t.id}`] === true).map((t) => t.label);
  const currencies = b.selectedCurrencies.map((c) => `${c} (${levelLabel(currencyLevel(values, c))})`);
  const rails = CO_PAYMENT_ROUTES.filter((r) => values[coRailKey(r.id)] === true && b.selectedCurrencies.includes(r.currency)).map((r) => r.label);
  const structures = CO_ACCOUNT_STRUCTURES.filter((x) => b.structures.includes(x.id)).map((x) => x.label);
  const tools = CO_TOOLS.filter((t) => b.tools.includes(t.id)).map((t) => t.label);
  const providers = activeExistingProviders(values);
  const model = b.ownershipModel;
  const ubos = parseJsonList<CoUbo>(values["co-ubos"]).filter((u) => s(u.fullName));
  const corps = b.corporateYes ? parseJsonList<CoCorporateShareholder>(values["co-corporate-shareholders"]) : [];
  const operator = CO_OPERATOR_OPTIONS.find((o) => o.id === s(values["co-operator"]))?.label ?? (directAccessState(values) ? directAccessState(values) : "");
  const website = values[websiteUnavailableKey()] === true ? `Unavailable / under development — ${s(values["co-website-reason"])}` : s(values["fi-website"]);

  const rowsOf = (rows: Array<[string, string]>): CoSummaryRow[] => rows.filter(([, v]) => v).map(([label, value]) => ({ label, value }));

  const sections: CoSummarySection[] = [];

  sections.push({
    title: "Main contact and authority",
    step: 71,
    rows: rowsOf([
      ["Applicant", `${s(values["company-name"])}${s(values.registration) ? ` (${s(values.registration)})` : ""}`],
      ["Main contact", s(values["contact-name"])],
      ["Contact email", s(values["contact-email"])],
      ["Capacity", coCapacityLabel(values)],
      ["Authority", s(values["co-authority-status"]) === "accepted" ? "Accepted" : values["representative-authority"] === true ? "Director declaration" : s(values["co-authority-status"]) || "Pending"],
    ]),
  });

  sections.push({
    title: "Institution details",
    step: 72,
    rows: rowsOf([
      ["Institution category", institutionCategoryLabel(b.category)],
      ["Registered legal name", s(values["company-name"])],
      ["Incorporation country", s(values.incorporation)],
      ["Registration number", values["registration-notissued"] === true ? "Not issued" : s(values.registration)],
      ["Website", website],
      ["Lookup", s(values[CO_QC_KEYS.lookupStatus]) && s(values[CO_QC_KEYS.lookupStatus]) !== "not_run" ? `${s(values[CO_QC_KEYS.lookupStatus])} (unverified)` : ""],
    ]),
  });

  sections.push({
    title: "Institution profile",
    step: 30,
    rows: rowsOf([
      ["Regulatory status", s(values["fi-status"])],
      ["Authorisation jurisdiction", authorisationJurisdiction(values)],
      ["Regulator / authority", s(values["fi-regulatory"])],
      ["Licence / registration reference", s(values["fi-reference"])],
      ["Public register URL", s(values["fi-register-link"])],
      ["Permitted activities", s(values["fi-permitted"])],
      ["Operating model", s(values["fi-activities"])],
      ...(b.isMsbCanada
        ? ([
            ["Canadian staffed office", s(values["msb-office"])],
            ["Director based in Canada", s(values["msb-director"])],
            ["Bank of Canada PSP registration", s(values["msb-boc"])],
          ] as Array<[string, string]>)
        : []),
      ...(b.isCrypto
        ? ([
            ["Crypto services", CO_CRYPTO_SERVICES.filter((c) => values[coCryptoServiceKey(c.id)] === true).map((c) => c.label).join("; ")],
            ["Crypto-assets / networks", s(values["casp-assets"])],
            ["EU crypto activity", s(values["casp-eu"])],
            ...(b.micaApplies ? ([["MiCA status", s(values["casp-mica"])]] as Array<[string, string]>) : []),
            ["Self-hosted wallets", s(values["casp-wallets"])],
            ["Travel Rule", s(values["casp-travel"])],
            ["Blockchain screening", s(values["casp-chain"])],
          ] as Array<[string, string]>)
        : []),
    ]),
  });

  sections.push({
    title: "Underlying clients",
    step: 31,
    rows: rowsOf([
      ["Client types", clients.join(", ")],
      ["Industries / activities", s(values["fi-client-profile"])],
      ["Shared industries", [...underlying.ids, ...underlying.inferred].map(industryLabel).join("; ")],
      ["Client regions", b.regions.map(regionDisplayLabel).join("; ")],
      ["Nested institution processing", s(values["fi-downstream"])],
      ...(b.nestedYes ? ([["Nested details", s(values["fi-downstream-text"])]] as Array<[string, string]>) : []),
      ["Who operates the account", operator],
      ...(b.directAccess === "yes" ? ([["Access / controls", s(values["co-operator-text"])]] as Array<[string, string]>) : []),
    ]),
  });

  sections.push({
    title: "Services & flows",
    step: 32,
    rows: rowsOf([
      ["Account scope", accountScopeLabel(values)],
      ["Client-funds structures", structures.join("; ")],
      ["Additional services", b.selectedServices.map((x) => x.label).join("; ")],
      ["Operational tools", tools.join("; ")],
      ["Currencies", currencies.join(", ")],
      ["Multicurrency", b.multicurrency ? levelLabel(s(values["co-curr-multi-level"])) : ""],
      ["Payment rails", rails.join("; ")],
      ["Operating account flows", flowLines("operating", b.selectedCurrencies, values, pickers)],
      ...(b.clientFunds ? ([["Client-funds account flows", flowLines("client", b.selectedCurrencies, values, pickers)]] as Array<[string, string]>) : []),
    ]),
  });

  sections.push({
    title: "Compliance",
    step: 33,
    rows: rowsOf([
      ["MLRO", s(values["fi-mlro"])],
      ["MLRO location", values["co-mlro-in-incorp"] === true ? `${s(values.incorporation)} (country of incorporation)` : s(values["fi-mlro-country"])],
      ["Documented AML/KYC controls", s(values["fi-aml"])],
      ["Independent AML review", s(values["fi-audit"])],
      ...(b.auditYes ? ([["Review year", s(values["fi-audit-year"])]] as Array<[string, string]>) : []),
    ]),
  });

  sections.push({
    title: "Existing relationships",
    step: 39,
    rows: rowsOf([
      ["Reason for relationship", s(values["fi-reason"])],
      ["Existing providers", providers.length ? providers.map((p) => [p.name, p.country, p.status].filter(Boolean).join(" · ")).join("; ") : "None provided"],
    ]),
  });

  sections.push({
    title: "Ownership & control",
    step: 4,
    rows: rowsOf([
      ["Ownership model", CO_OWNERSHIP_MODELS.find((m) => m.id === model)?.label ?? ""],
      ...(model === "listed"
        ? ([
            ["Stock exchange", s(values["co-listing-exchange"])],
            ["Ticker / reference", s(values["co-listing-ticker"])],
          ] as Array<[string, string]>)
        : []),
      ...(b.corporateYes
        ? ([["Corporate shareholders", corps.map((c) => `${s(c.name) || "—"} · ${s(c.jurisdiction) || "—"} · ${s(c.shareholding) || "—"}%`).join("; ")]] as Array<[string, string]>)
        : model === "shares" || model === "partnership"
          ? ([["Corporate shareholders", s(values.corporate)]] as Array<[string, string]>)
          : []),
      ...(model !== "listed"
        ? ([
            [
              model === "non_share" ? "Control persons" : "Beneficial owners",
              ubos
                .map((u) => {
                  const nats = (u.nationalities ?? []).join("/");
                  const head = `${s(u.fullName)} · born ${s(u.dob) || "—"}`;
                  if (model === "non_share") return `${head} · ${CO_NON_SHARE_ROLES.find((r) => r === u.role) ?? u.role ?? "role"} · ${nats || "—"} · resides ${s(u.residence) || "—"}`;
                  return `${head} · ${s(u.ownership) || "—"}% (${s(u.mode) || "—"}${u.mode === "Indirectly" && s(u.intermediary) ? `: ${s(u.intermediary)}` : ""}) · ${nats || "—"} · resides ${s(u.residence) || "—"}`;
                })
                .join("; "),
            ],
            ["Ownership clarification", s(values["ownership-clarification"])],
          ] as Array<[string, string]>)
        : []),
      ["Part of a group", s(values.group)],
      ...(b.groupYes
        ? ([
            ["Group name", s(values["group-name"])],
            ["Serve other group companies", s(values["group-same-institution"])],
            ...(model === "shares" || model === "partnership"
              ? ([["Personal account for a beneficial owner", s(values["group-ubo-personal"])]] as Array<[string, string]>)
              : []),
          ] as Array<[string, string]>)
        : []),
    ]),
  });

  void PB_EXCLUSIONS_PICKER;
  return sections;
}

export function correspondentExclusions(pickers: CountryPickers): string[] {
  return pickers[PB_EXCLUSIONS_PICKER] ?? [];
}
