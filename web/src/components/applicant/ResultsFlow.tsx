"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ClientJourneySteps } from "@/components/ClientJourneySteps";
import { ResultsNotification } from "@/components/questionnaire/correspondent/ResultsNotification";
import {
  FEE_BANK_MINOR,
  FEE_NON_BANK_MINOR,
  MAX_INTRODUCTION_OPPORTUNITIES,
  formatFeeMinor,
  priceBasket,
  type AllowanceState,
  type InstitutionCommercialClass,
} from "@/lib/commercial/introduction-fees";

type MatchRow = {
  provider: string;
  solutionRef?: string;
  providerCountry?: string;
  institutionType?: string;
  institutionClass?: InstitutionCommercialClass;
  /** CR08.5: result group on the correspondent route. */
  group?: "accounts" | "tools";
  /** CR10: the verified subset of requested tool capabilities this provider covers (never the full account request). */
  toolsCovered?: string[];
  introFeeMinor?: number;
  /** MC12: anonymous acquiring summary from the approved offer revision (merchant route only). */
  acquiring?: { capabilities: string[]; currencies: string[]; settlement: string; commercialTerms: string } | null;
  status: string;
  score: number | null;
  coverage: number;
  essential?: boolean;
  conditional?: boolean;
  reason?: string;
  coverageStatus?: string;
  coverageNote?: string;
};

type IntroRequest = {
  id: string;
  providerId: string;
  status: string;
  paymentStatus: string;
  entitlementType: string;
  createdAt?: string;
  quoteSnapshot?: { amountMinor?: number; commercialClass?: InstitutionCommercialClass } | null;
};

type IntroView = {
  max: number;
  available: number;
  freeNonBankAvailable: boolean;
  renewalDays: number;
  slots: Array<{ id: string; class: string; usedAt: string; renewsAt: string }>;
  nextRenewal: string | null;
  introductions: Array<{
    id: string;
    providerId: string;
    reference: string;
    solutionRef: string;
    institutionClass: InstitutionCommercialClass;
    providerCountry: string;
    feeMinor: number;
    requestedAt: string;
    renewalDate: string | null;
    deliveryLabel: string;
    status: string;
    paymentStatus: string;
  }>;
};

type BasketLine = {
  introductionId: string;
  providerId: string;
  commercialClass: InstitutionCommercialClass;
  amountMinor: number;
  entitlementType: "free" | "paid";
  status: string;
};

type BasketResult = {
  duplicate: boolean;
  lines: BasketLine[];
  selected: number;
  free: number;
  totalMinor: number;
  requiresPayment: boolean;
};

const SORTS = [
  ["match", "Match grade"],
  ["country", "Country"],
  ["type", "Institution type"],
  ["fee", "Introduction fee"],
] as const;

const BASKET_DISCLAIMER =
  "An introduction does not guarantee application acceptance, pre-approval or account opening.";

function scoreLabel(score: number | null): string {
  if (score == null) return "Match score unavailable";
  return `${score}%`;
}

/** Contract coverage labels (M03): Complete potential fit / Partial coverage / Needs clarification. */
function statusHeadline(row: { status: string; coverageStatus?: string }): string {
  const { status, coverageStatus } = row;
  if (coverageStatus === "Partial coverage") return "Partial coverage";
  if (status === "eligible") return "Complete potential fit";
  if (status === "conditional") return coverageStatus || "Needs clarification";
  return coverageStatus || status;
}

function isShownMatch(row: { status: string; coverageStatus?: string }): boolean {
  return row.status === "eligible" || row.status === "conditional" || row.coverageStatus === "Partial coverage";
}

function fmtDate(iso?: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("en-GB") : "—";
}

function introStatusLabel(status: string): string {
  switch (status) {
    case "requested":
      return "Preparing introduction";
    case "awaiting_payment":
      return "Awaiting payment";
    case "released":
    case "sent":
      return "Sent";
    case "delivery_failed":
      return "Sending unsuccessful";
    case "institution_reviewing":
      return "Institution reviewing";
    case "positive_response":
      return "Positive response — onboarding may proceed";
    case "declined":
    case "rejected":
      return "Declined";
    case "cancelled":
      return "Cancelled";
    case "refunded":
      return "Refunded";
    case "replaced":
      return "Replaced";
    default:
      return status;
  }
}

const INACTIVE_STATUSES = ["cancelled", "rejected", "refunded", "replaced"];

export function ResultsFlow() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const view = params.get("view") ?? "results";
  const providerId = params.get("provider");

  const [matches, setMatches] = useState<{
    matches: MatchRow[];
    eligibleCount: number;
    conditionalCount: number;
    partialCount?: number;
    gated?: boolean;
    message?: string;
    reviewState?: string;
    route?: string;
  } | null>(null);
  const [requests, setRequests] = useState<IntroRequest[]>([]);
  const [introView, setIntroView] = useState<IntroView | null>(null);
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("match");
  const [typeFilter, setTypeFilter] = useState("all");
  const [countryFilter, setCountryFilter] = useState("all");
  const [compare, setCompare] = useState<string[]>([]);
  const [basket, setBasket] = useState<string[]>([]);
  const [basketReady, setBasketReady] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState<BasketResult | null>(null);

  const basketKey = id ? `finsyndeo-basket:${id}` : null;

  // Preserve the basket and selections when navigating, sorting or filtering.
  useEffect(() => {
    if (!basketKey) return;
    try {
      const raw = sessionStorage.getItem(basketKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage cannot seed SSR state
      if (raw) setBasket(JSON.parse(raw) as string[]);
    } catch {
      /* ignore */
    }
    setBasketReady(true);
  }, [basketKey]);
  useEffect(() => {
    if (!basketKey || !basketReady) return;
    try {
      sessionStorage.setItem(basketKey, JSON.stringify(basket));
    } catch {
      /* ignore */
    }
  }, [basket, basketKey, basketReady]);

  const loadMatches = useCallback(() => {
    if (!id) return;
    fetch(`/api/applications/${id}/matches`, { method: "POST" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setMatches(d);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  const loadRequests = useCallback(() => {
    if (!id) return;
    fetch(`/api/applications/${id}/introduction-requests`)
      .then(async (r) => {
        const d = await r.json();
        if (r.ok) setRequests(d.requests ?? []);
      })
      .catch(() => {});
  }, [id]);

  const loadIntroView = useCallback(() => {
    if (!id) return;
    fetch(`/api/applicants/introductions?applicationId=${encodeURIComponent(id)}`)
      .then(async (r) => {
        const d = await r.json();
        if (r.ok) setIntroView(d as IntroView);
      })
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    if (["results", "compare", "solution", "basket"].includes(view)) loadMatches();
    loadRequests();
    loadIntroView();
  }, [view, loadMatches, loadRequests, loadIntroView]);

  const activeRequests = useMemo(
    () => requests.filter((r) => !INACTIVE_STATUSES.includes(r.status)),
    [requests]
  );
  const existingForProvider = (pid: string) => activeRequests.find((r) => r.providerId === pid);

  const shownRows = useMemo(() => (matches?.matches ?? []).filter(isShownMatch), [matches]);
  const countries = useMemo(
    () => [...new Set(shownRows.map((r) => r.providerCountry || "").filter(Boolean))].sort(),
    [shownRows]
  );
  const types = useMemo(
    () => [...new Set(shownRows.map((r) => r.institutionType || "").filter(Boolean))].sort(),
    [shownRows]
  );

  const sortedRows = useMemo(() => {
    const rows = shownRows.filter(
      (r) =>
        (typeFilter === "all" || r.institutionType === typeFilter) &&
        (countryFilter === "all" || r.providerCountry === countryFilter)
    );
    if (sort === "match") rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    else if (sort === "country") rows.sort((a, b) => (a.providerCountry ?? "").localeCompare(b.providerCountry ?? ""));
    else if (sort === "type") rows.sort((a, b) => (a.institutionType ?? "").localeCompare(b.institutionType ?? ""));
    else rows.sort((a, b) => (a.introFeeMinor ?? 0) - (b.introFeeMinor ?? 0));
    // CR08.5: correspondent account providers and operational tools providers are separate groups (stable partition).
    if (matches?.route === "institution") rows.sort((a, b) => (a.group === "tools" ? 1 : 0) - (b.group === "tools" ? 1 : 0));
    return rows;
  }, [shownRows, sort, typeFilter, countryFilter, matches?.route]);

  const allowanceForPricing: AllowanceState = {
    slots: [],
    freeNonBankAvailable: introView?.freeNonBankAvailable ?? true,
  };
  const basketRows = basket
    .map((pid) => shownRows.find((r) => r.provider === pid))
    .filter((r): r is MatchRow => Boolean(r));
  const priced = priceBasket(
    basketRows.map((r) => r.institutionClass ?? "non_bank"),
    allowanceForPricing
  );
  const available = introView?.available ?? MAX_INTRODUCTION_OPPORTUNITIES;

  function addToBasket(pid: string) {
    setError("");
    if (basket.includes(pid)) return;
    if (basket.length >= available) {
      setError(
        `You can have at most ${MAX_INTRODUCTION_OPPORTUNITIES} introduction opportunities at a time. ${available} available right now.`
      );
      return;
    }
    setBasket((b) => [...b, pid]);
  }

  async function confirmBasket() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/applications/${id}/basket`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerIds: basket, consent }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not confirm your basket.");
        return;
      }
      const result = data.basket as BasketResult;
      setConfirmed(result);
      loadRequests();
      loadIntroView();
      if (result.requiresPayment) {
        router.push(`/applicant/results?id=${id}&view=checkout`);
      } else {
        setBasket([]);
        router.push(`/applicant/results?id=${id}&view=confirmation`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function testPayment(outcome: "success" | "failed") {
    const pending = requests.filter((r) => r.status === "awaiting_payment");
    setBusy(true);
    setError("");
    try {
      for (const r of pending) {
        const res = await fetch(`/api/introductions/${r.id}/test-payment`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ outcome }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Payment could not be processed.");
          return;
        }
        if (outcome === "failed") {
          setMessage("Payment failed. Your basket is unchanged — nothing was confirmed.");
          loadRequests();
          return;
        }
      }
      setBasket([]);
      loadRequests();
      loadIntroView();
      router.push(`/applicant/results?id=${id}&view=confirmation`);
    } finally {
      setBusy(false);
    }
  }

  const subnav = (
    <div className="flex flex-wrap gap-2 mb-6">
      <Link
        href={id ? `/applicant/results?id=${id}` : "/applicant/results"}
        className={`btn text-sm ${["results", "compare", "solution"].includes(view) ? "btn-primary" : ""}`}
      >
        Your solutions
      </Link>
      <Link
        href={id ? `/applicant/results?id=${id}&view=basket` : "/applicant/results"}
        className={`btn text-sm ${view === "basket" ? "btn-primary" : ""}`}
      >
        Your basket ({basket.length})
      </Link>
      <Link
        href={id ? `/applicant/results?id=${id}&view=introductions` : "/applicant/results?view=introductions"}
        className={`btn text-sm ${view === "introductions" ? "btn-primary" : ""}`}
      >
        My introductions
      </Link>
    </div>
  );

  // ---- My introductions (PB11) ----
  if (view === "introductions") {
    const rows = introView?.introductions ?? [];
    return (
      <>
        <p className="eyebrow">Results & introductions</p>
        {subnav}
        <h1>My introductions</h1>
        <p className="lead">Track your introduction requests and when each opportunity becomes available again.</p>
        <section className="panel">
          <p>
            <strong>
              {introView ? introView.available : "—"} of {MAX_INTRODUCTION_OPPORTUNITIES}
            </strong>{" "}
            introductions available ·{" "}
            {introView?.freeNonBankAvailable ? "Your free non-bank introduction is available" : "Free non-bank introduction used"}
          </p>
          <p className="hint">
            Each introduction becomes available again {introView?.renewalDays ?? 30} days after use.
          </p>
          {introView && introView.slots.length > 0 && (
            <ul className="hint">
              {introView.slots
                .slice()
                .sort((a, b) => a.renewsAt.localeCompare(b.renewsAt))
                .map((s, i) => (
                  <li key={s.id}>
                    Opportunity {i + 1}: used {fmtDate(s.usedAt)} · available again {fmtDate(s.renewsAt)}
                  </li>
                ))}
            </ul>
          )}
        </section>
        {!rows.length ? (
          <section className="panel">
            <p className="empty">No introductions requested yet. Review your potential solutions to get started.</p>
            <Link href={id ? `/applicant/results?id=${id}` : "/applicant/assessments"} className="btn btn-primary mt-3">
              View potential solutions
            </Link>
          </section>
        ) : (
          rows.map((r) => (
            <section key={r.id} className="listitem panel">
              <h3>{r.solutionRef}</h3>
              <dl className="summary">
                <div className="summary-row"><dt>Reference</dt><dd>{r.reference}</dd></div>
                <div className="summary-row"><dt>Institution</dt><dd>{r.institutionClass === "bank" ? "Bank" : "Non-bank institution"} · {r.providerCountry || "—"}</dd></div>
                <div className="summary-row"><dt>Fee</dt><dd>{formatFeeMinor(r.feeMinor)}</dd></div>
                <div className="summary-row"><dt>Requested</dt><dd>{fmtDate(r.requestedAt)}</dd></div>
                <div className="summary-row"><dt>Available again</dt><dd>{fmtDate(r.renewalDate)}</dd></div>
                <div className="summary-row"><dt>Delivery</dt><dd>{r.status === "awaiting_payment" ? "Awaiting payment" : r.deliveryLabel}</dd></div>
              </dl>
              {r.status === "delivery_failed" && (
                <p className="hint">
                  Sending was unsuccessful. SOPHIMA will offer an equivalent-value replacement or an eligible refund,
                  and your allowance is protected.
                </p>
              )}
              {r.status === "awaiting_payment" && (
                <Link href={`/applicant/results?id=${id}&view=checkout`} className="btn btn-primary mt-2">
                  Continue to payment
                </Link>
              )}
            </section>
          ))
        )}
      </>
    );
  }

  // ---- Basket (PB10) ----
  if (view === "basket") {
    const total = priced.totalMinor;
    const freeCount = priced.lines.filter((l) => l.amountMinor === 0).length;
    return (
      <>
        <p className="eyebrow">Results & introductions</p>
        {subnav}
        <h1>Your basket</h1>
        <ClientJourneySteps current={2} />
        {error && <div className="notice notice-error">{error}</div>}
        {!basketRows.length ? (
          <section className="panel">
            <p className="empty">Your basket is empty.</p>
            <Link href={`/applicant/results?id=${id}`} className="btn btn-primary mt-3">
              Back to solutions
            </Link>
          </section>
        ) : (
          <>
            <section className="panel">
              {basketRows.map((r, i) => (
                <div key={r.provider} className="summaryline flex justify-between items-center gap-3 mb-3">
                  <div>
                    <strong>{r.solutionRef}</strong>
                    <div className="hint">
                      {r.institutionType} · {r.providerCountry || "—"} · Introduction
                    </div>
                  </div>
                  <div className="text-right">
                    <strong>{formatFeeMinor(priced.lines[i]?.amountMinor ?? 0)}</strong>
                    <div>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setBasket((b) => b.filter((x) => x !== r.provider))}
                      >
                        Remove introduction
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              <hr />
              <div className="summaryline flex justify-between"><span>Introductions selected</span><strong>{basketRows.length}</strong></div>
              <div className="summaryline flex justify-between"><span>Free introductions</span><strong>{freeCount}</strong></div>
              <div className="summaryline flex justify-between"><span>Total due</span><strong>{formatFeeMinor(total)}</strong></div>
              <p className="hint mt-2">
                First available non-bank introduction free; further non-bank introductions {formatFeeMinor(FEE_NON_BANK_MINOR)} each; every bank
                introduction {formatFeeMinor(FEE_BANK_MINOR)}. Adding to the basket uses none of your allowance.
              </p>
            </section>
            <section className="panel">
              <h2>Sharing approval</h2>
              <label className="checkline">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>
                  I authorise SOPHIMA to share my assessment profile with each selected institution for this
                  introduction only.
                </span>
              </label>
              <p className="hint mt-2">{BASKET_DISCLAIMER}</p>
              <div className="form-actions flex flex-wrap gap-3 mt-4">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !consent}
                  onClick={() => void confirmBasket()}
                >
                  {total === 0 ? "Confirm free introduction" : "Continue to payment"}
                </button>
                {total === 0 && <span className="hint self-center">No payment required</span>}
                <Link href={`/applicant/results?id=${id}`} className="btn">
                  Back to solutions
                </Link>
              </div>
            </section>
          </>
        )}
      </>
    );
  }

  // ---- Checkout (PB10) ----
  if (view === "checkout") {
    const pending = requests.filter((r) => r.status === "awaiting_payment");
    const totalMinor = pending.reduce((s, r) => s + (r.quoteSnapshot?.amountMinor ?? 0), 0);
    return (
      <>
        <p className="eyebrow">Results & introductions</p>
        {subnav}
        <h1>Review your introduction payment</h1>
        <p className="lead">
          No live payment gateway is connected. Use the test controls below; paid requests are only confirmed after a
          verified payment.
        </p>
        <ClientJourneySteps current={3} />
        {error && <div className="notice notice-error">{error}</div>}
        {message && <div className="notice">{message}</div>}
        <section className="panel">
          {pending.length === 0 ? (
            <p className="empty">No payment is pending.</p>
          ) : (
            <>
              {pending.map((r) => (
                <div key={r.id} className="summaryline flex justify-between">
                  <span>INT-{r.id.slice(0, 8).toUpperCase()}</span>
                  <strong>{formatFeeMinor(r.quoteSnapshot?.amountMinor ?? 0)}</strong>
                </div>
              ))}
              <div className="summaryline flex justify-between mt-2">
                <span>Total payable</span>
                <strong>{formatFeeMinor(totalMinor)}</strong>
              </div>
              <p className="hint mt-2">{BASKET_DISCLAIMER} A pending or failed payment keeps your basket.</p>
              <div className="form-actions flex flex-wrap gap-3 mt-4">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void testPayment("success")}>
                  Test payment — {formatFeeMinor(totalMinor)}
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => void testPayment("failed")}>
                  Test failed payment
                </button>
              </div>
            </>
          )}
          <div className="form-actions mt-4">
            <Link href={`/applicant/results?id=${id}&view=basket`} className="btn">
              Back to basket
            </Link>
          </div>
        </section>
      </>
    );
  }

  // ---- Confirmation (PB10) ----
  if (view === "confirmation") {
    const recent = (introView?.introductions ?? [])
      .filter((r) => !INACTIVE_STATUSES.includes(r.status))
      .slice(0, Math.max(confirmed?.selected ?? 1, 1));
    return (
      <>
        <p className="eyebrow">Results & introductions</p>
        {subnav}
        <h1>Introduction requested</h1>
        <ClientJourneySteps current={3} />
        <section className="panel">
          {recent.map((r) => (
            <dl key={r.id} className="summary mb-3">
              <div className="summary-row"><dt>Solution reference</dt><dd>{r.solutionRef}</dd></div>
              <div className="summary-row"><dt>Fee</dt><dd>{formatFeeMinor(r.feeMinor)}</dd></div>
              <div className="summary-row"><dt>Request status</dt><dd>{r.status === "awaiting_payment" ? "Awaiting payment" : r.deliveryLabel}</dd></div>
              <div className="summary-row"><dt>Date</dt><dd>{fmtDate(r.requestedAt)}</dd></div>
              <div className="summary-row"><dt>Available again</dt><dd>{fmtDate(r.renewalDate)}</dd></div>
            </dl>
          ))}
          <p className="hint">{BASKET_DISCLAIMER}</p>
          <div className="form-actions flex gap-3 mt-4">
            <Link href={`/applicant/results?id=${id}`} className="btn">
              Back to solutions
            </Link>
            <Link href={`/applicant/results?id=${id}&view=introductions`} className="btn btn-primary">
              Track my introductions
            </Link>
          </div>
        </section>
      </>
    );
  }

  // ---- Compare ----
  if (view === "compare") {
    const rows = sortedRows.filter((m) => compare.includes(m.provider));
    return (
      <>
        <p className="eyebrow">Results & introductions</p>
        {subnav}
        <h1>Compare your selected solutions</h1>
        <p className="lead">Compare services, requirements and conditions before choosing.</p>
        {rows.length < 2 ? (
          <section className="panel">
            <p>Select at least two solutions to compare.</p>
            <Link href={`/applicant/results?id=${id}`} className="btn btn-primary mt-3">
              Back to all results
            </Link>
          </section>
        ) : (
          <div className="cards compare-cards">
            {rows.map((r) => (
              <section key={r.provider} className="card panel">
                <h2>{r.solutionRef ?? "Solution"}</h2>
                <dl>
                  <dt>Institution</dt>
                  <dd>{r.institutionType} · {r.providerCountry || "—"}</dd>
                  <dt>Match grade</dt>
                  <dd>{statusHeadline(r)}</dd>
                  <dt>SOPHIMA AI match</dt>
                  <dd>{scoreLabel(r.score)}</dd>
                  <dt>Introduction fee</dt>
                  <dd>{existingForProvider(r.provider) ? "Already requested" : formatFeeMinor(r.introFeeMinor ?? 0)}</dd>
                  {r.reason && (
                    <>
                      <dt>Conditions</dt>
                      <dd>{r.reason}</dd>
                    </>
                  )}
                </dl>
                {!existingForProvider(r.provider) && (
                  <button type="button" className="btn btn-primary" onClick={() => addToBasket(r.provider)}>
                    {basket.includes(r.provider) ? "In basket" : "Add to basket"}
                  </button>
                )}
              </section>
            ))}
          </div>
        )}
        <div className="form-actions mt-4">
          <Link href={`/applicant/results?id=${id}`} className="btn">
            Back to all results
          </Link>
        </div>
      </>
    );
  }

  // ---- Solution detail ----
  const selectedMatch = shownRows.find((m) => m.provider === providerId);
  if (view === "solution" && providerId && selectedMatch) {
    const existing = existingForProvider(providerId);
    return (
      <>
        <p className="eyebrow">Results & introductions</p>
        {subnav}
        <h1>{selectedMatch.solutionRef ?? "Solution"}</h1>
        <p className="lead">Review eligibility and fee before adding this solution to your basket.</p>
        {error && <div className="notice notice-error">{error}</div>}
        <section className="panel">
          <div className="grid">
            <div>
              <h2>{statusHeadline(selectedMatch)}</h2>
              <p>
                {selectedMatch.institutionType} · {selectedMatch.providerCountry} · Match: {scoreLabel(selectedMatch.score)}
              </p>
              {selectedMatch.reason && <p className="hint">{selectedMatch.reason}</p>}
            </div>
            <div>
              <h2>Introduction fee</h2>
              <strong>{existing ? "Already requested" : formatFeeMinor(selectedMatch.introFeeMinor ?? 0)}</strong>
            </div>
          </div>
          <p className="hint">{BASKET_DISCLAIMER}</p>
          <div className="form-actions flex gap-3 mt-3">
            {existing ? (
              <Link href={`/applicant/results?id=${id}&view=introductions`} className="btn btn-primary">
                View introduction
              </Link>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => addToBasket(providerId)}>
                {basket.includes(providerId) ? "In basket" : "Add to basket"}
              </button>
            )}
            <Link href={`/applicant/results?id=${id}`} className="btn">
              Back to solutions
            </Link>
          </div>
        </section>
      </>
    );
  }

  // ---- Results (PB09) ----
  const gated = Boolean(matches?.gated);
  return (
    <>
      <p className="eyebrow">Results & introductions</p>
      {subnav}
      <h1>Your potential solutions</h1>
      <p className="lead">
        Compare qualifying options, then add the ones you want to your basket. Matching does not guarantee account
        approval.
      </p>
      {error && <div className="notice notice-error">{error}</div>}
      {!id && <div className="notice">Select an assessment from My assessments to view matches.</div>}
      {gated && (
        <div className="notice" role="status">
          <p>{matches?.message}</p>
          {matches?.reviewState === "more_info" && (
            <Link
              href={id ? `/applicant/questionnaire?applicationId=${id}` : "/applicant/questionnaire"}
              className="btn btn-primary mt-2"
            >
              Review my answers
            </Link>
          )}
        </div>
      )}
      {matches && !gated && shownRows.length === 0 && (
        <section className="panel">
          <p>
            {matches.route === "merchant" || matches.route === "both" || matches.route === "institution"
              ? "We currently have no provider able to meet these requirements."
              : "Currently, we do not have a provider that meets your requirements."}
          </p>
          <p className="hint">
            You can ask us to email you if a suitable provider is added, and turn alerts off at any time. Operational
            notifications are separate.
          </p>
          <div className="flex flex-wrap gap-3 mt-3">
            <Link
              href={id ? `/applicant/alerts?applicationId=${encodeURIComponent(id)}` : "/applicant/alerts"}
              className="btn btn-primary"
            >
              Email me when a provider is added
            </Link>
            <Link
              href={id ? `/applicant/questionnaire?applicationId=${id}` : "/applicant/questionnaire"}
              className="btn"
            >
              Review my requirements
            </Link>
          </div>
        </section>
      )}
      {matches && !gated && shownRows.length > 0 && (
        <>
          <div className="toolbar flex flex-wrap gap-4 items-center mb-4">
            <span>{sortedRows.length} qualifying solutions</span>
            <label className="field mb-0">
              <span className="sr-only">Sort by</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                {SORTS.map(([v, l]) => (
                  <option key={v} value={v}>
                    Sort: {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="field mb-0">
              <span className="sr-only">Institution type</span>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="all">All institution types</option>
                {types.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="field mb-0">
              <span className="sr-only">Country</span>
              <select value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)}>
                <option value="all">All countries</option>
                {countries.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="notice">
            {matches.eligibleCount} complete potential fit · {matches.conditionalCount} needs clarification
            {matches.partialCount ? ` · ${matches.partialCount} partial coverage` : ""}
          </div>
          <div className="cards">
            {sortedRows.map((m) => {
              const existing = existingForProvider(m.provider);
              const inBasket = basket.includes(m.provider);
              // CR08.5-6: group headings; each group renders independently (tools-only results are valid).
              const isInstitution = matches?.route === "institution";
              const idx = sortedRows.indexOf(m);
              const firstOfGroup = isInstitution && (idx === 0 || (sortedRows[idx - 1]?.group ?? "accounts") !== (m.group ?? "accounts"));
              const hasAccounts = sortedRows.some((r) => (r.group ?? "accounts") === "accounts");
              return (
                <Fragment key={m.provider}>
                {firstOfGroup && (
                  <div style={{ gridColumn: "1 / -1" }}>
                    {m.group === "tools" && !hasAccounts && (
                      <div className="notice" role="status">
                        No suitable correspondent account providers at the moment.
                      </div>
                    )}
                    <h2>{m.group === "tools" ? "Operational tools and infrastructure providers" : "Correspondent account providers"}</h2>
                    {m.group === "tools" && (
                      <p className="hint">Tools introductions are free and do not use your free non-bank account introduction. They count toward the same three introduction opportunities.</p>
                    )}
                  </div>
                )}
                <article className="card panel">
                  <div className="card-head flex justify-between">
                    <div>
                      <h2>{m.institutionType ?? "Institution"} · {m.providerCountry || "—"}</h2>
                      <p className="hint">{m.solutionRef}</p>
                      <span className="pill">{statusHeadline(m)}</span>
                    </div>
                    <div className="fit text-right">
                      {scoreLabel(m.score)}
                      <div style={{ fontSize: 11, fontWeight: 400 }}>SOPHIMA AI match</div>
                    </div>
                  </div>
                  <dl>
                    {m.acquiring?.capabilities?.length ? (
                      <>
                        <dt>Acquiring capabilities</dt>
                        <dd>{m.acquiring.capabilities.join(" · ")}</dd>
                      </>
                    ) : null}
                    {m.acquiring?.currencies?.length ? (
                      <>
                        <dt>Currencies</dt>
                        <dd>{m.acquiring.currencies.join(", ")}</dd>
                      </>
                    ) : null}
                    {m.acquiring?.settlement ? (
                      <>
                        <dt>Settlement</dt>
                        <dd>{m.acquiring.settlement}</dd>
                      </>
                    ) : null}
                    {m.acquiring?.commercialTerms ? (
                      <>
                        <dt>Commercial terms</dt>
                        <dd>{m.acquiring.commercialTerms}</dd>
                      </>
                    ) : null}
                    {m.group === "tools" && m.toolsCovered?.length ? (
                      <>
                        <dt>Covers these requested tools</dt>
                        <dd>{m.toolsCovered.join(" · ")} (not the full account request)</dd>
                      </>
                    ) : null}
                    <dt>Introduction fee</dt>
                    <dd>
                      {existing ? "Already requested" : m.group === "tools" ? "Free" : formatFeeMinor(m.introFeeMinor ?? 0)}
                    </dd>
                    {existing && (
                      <>
                        <dt>Status</dt>
                        <dd>
                          Introduction requested on {fmtDate(existing.createdAt)} · {introStatusLabel(existing.status)}
                        </dd>
                      </>
                    )}
                  </dl>
                  {existing ? (
                    <Link href={`/applicant/results?id=${id}&view=introductions`} className="btn btn-primary">
                      View introduction
                    </Link>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          inBasket ? setBasket((b) => b.filter((x) => x !== m.provider)) : addToBasket(m.provider)
                        }
                      >
                        {inBasket ? "Remove from basket" : "Add to basket"}
                      </button>
                      <Link
                        href={`/applicant/results?id=${id}&view=solution&provider=${encodeURIComponent(m.provider)}`}
                        className="btn"
                      >
                        Details
                      </Link>
                    </div>
                  )}
                  <label className="checkline compare-choice mt-2">
                    <input
                      type="checkbox"
                      checked={compare.includes(m.provider)}
                      onChange={(e) =>
                        setCompare((prev) => {
                          if (!e.target.checked) return prev.filter((x) => x !== m.provider);
                          return prev.length >= 3 ? prev : [...prev, m.provider];
                        })
                      }
                    />
                    Compare this solution
                  </label>
                </article>
                </Fragment>
              );
            })}
          </div>
          <div className="form-actions flex flex-wrap gap-3 items-center mt-4">
            <Link
              href={`/applicant/results?id=${id}&view=compare`}
              className={`btn ${compare.length < 2 ? "opacity-50 pointer-events-none" : "btn-primary"}`}
            >
              Compare selected ({compare.length})
            </Link>
            <Link
              href={`/applicant/results?id=${id}&view=basket`}
              className={`btn ${basket.length === 0 ? "opacity-50 pointer-events-none" : "btn-primary"}`}
            >
              Go to basket ({basket.length})
            </Link>
            <span className="hint">Compare two or three solutions. Selections stay when you sort or filter.</span>
          </div>
          <p className="disclaimer text-sm text-[var(--muted)] mt-4">
            Potential fit is not account approval. Institution names remain confidential until sharing is approved.
          </p>
        </>
      )}
      {/* CR09.1: new-provider notifications, also in the no-suitable-solutions state. */}
      {matches && !gated && matches.route === "institution" && <ResultsNotification applicationId={id} />}
    </>
  );
}
