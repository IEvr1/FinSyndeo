"use client";

import { useEffect, useState } from "react";

type Props = {
  applicationId: string | null;
  /** Optional text shown above the checkbox. */
  intro?: string;
  /** Called only after the preference service confirmed the change. */
  onSaved?: (enabled: boolean) => void;
};

/**
 * MC01.5 / MC11.6: optional future-provider email notification for the saved assessment. Reuses the existing
 * applicant match-preference service; "saved" is shown only after the service confirms success.
 */
export function FutureProviderOptIn({ applicationId, intro, onSaved }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    if (!applicationId) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/applicants/match-preferences?applicationId=${applicationId}`);
        if (!res.ok) return;
        const data = (await res.json()) as { enabled?: boolean };
        if (!cancelled) setEnabled(data.enabled === true);
      } catch {
        /* keep default */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applicationId]);

  async function save(next: boolean) {
    if (!applicationId) return;
    setState("saving");
    try {
      const res = await fetch("/api/applicants/match-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, enabled: next, threshold: 80 }),
      });
      const data = (await res.json()) as { saved?: boolean };
      if (!res.ok || data.saved !== true) {
        setState("error");
        return;
      }
      setEnabled(next);
      setState("saved");
      onSaved?.(next);
    } catch {
      setState("error");
    }
  }

  return (
    <div className="panel mt-3" data-field="merchant-future-notify">
      {intro && <p className="hint">{intro}</p>}
      <label className="checkline">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!applicationId || state === "saving"}
          onChange={(e) => void save(e.target.checked)}
        />
        <span>Email me if a suitable provider becomes available for this saved assessment (optional).</span>
      </label>
      {!applicationId && <p className="hint">Saving your draft…</p>}
      {state === "saved" && <p className="hint">Notification preference saved.</p>}
      {state === "error" && (
        <p className="field-error" role="alert">
          We could not save the preference. Please try again.
        </p>
      )}
    </div>
  );
}
