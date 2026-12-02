"use client";

import type { ReactNode } from "react";
import {
  MERCHANT_CARD_COUNT_KEY,
  MERCHANT_CARD_VOLUME_EUR_KEY,
  MERCHANT_CHANNELS,
  MERCHANT_CONTACT_KEYS as K,
  MERCHANT_EU_AGENT_KEYS as EA,
  MERCHANT_FULFILMENT,
  MERCHANT_HISTORY_KEYS as H,
  MERCHANT_HISTORY_STATUS,
  MERCHANT_OFFICE_STATUS,
  MERCHANT_OWN_BANK_KEY,
  MERCHANT_PLATFORMS,
  MERCHANT_SALES_ROLE,
  MERCHANT_SETTLEMENT_BOTH_MODES,
  MERCHANT_SETTLEMENT_KEYS as S,
  MERCHANT_SETTLEMENT_TYPE,
  MERCHANT_STEP,
  MERCHANT_UBO_KEYS,
  MERCHANT_WEBSITE_STATUS,
  channelKey,
  chargebackCountKey,
  chargebackRatioKey,
  chargebackUnavailableKey,
  formatChargebackMonthLabel,
  methodDef,
  parseMarkets,
  parseMethodRows,
  receiveNotSureKey,
  receiveRailKey,
  salesRoleKey,
} from "@/lib/questionnaire/merchant-config";
import {
  activeCryptoPairs,
  activeSettlementCurrencies,
  applicableHistoryMonths,
  bool,
  capacityLabelForDocument,
  checkoutSameAsWebsite,
  effectiveCheckoutUrl,
  euAgentState,
  industryLabelsFor,
  isCrmIndustry,
  licenceState,
  merchantIndustryIds,
  merchantNeedsAuthorityRoute,
  normaliseCheckoutStatus,
  num,
  parseJsonList,
  receivingRailOptions,
  settlementIncludesCrypto,
  settlementIncludesFiat,
  settlementSplit,
  str,
} from "@/lib/questionnaire/merchant-helpers";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onEdit: (step: number) => void;
};

function SummaryCard({
  title,
  step,
  onEdit,
  children,
}: {
  title: string;
  step: number;
  onEdit: (s: number) => void;
  children: ReactNode;
}) {
  return (
    <section className="panel summary-card">
      <header className="flex justify-between items-center gap-3 mb-3">
        <h2 className="mt-0">{title}</h2>
        <button type="button" className="mini" onClick={() => onEdit(step)}>
          Edit
        </button>
      </header>
      <dl className="summary">{children}</dl>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="summary-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

const pct = (v: unknown) => (str(v) ? `${str(v)}%` : "");
const eur = (v: unknown) => {
  const n = num(v);
  return n === null ? "" : `€${n.toLocaleString("en-GB")}`;
};

/**
 * MC11.1: every ACTIVE answer as concise label/value rows with Edit links. Retired pages, the extra website
 * summary and hidden branches are never shown.
 */
export function MerchantSummary({ values, pickers, onEdit }: Props) {
  const ids = merchantIndustryIds(values, pickers);
  const lic = licenceState(values, ids);
  const entityType = str(values["entity-type"]);
  const association = /^association$/i.test(entityType);
  const online = bool(values[channelKey("online")]) || bool(values.online);
  const pos = bool(values[channelKey("pos")]) || bool(values.pos);
  const markets = parseMarkets(values).filter((m) => (num(m.sharePercent) ?? 0) > 0);
  const methods = parseMethodRows(values).filter((m) => (num(m.sharePercent) ?? 0) > 0);
  const cards = methods.find((m) => m.id === "cards");
  const historyStatus = str(values[H.status] || values.history);
  const settleType = str(values[S.type] || values["settlement-type"]);
  const split = settlementSplit(values);
  const group = str(values.group);
  const agent = euAgentState(values, ids);
  const agentYes = agent.applicable && str(values[EA.question]) === "Yes";
  const websiteStatus = str(values["website-status"] || values["merchant-website-status"]);
  const platformId = str(values.platform || values["merchant-platform"]);
  const salesRole = str(values[salesRoleKey()]);
  const corps = values.corporate === "Yes" ? parseJsonList<{ legalName?: string; jurisdiction?: string; shareholding?: string }>(values[MERCHANT_UBO_KEYS.corporateShareholders]) : [];
  const ubos = parseJsonList<{ fullName?: string; dob?: string; ownership?: string; holding?: string }>(values[MERCHANT_UBO_KEYS.ubos]);
  const roles = parseJsonList<{ role?: string; fullName?: string; dob?: string }>(values[MERCHANT_UBO_KEYS.roles]);
  const months = applicableHistoryMonths(values);
  const markAll = bool(values[H.unavailableAll]);
  const fiatCurrencies = activeSettlementCurrencies(values, pickers);
  const pairs = activeCryptoPairs(values);

  const channels = MERCHANT_CHANNELS.filter((c) => bool(values[channelKey(c.id)]) || bool(values[c.id]))
    .map((c) => c.label)
    .join("; ");

  const chargebackLines = months.map((ym) => {
    if (markAll || bool(values[chargebackUnavailableKey(ym)])) return `${formatChargebackMonthLabel(ym)}: unavailable`;
    return `${formatChargebackMonthLabel(ym)}: ${str(values[chargebackCountKey(ym)]) || "—"} chargebacks, ${
      str(values[chargebackRatioKey(ym)]) || "—"}%`;
  });

  const needsAuth = merchantNeedsAuthorityRoute(values);

  return (
    <>
      <SummaryCard title="Contact and authority" step={MERCHANT_STEP.contact} onEdit={onEdit}>
        <Row label="Main contact" value={str(values[K.name])} />
        <Row label="Email" value={str(values[K.email])} />
        <Row label="Capacity" value={capacityLabelForDocument(values)} />
        <Row
          label="Authority"
          value={
            needsAuth
              ? str(values[K.authorityStatus]) === "accepted"
                ? "Accepted"
                : "Not yet accepted"
              : values[K.declaration] === true
                ? "Director declaration"
                : ""
          }
        />
        {needsAuth && <Row label="Director / signatory" value={str(values[K.signatoryName])} />}
      </SummaryCard>

      <SummaryCard title="Entity details" step={MERCHANT_STEP.entity} onEdit={onEdit}>
        <Row label="Registered name" value={str(values["company-name"])} />
        <Row label="Legal entity type" value={entityType} />
        <Row label="Incorporation country" value={str(values.incorporation)} />
        <Row label="Incorporation date" value={str(values["incorporation-date"])} />
        <Row
          label="Registration"
          value={bool(values["registration-notissued"]) ? "No identifier issued" : str(values.registration)}
        />
      </SummaryCard>

      <SummaryCard title="Business activity" step={MERCHANT_STEP.business} onEdit={onEdit}>
        <Row label="Website" value={websiteStatus === "available" ? str(values.website) : MERCHANT_WEBSITE_STATUS.find((s) => s.value === websiteStatus)?.label ?? ""} />
        {(websiteStatus === "under_development" || websiteStatus === "not_applicable") && (
          <Row label="Reason" value={str(values["website-reason"] || values["website-unavailable-reason"])} />
        )}
        <Row label="Industries" value={industryLabelsFor(ids).join("; ")} />
        <Row label="Business description" value={str(values.activity)} />
        {lic.mode !== "none" && lic.asksRequirement && <Row label="Authorisation required" value={str(values.licence)} />}
        {lic.needsDetails && (
          <>
            <Row label="Licence" value={str(values["licence-name"])} />
            <Row label="Reference" value={str(values["licence-number"])} />
            <Row label="Regulator" value={str(values["licence-authority"])} />
            <Row label="Jurisdiction" value={str(values["licence-jurisdiction"])} />
            {bool(values["licence-holder-different"]) && <Row label="Licence holder" value={str(values["licence-holder"])} />}
          </>
        )}
        {lic.clarification && <Row label="Licence" value="To be clarified" />}
        <Row label="Offices" value={MERCHANT_OFFICE_STATUS.find((o) => o.value === str(values.offices || values["office-status"]))?.label ?? ""} />
        {str(values.offices) === "other_countries" && (
          <Row label="Operating countries" value={(pickers["operating-countries"] ?? pickers["office-countries"] ?? []).join(", ")} />
        )}
        <Row label="Employees" value={str(values.employees)} />
      </SummaryCard>

      <SummaryCard title="Payment channels and integration" step={MERCHANT_STEP.channels} onEdit={onEdit}>
        <Row label="Channels" value={channels} />
        {online && (
          <>
            <Row
              label="Checkout"
              value={
                normaliseCheckoutStatus(values) === "live"
                  ? checkoutSameAsWebsite(values)
                    ? "Company website"
                    : effectiveCheckoutUrl(values)
                  : normaliseCheckoutStatus(values) === "pre_launch"
                    ? "Under development / pre-launch"
                    : normaliseCheckoutStatus(values) === "not_decided"
                      ? "Not yet decided"
                      : ""
              }
            />
            {platformId && ids.includes("ecommerce_retail") && (
              <Row label="Platform" value={MERCHANT_PLATFORMS.find((p) => p.id === platformId)?.label ?? platformId} />
            )}
            {isCrmIndustry(ids) && <Row label="CRM / back-office / cashier system" value={str(values["merchant-crm-system"])} />}
            <Row label="Existing gateway" value={str(values.gateway || values["merchant-gateway"])} />
            {str(values.gateway || values["merchant-gateway"]) && (
              <Row label="Gateway" value={str(values["gateway-keep"] || values["merchant-gateway-keep"]).replace(/_/g, " ")} />
            )}
          </>
        )}
        {pos && (
          <>
            <Row
              label="Store countries"
              value={
                bool(values["store-not-yet-decided"]) || str(values["store-countries-status"]) === "not_yet_decided"
                  ? "Not yet decided"
                  : (pickers["physical-store-countries"] ?? pickers["store-countries"] ?? []).join(", ")
              }
            />
            <Row label="Locations" value={str(values["store-locations"] || values["pos-locations"])} />
            <Row label="Terminals" value={str(values["pos-terminals"])} />
            <Row label="Terminal preference" value={str(values["terminal-preference"])} />
          </>
        )}
        <Row label="Sales" value={MERCHANT_SALES_ROLE.find((r) => r.value === salesRole)?.label ?? ""} />
        {(salesRole === "marketplace" || salesRole === "both") && (
          <Row label="Marketplace model" value={str(values["sales-model-description"])} />
        )}
        <Row
          label={isCrmIndustry(ids) ? "Time from payment to account credit" : "Time from payment to delivery or service"}
          value={MERCHANT_FULFILMENT.find((f) => f.value === str(values.fulfilment || values["merchant-fulfilment"]))?.label ?? ""}
        />
      </SummaryCard>

      <SummaryCard title="Customer markets and payment methods" step={MERCHANT_STEP.markets} onEdit={onEdit}>
        {markets.map((m, i) => (
          <Row key={m.id} label={`Market ${i + 1}`} value={`${m.name} · ${pct(m.sharePercent)}`} />
        ))}
        {methods.map((m) => {
          const def = methodDef(m.id);
          const extra =
            m.id === "local_a2a"
              ? (m.local ?? []).map((l) => `${l.name || "Local method"} (${l.currencies.join(", ")})`).join("; ")
              : m.id === "crypto"
                ? ""
                : m.currencies.join(", ");
          return <Row key={m.id} label={def?.label ?? m.id} value={`${pct(m.sharePercent)}${extra ? ` · ${extra}` : ""}`} />;
        })}
        {cards && (
          <>
            <Row
              label="Card volume (monthly, EUR equivalent)"
              value={bool(values["merchant-card-unknown"]) ? "Not yet known" : eur(values[MERCHANT_CARD_VOLUME_EUR_KEY])}
            />
            <Row
              label="Card transactions (monthly)"
              value={bool(values["merchant-card-unknown"]) ? "Not yet known" : str(values[MERCHANT_CARD_COUNT_KEY])}
            />
          </>
        )}
      </SummaryCard>

      <SummaryCard title="Processing history" step={MERCHANT_STEP.history} onEdit={onEdit}>
        <Row label="Card processing" value={MERCHANT_HISTORY_STATUS.find((s) => s.value === historyStatus)?.label ?? ""} />
        {(historyStatus === "currently" || historyStatus === "previously") && (
          <>
            <Row label="Completed months" value={str(values[H.months])} />
            {historyStatus === "previously" && <Row label="Last processing month" value={str(values[H.lastMonth])} />}
            {chargebackLines.map((l, i) => (
              <Row key={i} label="Chargebacks" value={l} />
            ))}
            <Row label="Current provider" value={str(values["merchant-current-provider"] || values["current-provider"])} />
            <Row label="Fraud ratio" value={pct(values["merchant-fraud"] || values["fraud-ratio"])} />
          </>
        )}
        <Row label="PCI DSS" value={str(values["merchant-pci"]).replace(/_/g, " ")} />
      </SummaryCard>

      <SummaryCard title="Settlement" step={MERCHANT_STEP.settlement} onEdit={onEdit}>
        <Row label="Bank account in the applicant's own name" value={str(values[MERCHANT_OWN_BANK_KEY])} />
        <Row label="Settlement type" value={MERCHANT_SETTLEMENT_TYPE.find((t) => t.value === settleType)?.label ?? ""} />
        {settleType === "both" && (
          <Row label="Both" value={MERCHANT_SETTLEMENT_BOTH_MODES.find((m) => m.value === str(values[S.bothMode]))?.label ?? ""} />
        )}
        {split && <Row label="Split" value={`${split.fiat}% fiat / ${split.crypto}% crypto`} />}
        {settlementIncludesFiat(settleType) &&
          fiatCurrencies.map((code) => {
            const rails = receivingRailOptions(code)
              .filter((r) => bool(values[receiveRailKey(r.id)]))
              .map((r) => r.label);
            return (
              <Row
                key={code}
                label={`${code} account can receive`}
                value={bool(values[receiveNotSureKey(code)]) ? "Not sure" : rails.join("; ")}
              />
            );
          })}
        {settlementIncludesCrypto(settleType) && (
          <>
            <Row label="Crypto settlement" value={pairs.map((p) => `${p.asset} on ${p.network}`).join("; ")} />
            <Row label="Own wallet / custodial account" value={str(values[S.walletReady])} />
          </>
        )}
      </SummaryCard>

      <SummaryCard title="Ownership and control" step={MERCHANT_STEP.ownership} onEdit={onEdit}>
        <Row label="Part of a group" value={group} />
        {group === "Yes" && <Row label="Group name" value={str(values["group-name"])} />}
        {agent.applicable && <Row label="EU payment agent subsidiary" value={str(values[EA.question])} />}
        {agentYes && (
          <>
            <Row label="EU subsidiary" value={`${str(values[EA.name])}, ${str(values[EA.country])}`} />
            <Row label="Include subsidiary options" value={values[EA.include] === true ? "Yes" : "No"} />
          </>
        )}
        {!association &&
          corps.map((c, i) => (
            <Row key={`c${i}`} label="Shareholder entity" value={`${c.legalName || "—"}, ${c.jurisdiction || "—"} · ${pct(c.shareholding)}`} />
          ))}
        {!association &&
          ubos.map((u, i) => (
            <Row
              key={`u${i}`}
              label="Beneficial owner"
              value={`${u.fullName || "—"} · born ${u.dob || "—"} · ${pct(u.ownership)} ${u.holding ? `(${u.holding.toLowerCase()})` : ""}`}
            />
          ))}
        {!association && str(values["ownership-clarification"]) && (
          <Row label="Unconfirmed structure" value={str(values["ownership-clarification"])} />
        )}
        {association &&
          roles.map((r, i) => <Row key={`r${i}`} label={r.role || "Control person"} value={`${r.fullName || "—"} · born ${r.dob || "—"}`} />)}
      </SummaryCard>
    </>
  );
}
