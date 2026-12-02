"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CORPORATE_AUTHORITY_WORDING_VERSION,
  corporateAuthorityEmail,
  corporateAuthorityWording,
} from "@/lib/authority/wording";
import {
  capacityNeedsFirm,
  capacityOptions,
  isSelfAuthorisedCapacity,
  isTrust,
  ownershipGroup,
  whoIsApplying,
} from "@/lib/questionnaire/legal-entity-bank-config";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { FieldError, Hint, SelectField, TextField, type Errors } from "./fields";

type AuthorityView = {
  id: string;
  status: "pending" | "accepted" | "declined" | "expired";
  method: "upload" | "link";
  route?: string;
  requestedAt: string;
  expiresAt: string | null;
  decidedAt: string | null;
  evidenceFileName: string | null;
  signedAwaitingAcceptance?: boolean;
  signatoryName?: string | null;
  signatoryEmail?: string | null;
} | null;

type Props = {
  applicationId: string | null;
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Errors;
};

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function toBase64(buf: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * CB07A — main contact and corporate authority. The contact, capacity and privacy acknowledgement are collected once.
 * An officer authorised to act confirms capacity and proceeds. Any other representative needs accepted authority:
 * an uploaded existing authority (reviewed by SOPHIMA) or SOPHIMA's limited authorisation signed by an authorised
 * signatory through a secure link. Draft wording and signatory formalities are confirmed with SOPHIMA before launch.
 */
export function LegalEntityBankAuthority({ applicationId, values, onChange, fieldErrors }: Props) {
  const group = ownershipGroup(values);
  const trust = isTrust(values);
  const role = String(values["representative-role"] ?? "");
  const who = whoIsApplying(values);
  const [authority, setAuthority] = useState<AuthorityView>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const lastStatus = useRef<string | null>(null);

  const applicantName = String(values["company-name"] ?? "");
  const identifier = values["registration-notissued"] === true ? "not issued" : String(values.registration ?? "");
  const jurisdiction = String(values.incorporation ?? "");
  const signatoryName = String(values["le-signatory-name"] ?? "");
  const signatoryEmail = String(values["le-signatory-email"] ?? "");
  const repName = String(values["contact-name"] ?? "");
  const reference = applicationId ? applicationId.slice(0, 8).toUpperCase() : "[Reference]";

  const load = useCallback(async () => {
    if (!applicationId) return;
    try {
      const res = await fetch(`/api/applications/${applicationId}/authority`);
      const data = await res.json();
      if (!res.ok) return;
      const next = (data.authority ?? null) as AuthorityView;
      setAuthority(next);
      const status = next?.status ?? "";
      if (lastStatus.current !== status) {
        lastStatus.current = status;
        onChange("le-authority-status", status);
      }
    } catch {
      /* keep prior state */
    }
  }, [applicationId, onChange]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch of the authority state
    void load();
  }, [load]);

  useEffect(() => {
    if (authority?.status !== "pending") return;
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [authority?.status, load]);

  // Mirror who is applying so the server can recognise a representative record.
  useEffect(() => {
    onChange("le-who", who);
  }, [who, onChange]);

  const common = {
    route: "corporate",
    representativeName: repName,
    representativeEmail: String(values["contact-email"] ?? ""),
    capacity: role,
    firm: String(values["representative-firm"] ?? ""),
    subject: { name: applicantName, identifier, jurisdiction, structure: trust ? "trust" : group === "nonshare" ? "other" : "entity" },
  };
  const detailsReady = Boolean(repName.trim() && String(values["contact-email"] ?? "").trim() && role && applicantName.trim());
  const signatoryReady = Boolean(signatoryName.trim() && /^\S+@\S+\.\S+$/.test(signatoryEmail.trim()));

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
      signatoryEmail: signatoryEmail || String(values["contact-email"] ?? ""),
      fileName: file.name,
      mimeType: file.type,
      base64: toBase64(await file.arrayBuffer()),
    });
  }

  const wording = corporateAuthorityWording({
    applicantName: applicantName || "[Applicant legal name]",
    identifier: identifier || "[Official identifier]",
    jurisdiction: jurisdiction || "[Jurisdiction]",
    representativeName: repName || "[Representative name]",
    capacity: role || "[Capacity]",
    reference,
    structure: trust ? "trust" : group === "nonshare" ? "other" : "entity",
  });
  const mail = corporateAuthorityEmail({
    signatoryName: signatoryName || "[Signatory name]",
    representativeName: repName || "[Representative name]",
    capacity: role || "[Capacity]",
    applicantName: applicantName || "[Applicant legal name]",
    link: "[Signing link]",
  });
  const status = authority?.status;

  return (
    <>
      <p className="lead">
        Tell us who is completing this assessment. We collect your contact details once and use them for the whole case.
      </p>

      <section className="panel">
        <h2 className="mt-0">The applicant</h2>
        <TextField
          id="company-name"
          label={trust ? "Trust name" : "Applicant legal name"}
          value={values["company-name"]}
          onChange={(v) => onChange("company-name", v)}
          errors={fieldErrors}
        />
        {values["registration-notissued"] === true ? (
          <p className="hint">No registration or reference number is issued for this entity.</p>
        ) : (
          <TextField
            id="registration"
            label="Registration number or applicable reference"
            value={values.registration}
            onChange={(v) => onChange("registration", v)}
            errors={fieldErrors}
          />
        )}
      </section>

      <section className="panel">
        <h2 className="mt-0">Main contact</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TextField
            id="contact-name"
            label="Representative name"
            value={values["contact-name"]}
            onChange={(v) => onChange("contact-name", v)}
            errors={fieldErrors}
          />
          <TextField
            id="contact-email"
            label="Email (main contact)"
            type="email"
            value={values["contact-email"]}
            onChange={(v) => onChange("contact-email", v)}
            errors={fieldErrors}
          />
        </div>
        <SelectField
          id="representative-role"
          label="Capacity in which you are applying"
          value={role}
          options={capacityOptions(group)}
          onChange={(v) => {
            onChange("representative-role", v);
            if (!isSelfAuthorisedCapacity(v)) onChange("representative-authority", false);
          }}
          errors={fieldErrors}
        />
        {role && capacityNeedsFirm(role) && (
          <TextField
            id="representative-firm"
            label="Firm name and your role"
            value={values["representative-firm"]}
            onChange={(v) => onChange("representative-firm", v)}
            errors={fieldErrors}
          />
        )}
        <div data-field="le-privacy-ack">
          <p className="hint">
            {values.consent === true
              ? "Privacy Notice acknowledged at the start of this assessment."
              : "The Privacy Notice has not been acknowledged yet. Go back to the start page to acknowledge it."}
          </p>
          <FieldError id="le-privacy-ack" errors={fieldErrors} />
        </div>
      </section>

      {who === "self" && (
        <section className="panel" data-field="representative-authority">
          <h2 className="mt-0">Authority to act</h2>
          <label className="checkline">
            <input
              type="checkbox"
              checked={values["representative-authority"] === true}
              onChange={(e) => onChange("representative-authority", e.target.checked)}
            />
            <span>
              I am {role.toLowerCase().startsWith("a") ? "an" : "a"} {role.toLowerCase()} of {applicantName || "the applicant"} and am
              authorised to act and provide information on its behalf.
            </span>
          </label>
          <FieldError id="representative-authority" errors={fieldErrors} />
        </section>
      )}

      {who === "representative" && (
        <section className="panel" data-field="le-authority">
          <h2 className="mt-0">Written authority</h2>
          <p className="text-sm text-[var(--muted)]">
            As {role.toLowerCase()} you need accepted authority from {applicantName || "the applicant"} before the full questionnaire.
            Upload an existing authority for review, or ask an authorised signatory to sign SOPHIMA&apos;s limited authorisation.
          </p>

          {status === "accepted" && (
            <div className="notice" role="status">
              Authority accepted{authority?.decidedAt ? ` on ${new Date(authority.decidedAt).toLocaleDateString("en-GB")}` : ""}. The
              full questionnaire is unlocked.
            </div>
          )}
          {status === "pending" && (
            <div className="notice" role="status">
              {authority?.method === "upload"
                ? "Your authority upload is awaiting SOPHIMA review."
                : authority?.signedAwaitingAcceptance
                  ? "The signatory has signed. SOPHIMA is reviewing the signature."
                  : `Signing link sent to ${authority?.signatoryEmail ?? "the signatory"} — awaiting signature.`}{" "}
              This page updates automatically and stays pending if you reopen it.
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

          {status !== "accepted" && (
            <div className="flex flex-col gap-4 mt-3">
              {!detailsReady && <Hint>Complete the applicant name, your name, email and capacity above first.</Hint>}
              {status !== "pending" || authority?.method !== "upload" ? (
                <>
                  <label className="field">
                    <span>Upload an existing authority (PDF, JPG or PNG) for SOPHIMA review</span>
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      disabled={busy || !detailsReady || !applicationId || status === "pending"}
                      onChange={(e) => void onFile(e.target.files?.[0])}
                    />
                  </label>
                  <div className="panel">
                    <h3 className="mt-0">SOPHIMA limited authorisation — e-signature</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <TextField
                        id="le-signatory-name"
                        label="Authorised signatory name"
                        value={values["le-signatory-name"]}
                        onChange={(v) => onChange("le-signatory-name", v)}
                        errors={fieldErrors}
                      />
                      <TextField
                        id="le-signatory-email"
                        label="Authorised signatory email"
                        type="email"
                        value={values["le-signatory-email"]}
                        onChange={(v) => onChange("le-signatory-email", v)}
                        errors={fieldErrors}
                      />
                    </div>
                    <div className="flex flex-wrap gap-3 mt-2">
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
                            Send secure signing link
                          </button>
                        )
                      )}
                    </div>
                    {preview && (
                      <>
                        <p className="field-label mt-3">Authorisation form (signatory: name, capacity, signature, date)</p>
                        <blockquote className="hint" style={{ borderLeft: "3px solid var(--brand)", paddingLeft: 12 }}>
                          {wording}
                        </blockquote>
                        <p className="field-label mt-3">Email — {mail.subject}</p>
                        <blockquote className="hint" style={{ borderLeft: "3px solid var(--brand)", paddingLeft: 12 }}>
                          {mail.text}
                        </blockquote>
                        <p className="hint">
                          Draft wording ({CORPORATE_AUTHORITY_WORDING_VERSION}) — SOPHIMA confirms the wording and signatory
                          formalities before launch.
                        </p>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <Hint>Your upload is pending review. No signature request is needed unless it is declined.</Hint>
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
          <FieldError id="le-authority" errors={fieldErrors} />
        </section>
      )}
    </>
  );
}
