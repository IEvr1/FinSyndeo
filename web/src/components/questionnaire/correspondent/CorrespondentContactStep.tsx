"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import { FieldError } from "@/components/questionnaire/private-banking/shared";
import {
  CORRESPONDENT_AUTHORITY_WORDING_VERSION,
  corporateAuthorityEmail,
  corporateAuthorityWording,
} from "@/lib/authority/wording";
import {
  CO_CONTACT_CAPACITIES,
  CO_CONTACT_KEYS as K,
  coAuthorityMatches,
  coCapacityLabel,
  coIsDirector,
  coNeedsAuthority,
  normaliseCoCapacity,
  type CoAuthorityView,
} from "@/lib/questionnaire/correspondent-config";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";

type Props = {
  applicationId: string | null;
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Record<string, string>;
};

type AuthorityView =
  | (NonNullable<CoAuthorityView> & {
      id: string;
      status: "pending" | "accepted" | "declined" | "expired";
      method: "upload" | "link";
      decidedAt: string | null;
      evidenceFileName: string | null;
      signedAwaitingAcceptance?: boolean;
    })
  | null;

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function str(v: unknown): string {
  return String(v ?? "").trim();
}

function toBase64(buf: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * CR00A — Main contact and authority. Collected once, after Quick Check and search scope and before the full
 * questionnaire. A director confirms capacity and continues. Every other representative needs accepted authority
 * (an uploaded power of attorney / limited authorisation reviewed by SOPHIMA, or SOPHIMA's limited authorisation signed
 * electronically). The accepted state is read from the server, so Back and reload cannot bypass it; an accepted upload
 * never triggers a signature request. A signature is evidence only and does not replace signatory verification.
 */
export function CorrespondentContactStep({ applicationId, values, onChange, fieldErrors }: Props) {
  const [authority, setAuthority] = useState<AuthorityView>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const lastStatus = useRef<string | null>(null);

  const cap = normaliseCoCapacity(values[K.capacity], values[K.capacityOther]);
  const director = coIsDirector(values);
  const needsAuthority = coNeedsAuthority(values);
  const applicantName = str(values["company-name"]);
  const identifier = values["registration-notissued"] === true ? "not issued" : str(values.registration);
  const jurisdiction = str(values.incorporation);
  const repName = str(values[K.name]);
  const capacityText = coCapacityLabel(values);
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

  // Only an accepted authority that still covers the CURRENT applicant, representative and signatory unlocks intake.
  const acceptedAndCurrent = authority?.status === "accepted" && coAuthorityMatches(authority, values);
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
    service: "correspondent",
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
    service: "correspondent",
    applicantName: applicantName || "[Applicant legal name]",
    identifier: identifier || "[Identifier]",
    jurisdiction: jurisdiction || "[Jurisdiction]",
    representativeName: repName || "[Representative name]",
    capacity: capacityText || "[Capacity]",
    reference,
  });
  const mail = corporateAuthorityEmail({
    service: "correspondent",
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
        accepted representative stays the main contact.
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
              id="co-contact-incorporation"
              label="Incorporation country"
              required
              value={jurisdiction}
              onChange={(v) => onChange("incorporation", v)}
            />
            <FieldError id="incorporation" errors={fieldErrors} />
          </div>
        </div>
        {values["registration-notissued"] === true ? (
          <p className="hint">No registration or reference number is issued for this entity.</p>
        ) : (
          <label className="field" data-field="registration">
            <span>Registration number or reference</span>
            <input value={str(values.registration)} onChange={(e) => onChange("registration", e.target.value)} />
            <FieldError id="registration" errors={fieldErrors} />
          </label>
        )}
      </section>

      <section className="panel">
        <h2 className="mt-0">Main contact</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="field" data-field={K.name}>
            <span>Full name</span>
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
              if (e.target.value === "Director") {
                // A director does not use the limited-authorisation route.
                onChange(K.signatoryName, "");
                onChange(K.signatoryEmail, "");
              } else {
                onChange(K.declaration, false);
              }
              if (e.target.value !== "Other") onChange(K.capacityOther, "");
            }}
          >
            <option value="">Select…</option>
            {CO_CONTACT_CAPACITIES.map((c) => (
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

      {director && (
        <section className="panel" data-field={K.declaration}>
          <h2 className="mt-0">Authority to act</h2>
          <label className="checkline">
            <input
              type="checkbox"
              checked={values[K.declaration] === true}
              onChange={(e) => onChange(K.declaration, e.target.checked)}
            />
            <span>
              I am a director of {applicantName || "the institution"} and am authorised to act and provide information on its
              behalf.
            </span>
          </label>
          <FieldError id={K.declaration} errors={fieldErrors} />
        </section>
      )}

      {needsAuthority && (
        <section className="panel" data-field="co-authority">
          <h2 className="mt-0">Limited authorisation</h2>
          <p className="text-sm text-[var(--muted)]">
            As {capacityText.toLowerCase() || "your capacity"} you need accepted authority before the questionnaire is
            unlocked. Upload an existing power of attorney or limited authorisation for review, or ask the director or
            structure-appropriate authorised signatory to sign SOPHIMA&apos;s limited authorisation electronically.
          </p>

          {acceptedAndCurrent && (
            <div className="notice" role="status">
              Authority accepted
              {authority?.decidedAt ? ` on ${new Date(authority.decidedAt).toLocaleDateString("en-GB")}` : ""}. The questionnaire
              is unlocked.
            </div>
          )}
          {staleAccepted && (
            <div className="notice notice-error" role="alert">
              The institution, representative or signatory changed after authority was accepted. New authority must be accepted
              before you continue.
            </div>
          )}
          {status === "pending" && (
            <div className="notice" role="status">
              {authority?.method === "upload"
                ? "Your authority upload is awaiting SOPHIMA review."
                : authority?.signedAwaitingAcceptance
                  ? "The signatory has signed. SOPHIMA is checking the signatory and authority."
                  : `Signing link sent to ${authority?.signatoryEmail ?? "the signatory"}. Awaiting signature.`}{" "}
              Progress is saved: you can leave and return. This page updates automatically.
            </div>
          )}
          {status === "declined" && (
            <div className="notice notice-error" role="alert">
              The authority was declined. You can start a new request below.
            </div>
          )}
          {status === "expired" && (
            <div className="notice notice-error" role="alert">
              The signing link expired. You can resend it or start a new request below.
            </div>
          )}

          {!acceptedAndCurrent && (
            <div className="flex flex-col gap-4 mt-3">
              {!detailsReady && <p className="hint">Complete the applicant name, your name, email and capacity above first.</p>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="field" data-field={K.signatoryName}>
                  <span>Signatory name</span>
                  <input value={signatoryName} onChange={(e) => onChange(K.signatoryName, e.target.value)} />
                  <FieldError id={K.signatoryName} errors={fieldErrors} />
                </label>
                <label className="field" data-field={K.signatoryEmail}>
                  <span>Signatory email</span>
                  <input type="email" value={signatoryEmail} onChange={(e) => onChange(K.signatoryEmail, e.target.value)} />
                  <FieldError id={K.signatoryEmail} errors={fieldErrors} />
                </label>
              </div>

              {!(status === "pending" && authority?.method === "upload") && (
                <>
                  <label className="field">
                    <span>Upload an existing power of attorney or limited authorisation (PDF, JPG or PNG) for review</span>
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
                        Draft wording ({CORRESPONDENT_AUTHORITY_WORDING_VERSION}). SOPHIMA approves the wording and formalities
                        before launch. The signatory name, capacity, signature, date and template version are recorded. A signature
                        is evidence and does not replace signatory and authority verification.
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
          <FieldError id="co-authority" errors={fieldErrors} />
        </section>
      )}
    </>
  );
}
