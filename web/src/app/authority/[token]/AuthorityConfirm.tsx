"use client";

import { use, useEffect, useState } from "react";

type View = {
  status: "pending" | "accepted" | "declined" | "expired";
  route?: string;
  clientName: string;
  representativeName: string;
  capacity: string;
  applicantName?: string | null;
  serviceLabel?: string;
  reference: string;
  wording: string;
  wordingVersion: string;
  signed?: boolean;
  signedAt?: string | null;
};

/**
 * PB02 / CB07A - secure page: the client (or corporate authorised signatory) electronically confirms SOPHIMA's
 * limited authorisation. Corporate signatories also give their capacity; the date is recorded when they sign.
 */
export function AuthorityConfirm({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [signCapacity, setSignCapacity] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch(`/api/public/authority/${token}`);
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "This link is not valid.");
      else setView(data.authority as View);
    })();
  }, [token]);

  const corporate = view?.route === "corporate";

  async function decide(decision: "accepted" | "declined") {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/public/authority/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, confirmName: name, capacity: signCapacity }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Could not record your decision.");
      else setView(data.authority as View);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ maxWidth: 680, margin: "40px auto", padding: "0 20px" }}>
      <p className="eyebrow">SOPHIMA AI</p>
      <h1>{corporate ? "Sign limited authorisation" : "Confirm written authority"}</h1>
      {error && <div className="notice notice-error">{error}</div>}
      {view && (
        <section className="panel">
          <p>
            {view.representativeName} ({view.capacity}) has asked to complete a{" "}
            {corporate
              ? `${view.serviceLabel ?? "Business Bank Account"} assessment for ${view.applicantName ?? "the applicant"}`
              : "Private Banking assessment"}{" "}
            (ref {view.reference}) {corporate ? "through SOPHIMA AI." : "on your behalf."}
          </p>
          <blockquote className="hint">{view.wording}</blockquote>
          {view.status === "pending" && !view.signed && (
            <>
              <label className="field">
                <span>
                  {corporate ? "Signature — type your full name" : "Type your full name"} ({view.clientName}) to confirm
                </span>
                <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              {corporate && (
                <label className="field">
                  <span>Capacity in which you sign</span>
                  <input value={signCapacity} onChange={(e) => setSignCapacity(e.target.value)} placeholder="e.g. Director" />
                </label>
              )}
              {corporate && <p className="hint">The date of signature is recorded automatically.</p>}
              <div className="flex gap-3 mt-3">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void decide("accepted")}>
                  {corporate ? "Sign this authorisation" : "I confirm this authorisation"}
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => void decide("declined")}>
                  Decline
                </button>
              </div>
            </>
          )}
          {view.status === "pending" && view.signed && (
            <div className="notice">Thank you. Your signature is recorded and awaits SOPHIMA acceptance.</div>
          )}
          {view.status === "accepted" && <div className="notice">Thank you. Your authorisation is recorded.</div>}
          {view.status === "declined" && <div className="notice">You declined this authorisation. Nothing was shared.</div>}
          {view.status === "expired" && (
            <div className="notice notice-error">This link has expired. Ask the representative to send a new request.</div>
          )}
          <p className="hint mt-3">
            Wording version {view.wordingVersion}. This authority is limited to this assessment and its related
            introductions.
          </p>
        </section>
      )}
    </main>
  );
}
