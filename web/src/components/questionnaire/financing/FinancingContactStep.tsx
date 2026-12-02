"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { FieldError, type FieldProps } from "@/components/questionnaire/financing/fields";
import {
  corporateAuthorityEmail,
  corporateAuthorityWording,
  FINANCING_AUTHORITY_WORDING_VERSION,
} from "@/lib/authority/wording";
import { FINANCE_CAPACITIES, FINANCE_CONTACT_KEYS as K, FINANCE_PARTNER_CAPACITY } from "@/lib/questionnaire/financing-config";
import {
  bool,
  financeAuthorityMatches,
  financeCapacityLabel,
  financeNeedsAuthorityRoute,
  normaliseFinanceCapacity,
  officerDeclarationLabel,
  str,
  type FinanceAuthorityView,
} from "@/lib/questionnaire/financing-helpers";

type Props = FieldProps & { applicationId: string | null };

type AuthorityView =
  | (NonNullable<FinanceAuthorityView> & {
      id: string;
      status: "pending" | "accepted" | "declined" | "expired";
      method: "upload" | "link";
      decidedAt: string | null;
      evidenceFileName: string | null;
      signedAwaitingAcceptance?: boolean;
    })
  | null;

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function toBase64(buf: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * FN00A: applicant identity, main contact, capacity and the Privacy Notice acknowledgement come first, before any
 * detailed intake. An authorised director (private company) or partner/member (partnership/LLP) confirms authority on
 * their own declaration; every other representative needs accepted authority: an existing power of attorney that SOPHIMA
 * reviews, or SOPHIMA's limited authorisation signed through a secure link. The accepted state is read from the server,
 * so Back and reload cannot bypass it, and it stops covering the case when the entity, representative, capacity or
 * signatory changes.
 */
export function FinancingContactStep({ applicationId, values, onChange, fieldErrors }: Props) {
  const [authority, setAuthority] = useState<AuthorityView>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const lastStatus = useRef<string | null>(null);

  const cap = normaliseFinanceCapacity(values[K.capacity], values[K.capacityOther]);
  const officer = Boolean(cap.capacity) && !financeNeedsAuthorityRoute(values);
  const needsAuthority = financeNeedsAuthorityRoute(values);
  const applicantName = str(values["company-name"]);
  const identifier = bool(values["registration-notissued"]) ? "not issued" : str(values.registration);
  const jurisdiction = str(values.incorporation);
  const repName = str(values[K.name]);
  const capacityText = financeCapacityLabel(values);
  const signatoryName = str(values[K.signatoryName]);
  const signatoryEmail = str(values[K.signatoryEmail]);
  const reference = applicationId ? applicationId.slice(0, 8).toUpperCase() : "[Reference]";

  // Normalise a legacy saved capacity so the visible choice and the validated value agree.
  useEffect(() => {
    const raw = str(values[K.capacity]);
    if (raw && raw !== cap.capacity) {
      onChange(K.capacity, cap.capacity);
      if (cap.capacity === "Other" && cap.other && !str(values[K.capacityOther])) onChange(K.capacityOther, cap.other);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The Start page consent is the Privacy Notice acknowledgement; keep it visible and explicit.
  useEffect(() => {
    if (values[K.privacyAck] === undefined && values.consent === true) onChange(K.privacyAck, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The signed-in user is the main contact by default (collected once).
  useEffect(() => {
    if (str(values[K.email])) return;
    void (async () => {
      try {
        const res = await fetch("/api/auth/session");
        if (!res.ok) return;
        const session = await res.json();
        if (session?.user?.email) onChange(K.email, session.user.email);
      } catch {
        /* optional */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    if (!applicationId) return;
    try {
      const res = await fetch(`/api/applications/${applicationId}/authority`);
      const data = await res.json();
      if (!res.ok) return;
      setAuthority((data.authority ?? null) as AuthorityView);
    } catch {
      /* keep prior state */
    }
  }, [applicationId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch of the authority state
    void load();
  }, [load]);

  useEffect(() => {
    if (authority?.status !== "pending") return;
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [authority?.status, load]);

  // Only an accepted authority that still covers the CURRENT entity, representative, capacity and signatory unlocks intake.
  const acceptedAndCurrent = authority?.status === "accepted" && financeAuthorityMatches(authority, values);
  const staleAccepted = authority?.status === "accepted" && !acceptedAndCurrent;
  useEffect(() => {
    const status = acceptedAndCurrent ? "accepted" : authority?.status === "accepted" ? "stale" : (authority?.status ?? "");
    if (lastStatus.current !== status) {
      lastStatus.current = status;
      onChange(K.authorityStatus, status);
    }
  }, [acceptedAndCurrent, authority?.status, onChange]);

  const detailsReady = Boolean(repName && str(values[K.email]) && cap.capacity && applicantName);
  const signatoryReady = Boolean(signatoryName && /^\S+@\S+\.\S+$/.test(signatoryEmail));
  const common = {
    route: "corporate",
    service: "financing",
    representativeName: repName,
    representativeEmail: str(values[K.email]),
    capacity: capacityText,
    subject: { name: applicantName, identifier, jurisdiction, structure: "entity" },
  };

  async function submit(payload: Record<string, unknown>) {
    if (!applicationId) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/applications/${applicationId}/authority`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...common, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not record the authority request.");
        return;
      }
      setMessage(String(data.message ?? "Request recorded."));
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setError("Please upload a file smaller than 4 MB.");
      return;
    }
    await submit({
      method: "upload",
      signatoryName: signatoryName || repName,
      signatoryEmail: signatoryEmail || str(values[K.email]),
      fileName: file.name,
      mimeType: file.type,
      base64: toBase64(await file.arrayBuffer()),
    });
  }

  const wording = corporateAuthorityWording({
    service: "financing",
    applicantName: applicantName || "[Applicant legal name]",
    identifier: identifier || "[Identifier]",
    jurisdiction: jurisdiction || "[Jurisdiction]",
    representativeName: repName || "[Representative name]",
    capacity: capacityText || "[Capacity]",
    reference,
  });
  const mail = corporateAuthorityEmail({
    service: "financing",
    signatoryName: signatoryName || "[Signatory name]",
    representativeName: repName || "[Representative name]",
    capacity: capacityText || "[Capacity]",
    applicantName: applicantName || "[Applicant legal name]",
    link: "[Link]",
  });
  const status = authority?.status;

  return (
    <>
      <p className="lead">
        Tell us who is completing this assessment. Contact details are collected once and used for the whole case; the
        authorised representative is the main contact. Entering contact details does not authorise disclosure or an
        introduction.
      </p>

      <section className="panel">
        <h2 className="mt-0">The applicant</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="field" data-field="company-name">
            <span>Applicant legal name</span>
            <input value={applicantName} onChange={(e) => onChange("company-name", e.target.value)} />
            <FieldError id="company-name" errors={fieldErrors} />
          </label>
          <div data-field="incorporation">
            <CountrySearchSelect
              id="finance-contact-incorporation"
              label="Incorporation country"
              required
              value={jurisdiction}
              onChange={(v) => onChange("incorporation", v)}
            />
            <FieldError id="incorporation" errors={fieldErrors} />
          </div>
        </div>
        {bool(values["registration-notissued"]) ? (
          <p className="hint">No registration or reference number is issued for this entity.</p>
        ) : (
          <label className="field" data-field="registration">
            <span>Registration number or official identifier</span>
            <input value={str(values.registration)} onChange={(e) => onChange("registration", e.target.value)} />
            <FieldError id="registration" errors={fieldErrors} />
          </label>
        )}
        <label className="checkline">
          <input
            type="checkbox"
            checked={bool(values["registration-notissued"])}
            onChange={(e) => {
              onChange("registration-notissued", e.target.checked);
              if (e.target.checked) onChange("registration", "");
            }}
          />
          <span>No official identifier is issued for this entity</span>
        </label>
      </section>

      <section className="panel">
        <h2 className="mt-0">Main contact</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="field" data-field={K.name}>
            <span>Representative name</span>
            <input value={repName} onChange={(e) => onChange(K.name, e.target.value)} />
            <FieldError id={K.name} errors={fieldErrors} />
          </label>
          <label className="field" data-field={K.email}>
            <span>Email (main contact)</span>
            <input type="email" value={str(values[K.email])} onChange={(e) => onChange(K.email, e.target.value)} />
            <FieldError id={K.email} errors={fieldErrors} />
          </label>
        </div>
        <label className="field" data-field={K.capacity}>
          <span>Capacity in which you are applying</span>
          <select
            value={cap.capacity}
            onChange={(e) => {
              onChange(K.capacity, e.target.value);
              onChange(K.declaration, false);
              if (e.target.value !== "Other") onChange(K.capacityOther, "");
            }}
          >
            <option value="">Select…</option>
            {FINANCE_CAPACITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <FieldError id={K.capacity} errors={fieldErrors} />
        </label>
        {cap.capacity === "Other" && (
          <label className="field" data-field={K.capacityOther}>
            <span>Please describe your capacity</span>
            <input value={cap.other} onChange={(e) => onChange(K.capacityOther, e.target.value)} />
            <FieldError id={K.capacityOther} errors={fieldErrors} />
          </label>
        )}
        <label className="checkline" data-field={K.privacyAck}>
          <input
            type="checkbox"
            checked={values[K.privacyAck] === true}
            onChange={(e) => onChange(K.privacyAck, e.target.checked)}
          />
          <span>I acknowledge the Privacy Notice.</span>
        </label>
        <FieldError id={K.privacyAck} errors={fieldErrors} />
      </section>

      {officer && (
        <section className="panel" data-field={K.declaration}>
          <h2 className="mt-0">Authority to act</h2>
          <label className="checkline">
            <input
              type="checkbox"
              checked={values[K.declaration] === true}
              onChange={(e) => onChange(K.declaration, e.target.checked)}
            />
            <span>{officerDeclarationLabel(values)}</span>
          </label>
          <FieldError id={K.declaration} errors={fieldErrors} />
        </section>
      )}

      {cap.capacity === FINANCE_PARTNER_CAPACITY && needsAuthority && (
        <p className="hint">
          Partner / member authority applies to partnerships and LLPs. For a private limited company, choose Director or
          use limited authorisation below.
        </p>
      )}

      {needsAuthority && (
        <section className="panel" data-field="finance-authority">
          <h2 className="mt-0">Limited authorisation</h2>
          <p className="text-sm text-[var(--muted)]">
            As {capacityText.toLowerCase() || "your capacity"} you need accepted authority before the questionnaire is
            unlocked. Provide an existing power of attorney for review (accepted after review, no further signature), or
            ask the authorised signatory to sign SOPHIMA&apos;s limited authorisation.
          </p>

          {acceptedAndCurrent && (
            <div className="notice" role="status">
              Authority accepted
              {authority?.decidedAt ? ` on ${new Date(authority.decidedAt).toLocaleDateString("en-GB")}` : ""}. The
              questionnaire is unlocked and the same saved assessment continues.
            </div>
          )}
          {staleAccepted && (
            <div className="notice notice-error" role="alert">
              The entity, representative, capacity or signatory changed after authority was accepted. New authority must
              be accepted before you continue.
            </div>
          )}
          {status === "pending" && (
            <div className="notice" role="status">
              Pending.{" "}
              {authority?.method === "upload"
                ? "Your power of attorney is awaiting SOPHIMA review."
                : authority?.signedAwaitingAcceptance
                  ? "The signatory has signed. SOPHIMA is reviewing the signature (a signed event does not bypass verification)."
                  : `Signing link sent to ${authority?.signatoryEmail ?? "the signatory"}. Awaiting signature.`}{" "}
              Progress is saved: you can leave and return. This page updates automatically.
            </div>
          )}
          {status === "declined" && (
            <div className="notice notice-error" role="alert">
              Declined. You can start a new request below.
            </div>
          )}
          {status === "expired" && (
            <div className="notice notice-error" role="alert">
              Expired. The signing link is no longer valid. You can resend it or start a new request below.
            </div>
          )}

          {!acceptedAndCurrent && (
            <div className="flex flex-col gap-4 mt-3">
              {!detailsReady && <p className="hint">Complete the applicant name, your name, email and capacity above first.</p>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="field" data-field={K.signatoryName}>
                  <span>Authorised signatory name</span>
                  <input value={signatoryName} onChange={(e) => onChange(K.signatoryName, e.target.value)} />
                  <FieldError id={K.signatoryName} errors={fieldErrors} />
                </label>
                <label className="field" data-field={K.signatoryEmail}>
                  <span>Authorised signatory email</span>
                  <input type="email" value={signatoryEmail} onChange={(e) => onChange(K.signatoryEmail, e.target.value)} />
                  <FieldError id={K.signatoryEmail} errors={fieldErrors} />
                </label>
              </div>

              {!(status === "pending" && authority?.method === "upload") && (
                <>
                  <label className="field">
                    <span>Upload an existing power of attorney (PDF, JPG or PNG) for SOPHIMA review</span>
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      disabled={busy || !detailsReady || !applicationId || status === "pending"}
                      onChange={(e) => void onFile(e.target.files?.[0])}
                    />
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" className="btn" disabled={!detailsReady} onClick={() => setPreview((p) => !p)}>
                      {preview ? "Hide preview" : "Preview authorisation and email"}
                    </button>
                    {status === "pending" && authority?.method === "link" && !authority.signedAwaitingAcceptance ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy || !signatoryReady}
                        onClick={() => void submit({ method: "link", signatoryName, signatoryEmail, resend: true })}
                      >
                        Resend signing link
                      </button>
                    ) : (
                      status !== "pending" && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busy || !detailsReady || !signatoryReady || !applicationId}
                          onClick={() => void submit({ method: "link", signatoryName, signatoryEmail })}
                        >
                          Send for electronic signing
                        </button>
                      )
                    )}
                  </div>
                  {preview && (
                    <>
                      <p className="field-label mt-3">Limited authorisation</p>
                      <blockquote className="hint" style={{ borderLeft: "3px solid var(--brand)", paddingLeft: 12 }}>
                        {wording}
                      </blockquote>
                      <p className="field-label mt-3">Email: {mail.subject}</p>
                      <blockquote className="hint" style={{ borderLeft: "3px solid var(--brand)", paddingLeft: 12 }}>
                        {mail.text}
                      </blockquote>
                      <p className="hint">
                        Draft wording ({FINANCING_AUTHORITY_WORDING_VERSION}). SOPHIMA approves the text and signatory
                        formalities before launch. The signatory name, capacity, signature, date and template version are
                        recorded.
                      </p>
                    </>
                  )}
                </>
              )}
              {status === "pending" && authority?.method === "upload" && (
                <p className="hint">Your upload is pending review. No signature request is sent unless it is declined.</p>
              )}
            </div>
          )}
          {!applicationId && <p className="hint mt-2">Saving your draft…</p>}
          {message && <p className="hint mt-2">{message}</p>}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <FieldError id="finance-authority" errors={fieldErrors} />
        </section>
      )}
    </>
  );
}
