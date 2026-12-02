/**
 * PB08 - Individual Private Banking screening and clearance. This is NOT the corporate manual gate:
 * approved low-risk cases open results immediately; anything else is routed to a decision state.
 *
 * Clearance is bound to the applicant, assessment, revision and the screening evidence recorded below.
 * Required-source outages prevent automatic clearance. Confidential findings stay with authorised roles; the
 * applicant only ever sees the messages in PB_MESSAGES.
 */

import { runScreeningForSubjects, screeningBlocksRelease, type ScreeningRunResult, type ScreeningSubject } from "@/lib/screening";

export const PB_SCREENING_POLICY_VERSION = "PB08-2026-11-19";

export type PbClearanceState = "cleared" | "more_info" | "under_review" | "unable_to_proceed";

export const PB_MESSAGES = {
  more_info: "More information needed",
  under_review:
    "Your assessment is under review. We'll email you when your results are available or if we need further information.",
  unable_to_proceed: "We're unable to proceed with this request.",
  results_ready: "Results ready",
  no_provider: "Currently, we do not have a provider that meets your requirements.",
} as const;

export type PbClearance = {
  state: PbClearanceState;
  /** Applicant-safe message only. */
  message: string;
  /** Internal rationale (authorised roles only). */
  rationale: string;
  missing: string[];
  evidence: {
    policyVersion: string;
    screenedAt: string;
    subjects: Array<{ id: string; kind: string }>;
    runs: ScreeningRunResult[];
  };
};

type PersonalTyped = {
  applicant?: {
    name?: string;
    personal?: {
      name?: string;
      surname?: string;
      dateOfBirth?: string | null;
      nationalities?: string[];
      residence?: string;
      taxResidence?: string[];
    } | null;
  };
  representative?: { clientName?: string; capacity?: string; firm?: string | null } | null;
  context?: { contact?: { name?: string } };
  requirements?: {
    private?: {
      thirdPartyFunding?: { name?: string | null } | null;
    };
  };
};

/** Identify facts needed before screening can run (targeted correction, not a blanket rejection). */
export function pbMissingFacts(typed: unknown): string[] {
  const t = (typed ?? {}) as PersonalTyped;
  const p = t.applicant?.personal;
  const missing: string[] = [];
  if (!p?.name?.trim()) missing.push("name");
  if (!p?.surname?.trim()) missing.push("surname");
  if (!p?.dateOfBirth) missing.push("date of birth");
  if (!p?.nationalities?.length) missing.push("nationality");
  if (!p?.residence?.trim()) missing.push("country of residence");
  if (!p?.taxResidence?.length) missing.push("country of tax residence");
  return missing;
}

export function buildPbScreeningSubjects(typed: unknown): ScreeningSubject[] {
  const t = (typed ?? {}) as PersonalTyped;
  const p = t.applicant?.personal;
  const subjects: ScreeningSubject[] = [];
  subjects.push({
    id: "applicant",
    kind: "individual",
    name: [p?.name, p?.surname].filter(Boolean).join(" "),
    roles: ["applicant"],
    country: p?.residence,
    nationalities: p?.nationalities ?? [],
  });
  if (t.representative) {
    subjects.push({
      id: "representative",
      kind: "individual",
      name: String(t.context?.contact?.name ?? ""),
      roles: ["representative"],
    });
  }
  const funder = t.requirements?.private?.thirdPartyFunding?.name;
  if (funder) {
    subjects.push({ id: "third-party-funder", kind: "individual", name: funder, roles: ["third_party_funder"] });
  }
  return subjects.filter((s) => s.name.trim());
}

/** Pure decision: no DB. Source health is passed in so outages can be tested without a database. */
export async function decidePbClearance(
  typed: unknown,
  sourceHealth: Record<string, { status: string; version?: string }>,
  now = new Date()
): Promise<PbClearance> {
  const missing = pbMissingFacts(typed);
  const subjects = buildPbScreeningSubjects(typed);
  const base = {
    policyVersion: PB_SCREENING_POLICY_VERSION,
    screenedAt: now.toISOString(),
    subjects: subjects.map((s) => ({ id: s.id, kind: s.kind })),
  };

  if (missing.length) {
    return {
      state: "more_info",
      message: PB_MESSAGES.more_info,
      rationale: `Missing facts: ${missing.join(", ")}.`,
      missing,
      evidence: { ...base, runs: [] },
    };
  }

  const runs = await runScreeningForSubjects(subjects, sourceHealth);

  if (runs.some((r) => r.status === "confirmed_restriction")) {
    return {
      state: "unable_to_proceed",
      message: PB_MESSAGES.unable_to_proceed,
      rationale: "Confirmed applicable restriction. Escalate internally; do not disclose findings to the applicant.",
      missing: [],
      evidence: { ...base, runs },
    };
  }

  const blocks = screeningBlocksRelease(runs);
  if (blocks.blocked) {
    const outage = runs.some((r) => r.status === "unavailable" || r.status === "stale" || r.status === "not_run");
    return {
      state: "under_review",
      message: PB_MESSAGES.under_review,
      rationale: outage
        ? `Required screening source unavailable or stale - automatic clearance not permitted. ${blocks.reasons.join(" | ")}`
        : `Possible match requires reviewer decision. ${blocks.reasons.join(" | ")}`,
      missing: [],
      evidence: { ...base, runs },
    };
  }

  return {
    state: "cleared",
    message: PB_MESSAGES.results_ready,
    rationale: "Automatic low-risk clearance: no apparent match under approved sources.",
    missing: [],
    evidence: { ...base, runs },
  };
}
