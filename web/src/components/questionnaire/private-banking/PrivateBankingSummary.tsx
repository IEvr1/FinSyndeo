"use client";

import type { ReactNode } from "react";
import {
  PB_BANK_OWNERSHIP,
  PB_BASELINE_ACCOUNT,
  PB_CRYPTO_CONVERSIONS,
  PB_CRYPTO_DESTINATIONS,
  PB_CRYPTO_ORIGINS,
  PB_CRYPTO_REASONS,
  PB_FUND_METHODS,
  PB_FX_REASONS,
  PB_INCOMING_PURPOSES,
  PB_OUTGOING_PURPOSES,
  PB_PAYMENT_ROUTES,
  PB_SERVICES,
  PB_WEALTH_SOURCES,
  amountBandLabel,
  countBandLabel,
  currLevelKey,
  cxReasonKey,
  formatBandAmount,
  fxReasonKey,
  inAmountKey,
  inCountKey,
  inPurposeKey,
  inStateKey,
  outAmountKey,
  outCountKey,
  outPurposeKey,
  outStateKey,
  placementBandById,
  railKey,
  svcKey,
  wealthKey,
} from "@/lib/questionnaire/private-banking-config";
import { parseFxRows, pbFxApplies, pbIsMulticurrency, pbSelectedCurrencies } from "@/lib/questionnaire/pb-helpers";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onEdit: (step: number) => void;
};

function fmtEur(amount: string) {
  const n = Number(amount);
  if (!amount || !Number.isFinite(n)) return "";
  return formatBandAmount(n, "EUR");
}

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

/** Compact label/value row. Empty values are omitted so inactive fields never appear. */
function Row({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="summary-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function levelLabel(v: unknown) {
  return v === "required" ? "Must-have" : "Good to have";
}

function activityLine(
  values: QuestionnaireValues,
  codes: string[],
  dir: "in" | "out"
): string {
  return codes
    .map((c) => {
      const state = String(values[dir === "in" ? inStateKey(c) : outStateKey(c)] ?? "");
      if (!state) return "";
      if (state === "none") return `${c}: no activity expected`;
      if (state === "unknown") return `${c}: not yet known`;
      const count = String(values[dir === "in" ? inCountKey(c) : outCountKey(c)] ?? "");
      const amount = String(values[dir === "in" ? inAmountKey(c) : outAmountKey(c)] ?? "");
      return `${c}: ${count ? countBandLabel(count) : "—"} transfers / ${amount ? amountBandLabel(amount, c) : "—"}`;
    })
    .filter(Boolean)
    .join("; ");
}

export function PrivateBankingSummary({ values, pickers, onEdit }: Props) {
  const rep = values["pb-who"] === "representative";
  const method = String(values["pb-fund-method"] ?? "");
  const own = String(values["pb-own-funds"] ?? "");
  const codes = pbSelectedCurrencies(values, pickers);
  const multi = pbIsMulticurrency(values);

  const extras = PB_SERVICES.filter((s) => values[svcKey(s.id)] === true)
    .map((s) => `${s.label} (${levelLabel(values[`pb-svc-level:${s.id}`])})`)
    .join("; ");
  const currencies = codes.map((c) => `${c} (${levelLabel(values[currLevelKey(c)])})`).join(", ");
  const rails = PB_PAYMENT_ROUTES.filter((r) => values[railKey(r.id)] === true)
    .map((r) => r.label)
    .join("; ");
  const wealth = PB_WEALTH_SOURCES.filter((s) => values[wealthKey(s.id)] === true)
    .map((s) => s.label)
    .join("; ");

  const inActive = codes.some((c) => values[inStateKey(c)] === "expected");
  const outActive = codes.some((c) => values[outStateKey(c)] === "expected");
  const inPurposes = PB_INCOMING_PURPOSES.filter((p) => values[inPurposeKey(p.id)] === true)
    .map((p) => p.label)
    .join("; ");
  const outPurposes = PB_OUTGOING_PURPOSES.filter((p) => values[outPurposeKey(p.id)] === true)
    .map((p) => p.label)
    .join("; ");

  const band = placementBandById(String(values["pb-placement-band"] ?? ""));
  const fxRows = parseFxRows(values).filter((r) => r.source && r.target);
  const fxReasons = PB_FX_REASONS.filter((r) => values[fxReasonKey(r.id)] === true)
    .map((r) => r.label)
    .join("; ");
  const cxReasons = PB_CRYPTO_REASONS.filter((r) => values[cxReasonKey(r.id)] === true)
    .map((r) => r.label)
    .join("; ");
  const fxShown = pbFxApplies(values, pickers) && values["pb-fx"];
  const cx = String(values["pb-cx"] ?? "");

  return (
    <>
      <SummaryCard title="Main contact" step={24} onEdit={onEdit}>
        <Row label="Completing for" value={rep ? "On behalf of a client" : "Myself"} />
        <Row label="Main contact" value={String(values["pb-contact-name"] ?? "")} />
        <Row label="Contact email" value={String(values["pb-contact-email"] ?? "")} />
        {rep && (
          <>
            <Row
              label="Capacity"
              value={
                values["pb-rep-capacity"] === "Other"
                  ? String(values["pb-rep-capacity-other"] ?? "")
                  : String(values["pb-rep-capacity"] ?? "")
              }
            />
            <Row label="Firm" value={String(values["pb-rep-firm"] ?? "")} />
            <Row label="Client" value={String(values["pb-client-name"] ?? "")} />
            <Row label="Written authority" value={String(values["pb-authority-status"] ?? "not requested")} />
          </>
        )}
      </SummaryCard>

      <SummaryCard title="Personal details" step={20} onEdit={onEdit}>
        <Row label="Name" value={String(values["pb-name"] ?? "")} />
        <Row label="Surname" value={String(values["pb-surname"] ?? "")} />
        <Row label="Date of birth" value={String(values["pb-dob"] ?? "")} />
        <Row label="Email" value={String(values["pb-email"] ?? "")} />
        <Row label="Nationalities" value={(pickers["pb-nationality"] ?? []).join(", ")} />
        <Row label="Residence" value={String(values["pb-residence"] ?? "")} />
        <Row label="Tax residence" value={(pickers["pb-tax"] ?? []).join(", ")} />
      </SummaryCard>

      <SummaryCard title="Your private banking needs" step={21} onEdit={onEdit}>
        <Row label="Account" value={`${PB_BASELINE_ACCOUNT.label} (included)`} />
        <Row label="Additional services" value={extras || "None selected"} />
        <Row label="Other service" value={String(values["pb-needs-text"] ?? "")} />
        <Row label="Extra needs" value={String(values["pb-needs-extra"] ?? "")} />
        <Row label="Expected placement" value={fmtEur(String(values["pb-transfer"] ?? ""))} />
        <Row label="Quick Check band" value={band && band.min !== null ? band.label : ""} />
        <Row label="Intended investment" value={fmtEur(String(values["pb-investment"] ?? ""))} />
        <Row label="Account currencies" value={currencies} />
        <Row label="Multicurrency account" value={multi ? "Yes — balances held in one account" : ""} />
        <Row label="Payment methods" value={rails} />
        <Row label="Current banking relationships" value={(pickers["pb-current-banks"] ?? []).join(", ")} />
        <Row label="Relationship language" value={String(values["pb-language"] ?? "")} />
      </SummaryCard>

      <SummaryCard title="Your background & funding" step={22} onEdit={onEdit}>
        <Row label="Professional status" value={String(values["pb-occupation"] ?? "")} />
        <Row label="Occupation / activity" value={String(values["pb-career"] ?? "")} />
        <Row label="Sources of wealth" value={wealth} />
        <Row label="Additional background" value={String(values["pb-background-extra"] ?? "")} />
      </SummaryCard>

      <SummaryCard title="Funding and expected activity" step={23} onEdit={onEdit}>
        <Row label="Funding method" value={PB_FUND_METHODS.find((m) => m.id === method)?.label ?? ""} />
        {method === "bank_transfer" && (
          <>
            <Row label="Transfer from" value={PB_BANK_OWNERSHIP.find((o) => o.value === own)?.label ?? ""} />
            {own === "No" && (
              <>
                <Row label="Third-party sender" value={String(values["pb-third-party-name"] ?? "")} />
                <Row label="Relationship" value={String(values["pb-third-party-relationship"] ?? "")} />
                <Row label="Reason" value={String(values["pb-third-party-reason"] ?? "")} />
              </>
            )}
          </>
        )}
        {method === "crypto_wallet" && (
          <>
            <Row
              label="Crypto held at"
              value={PB_CRYPTO_ORIGINS.find((o) => o.id === values["pb-crypto-origin"])?.label ?? ""}
            />
            <Row label="Platform" value={String(values["pb-crypto-platform"] ?? "")} />
            <Row
              label="Arrives as"
              value={PB_CRYPTO_CONVERSIONS.find((o) => o.id === values["pb-crypto-conversion"])?.label ?? ""}
            />
            <Row label="Receiving currency" value={String(values["pb-crypto-fiat-currency"] ?? "")} />
            <Row label="Asset / network" value={[values["pb-crypto-asset"], values["pb-crypto-network"]].filter(Boolean).join(" / ")} />
          </>
        )}
        <Row label="Initial origin countries" value={(pickers["pb-origin-country"] ?? []).join(", ")} />
        <Row label="Incoming" value={activityLine(values, codes, "in")} />
        {inActive && (
          <>
            <Row label="Funds come from" value={(pickers["pb-incoming"] ?? []).join(", ")} />
            <Row label="Incoming purpose" value={inPurposes} />
          </>
        )}
        <Row label="Outgoing" value={activityLine(values, codes, "out")} />
        {outActive && (
          <>
            <Row label="Funds are sent to" value={(pickers["pb-outgoing"] ?? []).join(", ")} />
            <Row label="Outgoing purpose" value={outPurposes} />
          </>
        )}
      </SummaryCard>

      <SummaryCard title="FX and crypto activity" step={25} onEdit={onEdit}>
        {fxShown && <Row label="Currency exchange" value={String(values["pb-fx"] ?? "")} />}
        {fxShown && values["pb-fx"] === "Yes" && (
          <>
            {fxRows.map((r, i) => (
              <Row
                key={i}
                label={`Exchange ${i + 1}`}
                value={`${r.source} → ${r.target}; ${r.volume} ${r.source}/month; ${r.count ? countBandLabel(r.count) : "—"} exchanges`}
              />
            ))}
            <Row label="Reasons" value={fxReasons} />
          </>
        )}
        <Row label="Convert funds to crypto for own wallet" value={cx} />
        {cx === "Yes" && (
          <>
            <Row label="Fiat / asset" value={[values["pb-cx-fiat"], values["pb-cx-asset"]].filter(Boolean).join(" → ")} />
            <Row
              label="Destination"
              value={PB_CRYPTO_DESTINATIONS.find((d) => d.id === values["pb-cx-destination"])?.label ?? ""}
            />
            <Row label="Platform" value={String(values["pb-cx-platform"] ?? "")} />
            <Row
              label="Monthly"
              value={`${String(values["pb-cx-amount"] ?? "")} ${String(values["pb-cx-fiat"] ?? "")}; ${
                values["pb-cx-count"] ? countBandLabel(String(values["pb-cx-count"])) : "—"
              } transfers`}
            />
            <Row label="Reason" value={cxReasons} />
          </>
        )}
      </SummaryCard>
    </>
  );
}
