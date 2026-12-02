/* eslint-disable @typescript-eslint/no-require-imports */
// Port of prototype matching-engine.js — behavioural reference from guidelines
// eslint-disable-next-line @typescript-eslint/no-var-requires
const criteria = require("./legacy/criterion-catalog.js");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const engine = require("./legacy/matching-engine.js");

import {
  CONTRACT_VERSION,
  legacyMatchToCoverage,
  type CoverageStatus,
} from "./contract";
import { resolveIndustryId } from "@/lib/catalogues/industries";
import { applyBankProviderDeclarations, coverageForMatch, isLegalEntityBankSnapshot } from "./le-bank-coverage";
import { applyCorrespondentDeclarations } from "./correspondent-coverage";

export type MatchResult = {
  matches: Array<{
    provider: string;
    essential: boolean;
    conditional: boolean;
    status: string;
    /** M03 coverage status — separate from readiness and score */
    coverageStatus: CoverageStatus;
    score: number | null;
    coverage: number;
    reason: string;
    /** LE22 — which requested accounts are / are not covered when coverage is partial */
    coverageNote?: string;
    missing?: string[];
  }>;
  eligibleCount: number;
  conditionalCount: number;
  /** Provider options with Partial coverage (LE22) */
  partialCount?: number;
  contractVersion: string;
  error?: string;
};

/* ─── CB08.6: every declared industry is matched against its provider rule ───────────────────────────────────── */

const INDUSTRY_RANK: Record<string, number> = { eligible: 0, conditional: 1, unsupported: 2, unavailable: 3 };

function normIndustry(s: string): string {
  return s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
}

/**
 * The legacy engine catalogue still carries pre-G08 labels. Map a G08 label onto the legacy row for the same
 * industry; industries without a legacy row (for example Fiduciary, Money transfer) stay unmapped and therefore
 * unconfirmed (clarification) rather than silently accepted.
 */
export function legacyIndustryLabel(label: string): string {
  const legacy = criteria.industries as string[];
  if (legacy.includes(label)) return label;
  const id = resolveIndustryId(label);
  if (id === "video_games_esports") return legacy.find((l) => /^Video games/i.test(l)) ?? label;
  if (id === "blockchain_crypto_software") return legacy.find((l) => /^Blockchain/i.test(l)) ?? label;
  const byId = id ? legacy.find((l) => resolveIndustryId(l) === id) : undefined;
  if (byId) return byId;
  const n = normIndustry(label);
  return legacy.find((l) => normIndustry(l) === n) ?? label;
}

type RawMatch = { provider: string; status: string; reason: string };

function evaluateAcrossIndustries(
  snapshot: Record<string, unknown>,
  providers: Array<Record<string, unknown>>,
  profiles: Record<string, Record<string, unknown>>,
  options?: { now?: string }
) {
  if (!isLegalEntityBankSnapshot(snapshot)) return engine.evaluate(snapshot, providers, profiles, options ?? {});
  const business = (snapshot.business ?? {}) as { industry?: string; industries?: string[] };
  const labels = [...new Set((business.industries?.length ? business.industries : [business.industry ?? ""]).filter(Boolean))];
  if (!labels.length) return engine.evaluate(snapshot, providers, profiles, options ?? {});

  let merged: ReturnType<typeof engine.evaluate> | null = null;
  for (const label of labels) {
    const run = engine.evaluate(
      { ...snapshot, business: { ...business, industry: legacyIndustryLabel(label) } },
      providers,
      profiles,
      options ?? {}
    );
    if (!merged) {
      merged = run;
      continue;
    }
    // The worst result across the declared industries decides; a score never overrides an essential failure.
    merged = {
      ...merged,
      matches: (merged.matches as RawMatch[]).map((m, i) => {
        const other = (run.matches as RawMatch[])[i];
        return other && (INDUSTRY_RANK[other.status] ?? 0) > (INDUSTRY_RANK[m.status] ?? 0)
          ? { ...other, reason: `${other.reason} (activity: ${label})` }
          : m;
      }),
    };
  }
  return merged ?? engine.evaluate(snapshot, providers, profiles, options ?? {});
}
export function evaluateMatches(
  typedSnapshot: Record<string, unknown>,
  providers: Array<Record<string, unknown>>,
  profiles: Record<string, Record<string, unknown>>,
  options?: { now?: string }
): MatchResult {
  const raw = evaluateAcrossIndustries(typedSnapshot, providers, profiles, options);
  const matches = (raw.matches || []).map(
    (m: {
      provider: string;
      essential: boolean;
      conditional: boolean;
      status: string;
      score: number | null;
      coverage: number;
      reason: string;
      missing?: string[];
    }) => {
      // LE22: Partial coverage vs Complete potential fit for Legal Entity bank requests.
      const { coverageStatus, coverageNote } = coverageForMatch(m, typedSnapshot);
      const covered = {
        ...m,
        coverageStatus: coverageStatus ?? legacyMatchToCoverage(m.status),
        ...(coverageNote ? { coverageNote, reason: coverageNote } : {}),
      };
      // CB03/CB08: explicit provider declarations (underlying-client virtual IBAN/BaaS, Multicurrency).
      const declared = applyBankProviderDeclarations(
        covered,
        typedSnapshot,
        profiles[m.provider] as Parameters<typeof applyBankProviderDeclarations>[2]
      );
      // CR11: an approved `correspondentOffering` (when published) decides the correspondent result.
      const correspondent = applyCorrespondentDeclarations(
        declared,
        typedSnapshot,
        profiles[m.provider] as Parameters<typeof applyCorrespondentDeclarations>[2]
      );
      if (correspondent !== declared) {
        return { ...correspondent, coverageStatus: legacyMatchToCoverage(correspondent.status), coverageNote: undefined };
      }
      return declared === covered
        ? covered
        : { ...declared, coverageStatus: legacyMatchToCoverage(declared.status), coverageNote: undefined };
    }
  );
  return {
    ...raw,
    eligibleCount: matches.filter((m: { status: string }) => m.status === "eligible").length,
    conditionalCount: matches.filter((m: { status: string }) => m.status === "conditional").length,
    matches,
    partialCount: matches.filter((m: { coverageStatus: CoverageStatus }) => m.coverageStatus === "Partial coverage").length,
    contractVersion: CONTRACT_VERSION,
  };
}

export function fixtureProfile(provider: Record<string, unknown>) {
  return engine.fixtureProfile(provider);
}

export { criteria };
export * from "./contract";
