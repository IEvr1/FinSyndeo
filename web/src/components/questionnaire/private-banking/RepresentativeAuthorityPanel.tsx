"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { authorityWordingPreview } from "@/lib/authority/wording";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { FieldError } from "./shared";

type AuthorityView = {
  id: string;
  status: "pending" | "accepted" | "declined" | "expired";
  method: "upload" | "link";
  wordingVersion: string;
  requestedAt: string;
  expiresAt: string | null;
  decidedAt: string | null;
  evidenceFileName: string | null;
} | null;

type Props = {
  applicationId: string | null;
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Record<string, string>;
};

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function toBase64(buf: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * PB02 — written client authority. The representative's own declaration never unlocks the full questionnaire:
 * the accepted state is read from the server (accepted upload review or the client's electronic confirmation).
 */
export function RepresentativeAuthorityPanel({ applicationId, values, onChange, fieldErrors }: Props) {
  const [authority, setAuthority] = useState<AuthorityView>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const lastStatus = useRef<string | null>(null);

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
        onChange("pb-authority-status", status);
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

  const common = {
    clientName: String(values["pb-client-name"] ?? ""),
    clientEmail: String(values["pb-client-email"] ?? ""),
    representativeName: String(values["pb-contact-name"] ?? ""),
    capacity:
      String(values["pb-rep-capacity"] ?? "") === "Other"
        ? String(values["pb-rep-capacity-other"] ?? "")
        : String(values["pb-rep-capacity"] ?? ""),
    firm: String(values["pb-rep-firm"] ?? ""),
  };
  const detailsReady = Boolean(common.clientName.trim() && common.clientEmail.trim() && common.capacity.trim());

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
      setMessage(
        data.duplicate
          ? "A request is already pending for this client — no duplicate was sent."
          : String(data.message ?? "Request recorded.")
      );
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
    const buf = await file.arrayBuffer();
    await submit({ method: "upload", fileName: file.name, mimeType: file.type, base64: toBase64(buf) });
  }

  const status = authority?.status;
  const wording = authorityWordingPreview({
    clientName: common.clientName || "[Client full name]",
    representativeName: common.representativeName || "[Representative full name]",
    capacity: common.capacity || "[Capacity]",
    reference: applicationId ? applicationId.slice(0, 8).toUpperCase() : "[Reference]",
  });

  return (
    <section className="panel" data-field="pb-authority">
      <h2 className="mt-0">Written client authority</h2>
      <p className="text-sm text-[var(--muted)]">
        A representative&apos;s declaration alone is not enough. Before you can open the full questionnaire, SOPHIMA
        needs accepted written authority from the individual client. Choose one route.
      </p>
      <blockquote className="hint" style={{ borderLeft: "3px solid var(--brand)", paddingLeft: 12 }}>
        {wording}
      </blockquote>
      <p className="hint">
        Draft wording — SOPHIMA must approve the wording and verification procedure before launch.
      </p>

      {status === "accepted" && (
        <div className="notice" role="status">
          Written authority accepted
          {authority?.decidedAt ? ` on ${new Date(authority.decidedAt).toLocaleDateString("en-GB")}` : ""}. The full
          questionnaire is unlocked.
        </div>
      )}
      {status === "pending" && (
        <div className="notice" role="status">
          Authority {authority?.method === "upload" ? "upload is awaiting SOPHIMA review" : "link sent — awaiting the client's confirmation"}.
          This page updates automatically. Nothing further is sent unless you start a new request after it expires.
        </div>
      )}
      {status === "declined" && (
        <div className="notice notice-error" role="alert">
          The authority was declined. You can start a new request below.
        </div>
      )}
      {status === "expired" && (
        <div className="notice notice-error" role="alert">
          The previous request expired. You can start a new request below.
        </div>
      )}

      {status !== "accepted" && status !== "pending" && (
        <div className="flex flex-col gap-4 mt-3">
          {!detailsReady && (
            <p className="hint">Complete the client name, client email and your capacity above first.</p>
          )}
          <label className="field">
            <span>Upload an existing written authorisation for review (PDF, JPG or PNG)</span>
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              disabled={busy || !detailsReady || !applicationId}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
          <div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !detailsReady || !applicationId}
              onClick={() => void submit({ method: "link" })}
            >
              Send a secure link to the client
            </button>
            <p className="hint mt-2">
              The client receives a secure link to review and electronically confirm SOPHIMA&apos;s limited
              authorisation. The client&apos;s email stays separate from yours.
            </p>
          </div>
        </div>
      )}

      {!applicationId && <p className="hint mt-2">Saving your draft…</p>}
      {message && <p className="hint mt-2">{message}</p>}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <FieldError id="pb-authority" errors={fieldErrors} />
    </section>
  );
}
