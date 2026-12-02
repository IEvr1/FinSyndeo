"use client";

import { useEffect, useState } from "react";

type Props = {
  applicationId: string | null;
};

/**
 * CR09.1 — "New-provider notifications" on the results page (also in the no-suitable-solutions state). Optional,
 * unchecked by default; an existing saved consent restores its ACTUAL state; success is shown only after the server
 * confirmed the save; the same control turns notifications off (also available under Match notifications settings).
 * Scoped to the signed-in applicant and this saved assessment/revision. Institution names are never disclosed.
 */
export function ResultsNotification({ applicationId }: Props) {
  const [saved, setSaved] = useState(false);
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
        if (!cancelled) {
          setEnabled(data.enabled === true);
          setSaved(data.enabled === true);
        }
      } catch {
        /* keep the unchecked default */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applicationId]);

  async function save() {
    if (!applicationId) return;
    setState("saving");
    try {
      const res = await fetch("/api/applicants/match-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, enabled, threshold: 80 }),
      });
      const data = (await res.json()) as { saved?: boolean; enabled?: boolean };
      if (!res.ok || data.saved !== true) {
        setState("error");
        return;
      }
      setSaved(data.enabled === true);
      setState("saved");
    } catch {
      setState("error");
    }
  }

  return (
    <section className="panel mt-4" data-field="co-new-provider-notifications">
      <h2 className="mt-0">New-provider notifications</h2>
      <label className="checkline">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!applicationId || state === "saving"}
          onChange={(e) => {
            setEnabled(e.target.checked);
            setState("idle");
          }}
        />
        <span>Email me when new providers match my requirements</span>
      </label>
      <p className="hint">
        We email the authorised main contact only when a newly approved provider meets your essential requirements, exclusions and
        release checks. Institution names are not included and the email links to these results. Untick and save to turn it off.
      </p>
      <div className="flex flex-wrap gap-3 items-center mt-2">
        <button type="button" className="btn" disabled={!applicationId || state === "saving" || enabled === saved} onClick={() => void save()}>
          Save preference
        </button>
        {state === "saved" && <span className="hint">{saved ? "Notification preference saved." : "Notifications are turned off."}</span>}
        {state === "error" && (
          <span className="field-error" role="alert">
            We could not save the preference. Please try again.
          </span>
        )}
      </div>
    </section>
  );
}
