"use client";

import type { ReactNode } from "react";
import {
  LE_AMOUNT_BANDS,
  LE_BANK_REL_COUNT,
  LE_BANK_STEP_LABELS,
  LE_CF_STRUCTURES,
  LE_COUNT_BANDS,
  LE_OFFICE_MODES,
  LE_PARTNER_ROUTES,
  LE_REMOTE_KEY,
  LE_REMOTE_OPTIONS,
  LE_SERVICES,
  LE_STEP,
  LE_SUB_COUNT,
  LE_UNDERLYING_FACILITIES,
  LE_WEBSITE_STATUS,
  accountLabel,
  bandLabel,
  cbPurposes,
  clientQuestion,
  controlMode,
  euAgentApplicable,
  facilityActive,
  flowPurposes,
  flowState,
  isDescriptionOnlyRole,
  isTrust,
  leAmountKey,
  leBankRelKey,
  leCfStructureKey,
  leClientDescKey,
  leCorpJurKey,
  leCorpPctKey,
  leCountKey,
  leCountriesId,
  leCountriesUnknownKey,
  leCounterpartyKey,
  leCurrLevelKey,
  leFlowPurposeKey,
  leFlowPurposeOtherKey,
  leNoteKey,
  leSubKey,
  leSvcKey,
  leSvcLevelKey,
  leQcKey,
  licenceActive,
  lePersonCountKey,
  lePersonKey,
  lePersonNatId,
  lePurposeKey,
  leRailKey,
  levelLabel,
  listedPlc,
  multicurrencyRequested,
  otherCurrencies,
  ownershipGroup,
  personPrefix,
  purposeQuestionApplies,
  railsForCurrency,
  rowCount,
  selectedAccounts,
  selectedCurrencies,
  selectedIndustries,
  subsidiaryEntriesApply,
  uboPersonalRequestApplies,
  type LeDirection,
} from "@/lib/questionnaire/legal-entity-bank-config";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = {
  values: QuestionnaireValues;
  pickers: CountryPickers;
  onEdit: (step: number) => void;
};

function SummaryCard({ title, step, onEdit, children }: { title: string; step: number; onEdit: (s: number) => void; children: ReactNode }) {
  return (
    <section className="panel summary-card" data-summary-step={step}>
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

function str(v: unknown): string {
  return String(v ?? "").trim();
}

/**
 * CB07 — compact label/value review with Edit controls. Only active answers are shown: inactive branches (listed-PLC
 * owners, deselected client funds, hidden facilities, inactive groups) never appear.
 */
export function LegalEntityBankSummary({ values, pickers, onEdit }: Props) {
  const trust = isTrust(values);
  const group = ownershipGroup(values);
  const prefix = personPrefix(group);
  const accounts = selectedAccounts(values);
  const currencies = selectedCurrencies(values);
  const both = accounts.length > 1;
  const listed = listedPlc(values);
  const control = controlMode(values);

  const websiteStatus = LE_WEBSITE_STATUS.find((s) => s.value === str(values["website-status"]));
  const officeMode = LE_OFFICE_MODES.find((m) => m.value === str(values.offices));

  const purposes = purposeQuestionApplies(values)
    ? cbPurposes(values)
        .filter((p) => values[lePurposeKey(p.id)] === true)
        .map((p) => (p.id === "facility" && str(values["le-facility-text"]) ? `${p.label}: ${str(values["le-facility-text"])}` : p.label))
        .join("; ")
    : "";
  const services = LE_SERVICES.filter((s) => values[leSvcKey(s.id)] === true)
    .map((s) => `${s.label} (${levelLabel(values[leSvcLevelKey(s.id)])})`)
    .join("; ");
  const currencyText = currencies.map((c) => `${c} (${levelLabel(values[leCurrLevelKey(c)])})`).join(", ");

  function flowText(dir: LeDirection, account: string, code: string): string {
    const state = flowState(values, dir, account, code);
    if (state === "none") return "No activity expected";
    if (state === "unknown") return "Not yet known";
    if (state !== "expected") return "";
    const count = bandLabel(LE_COUNT_BANDS, str(values[leCountKey(dir, account, code)]));
    const amount = bandLabel(LE_AMOUNT_BANDS, str(values[leAmountKey(dir, account, code)]));
    const countries =
      values[leCountriesUnknownKey(dir, account, code)] === true
        ? "Countries not yet known"
        : (pickers[leCountriesId(dir, account, code)] ?? []).join(", ");
    const detail =
      account === "client_funds"
        ? `${clientQuestion(dir)} ${str(values[leClientDescKey(dir, account, code)])}`
        : flowPurposes(dir, account)
            .filter((p) => values[leFlowPurposeKey(dir, account, p.id, code)] === true)
            .map((p) =>
              p.id === "other" && str(values[leFlowPurposeOtherKey(dir, account, code)])
                ? `Other: ${str(values[leFlowPurposeOtherKey(dir, account, code)])}`
                : p.label
            )
            .join("; ");
    return [
      `${count || "—"} payments / ${amount || "—"}`,
      countries,
      detail,
      str(values[leCounterpartyKey(dir, account, code)]) ? `Counterparties: ${str(values[leCounterpartyKey(dir, account, code)])}` : "",
      str(values[leNoteKey(dir, account, code)]),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  const personCount = listed ? 0 : rowCount(values, lePersonCountKey(prefix));
  const personRows: Array<{ label: string; value: string }> = [];
  for (let i = 0; i < personCount; i += 1) {
    const role = str(values[lePersonKey(prefix, "role", i)]);
    const isEntity = str(values[lePersonKey(prefix, "holder", i)]) === "entity" && !isDescriptionOnlyRole(role);
    const pctValue = str(values[lePersonKey(prefix, "pct", i)]);
    const nats = (pickers[lePersonNatId(prefix, i)] ?? []).join(", ");
    const parts = isEntity
      ? [
          role,
          str(values[lePersonKey(prefix, "ename", i)]),
          `Entity in ${str(values[lePersonKey(prefix, "ejur", i)])}`,
          str(values[lePersonKey(prefix, "desc", i)]),
        ]
      : [
          role,
          str(values[lePersonKey(prefix, "name", i)]),
          str(values[lePersonKey(prefix, "dob", i)]) ? `Born ${str(values[lePersonKey(prefix, "dob", i)])}` : "",
          pctValue && !control ? `${pctValue}% ${str(values[lePersonKey(prefix, "hold", i)])}`.trim() : "",
          str(values[lePersonKey(prefix, "desc", i)]),
          str(values[lePersonKey(prefix, "basis", i)]) ? `Basis: ${str(values[lePersonKey(prefix, "basis", i)])}` : "",
          nats ? `Nationality: ${nats}` : "",
          str(values[lePersonKey(prefix, "res", i)]) ? `Resident in ${str(values[lePersonKey(prefix, "res", i)])}` : "",
        ];
    personRows.push({
      label:
        group === "company"
          ? control
            ? `Person with control ${i + 1}`
            : `Beneficial owner ${i + 1}`
          : group === "partnership"
            ? control
              ? `Person with control ${i + 1}`
              : `Partner ${i + 1}`
            : group === "trust"
              ? `Trust party ${i + 1}`
              : `Role holder ${i + 1}`,
      value: parts.filter(Boolean).join(" · "),
    });
  }

  const corpCount =
    !listed && (group === "company" || group === "partnership") && values.corporate === "Yes" ? rowCount(values, "le-corp-count") : 0;
  const subCount = subsidiaryEntriesApply(values) && values["le-has-subs"] === "Yes" ? rowCount(values, LE_SUB_COUNT) : 0;
  const bankCount = rowCount(values, LE_BANK_REL_COUNT);
  const remote = LE_REMOTE_OPTIONS.find((o) => o.value === str(values[LE_REMOTE_KEY]));
  const lang = str(values["relationship-manager-language"]);

  return (
    <>
      <SummaryCard title={LE_BANK_STEP_LABELS[LE_STEP.QUICK]} step={LE_STEP.QUICK} onEdit={onEdit}>
        <Row label="Industries" value={selectedIndustries(values).join("; ")} />
        <Row
          label="Monthly (EUR equivalent)"
          value={accounts
            .map((a) => {
              const inc = bandLabel(LE_AMOUNT_BANDS, str(values[leQcKey("in", a)]));
              const out = bandLabel(LE_AMOUNT_BANDS, str(values[leQcKey("out", a)]));
              return str(values[leQcKey("in", a)]) || str(values[leQcKey("out", a)])
                ? `${both ? `${accountLabel(a)}: ` : ""}in ${inc || "—"}, out ${out || "—"}`
                : "";
            })
            .filter(Boolean)
            .join("; ")}
        />
        {Array.from({ length: subCount }, (_, i) => (
          <Row
            key={`sub-${i}`}
            label={`Subsidiary ${i + 1}`}
            value={[str(values[leSubKey("name", i)]), str(values[leSubKey("country", i)]), str(values[leSubKey("activity", i)])]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
      </SummaryCard>

      <SummaryCard title={LE_BANK_STEP_LABELS[LE_STEP.AUTHORITY]} step={LE_STEP.AUTHORITY} onEdit={onEdit}>
        <Row label="Main contact" value={str(values["contact-name"])} />
        <Row label="Email" value={str(values["contact-email"])} />
        <Row label="Capacity" value={str(values["representative-role"])} />
        <Row label="Firm" value={str(values["representative-firm"])} />
        <Row
          label="Authority"
          value={
            str(values["le-who"]) === "representative"
              ? str(values["le-authority-status"]) === "accepted"
                ? "Accepted"
                : "Pending"
              : values["representative-authority"] === true
                ? "Confirmed"
                : ""
          }
        />
      </SummaryCard>

      <SummaryCard title={LE_BANK_STEP_LABELS[LE_STEP.ENTITY]} step={LE_STEP.ENTITY} onEdit={onEdit}>
        <Row label="Legal structure" value={str(values["entity-type"]) === "Other" ? `Other: ${str(values["entity-type-other"])}` : str(values["entity-type"])} />
        <Row label={trust ? "Trust name" : "Registered name"} value={str(values["company-name"])} />
        <Row label={trust ? "Established in" : "Incorporated in"} value={str(values.incorporation)} />
        {trust && <Row label="Governing law" value={str(values["trust-governing-law"])} />}
        {trust && <Row label="Administration / trustee jurisdictions" value={(pickers["le-trust-admin"] ?? []).join(", ")} />}
        <Row
          label={trust ? "Trust registration / reference" : "Registration number"}
          value={values["registration-notissued"] === true ? (trust ? "Not applicable" : `Not issued — ${str(values["registration-exception-reason"])}`) : str(values.registration)}
        />
        <Row label={trust ? "Established on" : "Incorporation date"} value={str(values["le-incorporation-date"])} />
      </SummaryCard>

      <SummaryCard title={LE_BANK_STEP_LABELS[2]} step={2} onEdit={onEdit}>
        <Row label="Website" value={websiteStatus?.value === "available" ? str(values.website) : `${websiteStatus?.label ?? ""}${str(values["website-reason"]) ? ` — ${str(values["website-reason"])}` : ""}`} />
        <Row label="Activity" value={str(values.activity)} />
        {licenceActive(values) ? (
          <>
            <Row label="Authorisation status" value={str(values["licence-status"]) || "Authorised"} />
            <Row label="Licence" value={str(values["licence-name"])} />
            <Row label="Licence reference" value={str(values["licence-reference"])} />
            <Row label="Issuing authority" value={str(values["licence-authority"])} />
            <Row label="Licensing jurisdiction" value={str(values["licence-jurisdiction"])} />
            <Row label="Licence holder" value={str(values["licence-holder"])} />
            <Row label="Licensing clarification" value={str(values["licence-clarification"])} />
          </>
        ) : (
          <Row label="Licence required" value={str(values.licence)} />
        )}
        {euAgentApplicable(values) && <Row label="EU payment agent" value={str(values.agent)} />}
        <Row label={trust ? "Administered / operated" : "Physical offices"} value={officeMode ? (trust ? officeMode.trustLabel : officeMode.label) : ""} />
        {str(values.offices) === "other" && <Row label="Office countries" value={(pickers["offices-countries"] ?? []).join(", ")} />}
        <Row label="Employees" value={str(values.employees)} />
      </SummaryCard>

      <SummaryCard title={LE_BANK_STEP_LABELS[3]} step={3} onEdit={onEdit}>
        <Row label="Accounts" value={accounts.map(accountLabel).join("; ")} />
        <Row label="Purposes" value={purposes} />
        <Row label="Additional services" value={services} />
        <Row label="Currencies" value={`${currencyText}${multicurrencyRequested(values) ? " · Multicurrency account" : ""}`} />
        <Row label="Other currencies" value={otherCurrencies(values).join(", ")} />
        <Row
          label={both ? "Payment methods (all requested accounts)" : "Payment methods"}
          value={currencies
            .flatMap((c) => railsForCurrency(c).filter((r) => values[leRailKey(r.id)] === true).map((r) => `${c} ${r.label}`))
            .join("; ")}
        />
        {both && (
          <Row
            label="Client-funds structure preference"
            value={LE_CF_STRUCTURES.filter((s) => values[leCfStructureKey(s.id)] === true).map((s) => s.label).join("; ")}
          />
        )}
        {LE_UNDERLYING_FACILITIES.filter((f) => facilityActive(values, f.key)).map((f) => (
          <Row
            key={f.id}
            label={f.label}
            value={`Yes (${levelLabel(values[`${f.key}-level`])})${str(values[`${f.key}-notes`]) ? ` — ${str(values[`${f.key}-notes`])}` : ""}`}
          />
        ))}
        {accounts.flatMap((account) =>
          currencies.flatMap((code) =>
            (["in", "out"] as const).map((dir) => (
              <Row
                key={`${account}-${code}-${dir}`}
                label={`${accountLabel(account)} — ${code} ${dir === "in" ? "incoming" : "outgoing"}`}
                value={flowText(dir, account, code)}
              />
            ))
          )
        )}
      </SummaryCard>

      <SummaryCard title={LE_BANK_STEP_LABELS[39]} step={39} onEdit={onEdit}>
        {bankCount === 0 && <Row label="Current banking relationships" value="Not provided" />}
        {Array.from({ length: bankCount }, (_, i) => (
          <Row
            key={`bank-${i}`}
            label={`Institution ${i + 1}`}
            value={[str(values[leBankRelKey("name", i)]), str(values[leBankRelKey("country", i)])].filter(Boolean).join(" · ")}
          />
        ))}
      </SummaryCard>

      <SummaryCard title={LE_BANK_STEP_LABELS[4]} step={4} onEdit={onEdit}>
        {listed && (
          <>
            <Row label="Listed on a stock exchange" value="Yes" />
            <Row label="Stock exchange" value={str(values["plc-exchange"])} />
            <Row label="Ticker / listing reference" value={str(values["plc-ticker"])} />
            <Row label="Listing webpage" value={str(values["plc-listing-url"])} />
          </>
        )}
        {group === "company" && !listed && <Row label="Entity shareholders" value={str(values.corporate)} />}
        {Array.from({ length: corpCount }, (_, i) => (
          <Row
            key={`corp-${i}`}
            label={`Entity owner ${i + 1}`}
            value={[str(values[leCorpJurKey(i)]), str(values[leCorpPctKey(i)]) ? `${str(values[leCorpPctKey(i)])}%` : ""].filter(Boolean).join(" · ")}
          />
        ))}
        {group === "partnership" && (
          <Row label="Partner route" value={LE_PARTNER_ROUTES.find((r) => r.value === str(values["le-partner-route"]))?.label ?? ""} />
        )}
        {personRows.map((r) => (
          <Row key={r.label} label={r.label} value={r.value} />
        ))}
        {group === "trust" && <Row label="Protector" value={str(values["le-trust-protector"])} />}
        {group === "nonshare" && <Row label="Control" value={str(values["nonshare-structure"])} />}
        {group === "company" && !listed && <Row label="Clarification" value={str(values["ownership-clarification"])} />}
        <Row label="Group member" value={str(values.group)} />
        {values.group === "Yes" && <Row label="Group name" value={str(values["group-name"])} />}
        {values.group === "Yes" && values["group-same-institution"] === "Yes" && (
          <Row label="Same institution for group companies" value={`Yes (${levelLabel(values["group-same-institution-level"])})`} />
        )}
        {uboPersonalRequestApplies(values) && values["le-ubo-personal"] === "Yes" && (
          <Row label="Owners' personal accounts" value={`Requested (${levelLabel(values["le-ubo-personal-level"])})`} />
        )}
      </SummaryCard>

      <SummaryCard title={LE_BANK_STEP_LABELS[5]} step={5} onEdit={onEdit}>
        <Row label="Remote onboarding" value={remote?.label ?? ""} />
        <Row label="Preferred language" value={lang && lang !== "No preference" ? lang : ""} />
      </SummaryCard>
    </>
  );
}
