import { legacyMatchToCoverage } from "./contract/index";
import type { CoverageStatus } from "./contract/types";

/**
 * LE22 — Legal Entity bank requests: supporting some requested accounts but not all is
 * "Partial coverage", never a complete fit (and not "Not supported" when something is covered).
 * Applies only to the LE bank journey (typed data carries requirements.bank.leVersion).
 */

type Evaluation = { key: string; status: string; level?: string };

type MatchLike = {
  status: string;
  evaluations?: Evaluation[];
  reason?: string;
};

const ACCOUNT_LABELS: Record<string, string> = {
  "capability.operating": "operating account",
  "capability.client_funds": "dedicated client-funds account",
};

export function isLegalEntityBankSnapshot(snapshot: Record<string, unknown>): boolean {
  const bank = (snapshot?.requirements as { bank?: { leVersion?: string } } | undefined)?.bank;
  return snapshot?.route === "bank" && typeof bank?.leVersion === "string";
}

export function coverageForMatch(
  match: MatchLike,
  snapshot: Record<string, unknown>
): { coverageStatus: CoverageStatus; coverageNote?: string } {
  const base = legacyMatchToCoverage(match.status);
  if (!isLegalEntityBankSnapshot(snapshot) || match.status !== "unsupported") {
    return { coverageStatus: base };
  }
  const evaluations = match.evaluations ?? [];
  const essential = evaluations.filter((e) => (e.level ?? "essential") === "essential");
  const capabilities = essential.filter((e) => e.key.startsWith("capability."));
  const covered = capabilities.filter((e) => e.status === "yes");
  const missing = capabilities.filter((e) => e.status === "no");
  const otherFailures = essential.filter((e) => !e.key.startsWith("capability.") && e.status === "no");

  if (covered.length > 0 && missing.length > 0 && otherFailures.length === 0) {
    const label = (key: string) => ACCOUNT_LABELS[key] ?? key.replace("capability.", "").replace(/_/g, " ");
    return {
      coverageStatus: "Partial coverage",
      coverageNote: `Supports the ${covered.map((e) => label(e.key)).join(", ")}; does not support the ${missing
        .map((e) => label(e.key))
        .join(", ")}.`,
    };
  }
  return { coverageStatus: base };
}

/* ─── CB03 / CB08: explicit provider declarations for the corporate bank route ───────────────────────────────── */

type OfferDeclarations = {
  family?: string;
  underlyingClients?: { viban?: boolean; baas?: boolean; virtual_iban?: boolean };
  multicurrency?: boolean;
};

type ProfileLike = OfferDeclarations & { offers?: Array<{ family?: string; data?: OfferDeclarations }> } & Record<string, unknown>;

/** Support is read from the provider's business-bank offerings (any offering that declares it), never inferred. */
function declaredSupport(profile: ProfileLike | undefined, pick: (o: OfferDeclarations) => boolean | undefined): boolean | undefined {
  if (!profile) return undefined;
  const sources: OfferDeclarations[] = [
    ...(profile.offers ?? []).filter((o) => o.family === "bank").map((o) => o.data ?? {}),
    profile,
  ];
  const values = sources.map(pick).filter((v): v is boolean => typeof v === "boolean");
  if (!values.length) return undefined;
  return values.some(Boolean);
}

type BankRequirements = {
  multicurrency?: { requested?: boolean; level?: string };
  underlyingClients?: Record<string, { requested?: boolean; level?: string | null }>;
};

const FACILITY_LABELS: Record<string, string> = {
  viban: "individual virtual IBANs for underlying clients",
  baas: "Banking as a Service (BaaS) for the client offering",
};

type MatchOut = MatchLike & {
  essential?: boolean;
  conditional?: boolean;
  missing?: string[];
  coverageNote?: string;
};

/**
 * Underlying-client virtual IBANs / BaaS and Multicurrency are matched against explicit provider declarations only.
 * Missing Must-have support excludes the option; an undeclared (unconfirmed) Must-have needs clarification and is never
 * counted as a full match; Good to have never changes eligibility. A dedicated company IBAN, a pooled account or support
 * for several payment currencies is not treated as one of these declarations.
 */
export function applyBankProviderDeclarations<T extends MatchOut>(
  match: T,
  snapshot: Record<string, unknown>,
  profile: ProfileLike | undefined
): T {
  if (!isLegalEntityBankSnapshot(snapshot)) return match;
  const bank = (snapshot.requirements as { bank?: BankRequirements }).bank ?? {};
  const declared: Array<{ label: string; support: boolean | undefined; essential: boolean }> = [];

  for (const [id, f] of Object.entries(bank.underlyingClients ?? {})) {
    if (!f?.requested) continue;
    const support =
      id === "viban"
        ? declaredSupport(profile, (o) => o.underlyingClients?.viban ?? o.underlyingClients?.virtual_iban)
        : declaredSupport(profile, (o) => o.underlyingClients?.[id as "baas"]);
    declared.push({ label: FACILITY_LABELS[id] ?? id, support, essential: f.level === "essential" });
  }
  if (bank.multicurrency?.requested) {
    declared.push({
      label: "a Multicurrency account holding several balances",
      support: declaredSupport(profile, (o) => o.multicurrency),
      essential: bank.multicurrency.level === "essential",
    });
  }

  let next = match;
  for (const d of declared) {
    if (!d.essential) continue;
    if (d.support === false) {
      next = {
        ...next,
        status: "unsupported",
        essential: false,
        conditional: false,
        reason: `Does not support ${d.label}.`,
        coverageNote: undefined,
      };
    } else if (d.support === undefined && next.status !== "unsupported") {
      next = {
        ...next,
        status: next.status === "eligible" ? "conditional" : next.status,
        essential: false,
        conditional: true,
        missing: [...(next.missing ?? []), `Provider support for ${d.label} is not confirmed.`],
        reason: "Further clarification is needed for one or more essential product criteria.",
      };
    }
  }
  return next;
}
