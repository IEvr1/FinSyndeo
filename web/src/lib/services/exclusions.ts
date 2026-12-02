/**
 * PB07 - institution exclusions.
 *
 * - Names/websites are applicant-supplied and stay anonymous in results.
 * - Applied server-side when matches are computed (also while a case is under review).
 * - Locked at the first "Check results"; the lock survives returns, retries and ordinary edits.
 * - Matching never reports which provider an entry hit, so exclusions cannot be used as an identity probe.
 */

import { PB_EXCLUSIONS_PICKER, normaliseInstitutionKey } from "@/lib/questionnaire/pb-helpers";

type Typed = Record<string, unknown>;

export type ExclusionLock = { lockedAt: string; entries: string[] };

function cleanEntries(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const s = String(raw ?? "").trim().slice(0, 200);
    const k = s.toLowerCase();
    if (!s || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out.slice(0, 50);
}

export function exclusionEntriesFromTyped(typed: unknown): string[] {
  const t = (typed ?? {}) as Typed & {
    wizardDraft?: { pickers?: Record<string, string[]> };
    context?: { countryPickers?: Record<string, string[]> };
  };
  if (Array.isArray(t.exclusions)) return cleanEntries(t.exclusions);
  const fromDraft = t.wizardDraft?.pickers?.[PB_EXCLUSIONS_PICKER];
  if (fromDraft) return cleanEntries(fromDraft);
  return cleanEntries(t.context?.countryPickers?.[PB_EXCLUSIONS_PICKER]);
}

export function getExclusionLock(typed: unknown): ExclusionLock | null {
  const lock = (typed as { exclusionLock?: ExclusionLock } | null)?.exclusionLock;
  return lock?.lockedAt ? { lockedAt: lock.lockedAt, entries: cleanEntries(lock.entries) } : null;
}

/** Overwrite any attempted edit of locked exclusions with the locked list. */
export function applyExclusionLock<T extends Typed>(previous: unknown, next: T): T {
  const lock = getExclusionLock(previous);
  if (!lock) return next;
  const out: Typed = { ...next, exclusionLock: lock };
  if (Array.isArray(out.exclusions) || "exclusions" in out) out.exclusions = lock.entries;
  const draft = out.wizardDraft as { pickers?: Record<string, string[]>; values?: Record<string, unknown> } | undefined;
  if (draft) {
    out.wizardDraft = {
      ...draft,
      pickers: { ...(draft.pickers ?? {}), [PB_EXCLUSIONS_PICKER]: lock.entries },
      values: { ...(draft.values ?? {}), "pb-exclusions-locked": true },
    };
  }
  const ctx = out.context as { countryPickers?: Record<string, string[]> } | undefined;
  if (ctx?.countryPickers) {
    out.context = { ...ctx, countryPickers: { ...ctx.countryPickers, [PB_EXCLUSIONS_PICKER]: lock.entries } };
  }
  return out as T;
}

/** Called once, when results are first checked (revision confirmation). Idempotent. */
export function lockExclusions<T extends Typed>(typed: T, now = new Date()): T {
  if (getExclusionLock(typed)) return typed;
  const entries = exclusionEntriesFromTyped(typed);
  return { ...typed, exclusions: entries, exclusionLock: { lockedAt: now.toISOString(), entries } };
}

export function providerExcluded(
  entries: string[],
  provider: { legalName: string; code: string; aliases?: string[] }
): boolean {
  if (!entries.length) return false;
  const providerKeys = [provider.legalName, provider.code, ...(provider.aliases ?? [])]
    .map(normaliseInstitutionKey)
    .filter((k) => k.length >= 3);
  return entries.some((entry) => {
    const k = normaliseInstitutionKey(entry);
    if (k.length < 3) return false;
    return providerKeys.some((pk) => pk === k || (k.length >= 5 && (pk.includes(k) || k.includes(pk))));
  });
}
