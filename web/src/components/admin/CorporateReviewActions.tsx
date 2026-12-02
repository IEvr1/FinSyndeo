"use client";

import { useState } from "react";

type Props = {
  applicationId: string;
  revisionId: string;
  route: string;
};

const ACTIONS = [
  { state: "approve", label: "Approve results release", reviewState: "approved_release" },
  { state: "info", label: "Request information", reviewState: "more_info" },
  { state: "keep", label: "Keep under review", reviewState: "keep_under_review" },
  { state: "unable", label: "Unable to proceed", reviewState: "unable_to_proceed" },
] as const;

export function CorporateReviewActions({ applicationId, revisionId, route }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [rationale, setRationale] = useState("");
  const [clarification, setClarification] = useState("");

  async function run(reviewState: string, key: string) {
    setBusy(key);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/manual-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId,
          revisionId,
          route,
          reviewState,
          rationale,
          clarificationRequest: clarification || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      setMessage("Saved.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  async function downloadDocx() {
    setBusy("docx");
    setMessage(null);
    try {
      const res = await fetch(
        `/api/admin/profile-export?applicationId=${encodeURIComponent(applicationId)}&revisionId=${encodeURIComponent(revisionId)}`
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        res.headers.get("Content-Disposition")?.match(/filename="?([^"]+)"?/)?.[1] ??
        "sophima-profile.docx";
      a.click();
      URL.revokeObjectURL(url);
      setMessage("DOCX downloaded (no release event).");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <textarea
        className="input"
        rows={2}
        placeholder="Private rationale / notes"
        value={rationale}
        onChange={(e) => setRationale(e.target.value)}
      />
      <textarea
        className="input"
        rows={2}
        placeholder="Clarification request (for More information needed)"
        value={clarification}
        onChange={(e) => setClarification(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {ACTIONS.map((a) => (
          <button
            key={a.state}
            type="button"
            className="btn btn-secondary"
            disabled={busy !== null}
            onClick={() => run(a.reviewState, a.state)}
          >
            {busy === a.state ? "Saving…" : a.label}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy !== null}
          onClick={() => downloadDocx()}
        >
          {busy === "docx" ? "Preparing…" : "Download complete profile as Word"}
        </button>
      </div>
      {message && <p className="hint">{message}</p>}
    </div>
  );
}
