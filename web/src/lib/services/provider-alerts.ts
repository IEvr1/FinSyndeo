/**
 * CR09.2 — new-provider email notifications for a saved correspondent assessment.
 *
 * The preference is scoped to the signed-in applicant and the saved assessment (`applicant_match_alerts:<applicationId>`,
 * see /api/applicants/match-preferences). The authorised main contact is emailed ONLY when a newly approved provider
 * meets every essential requirement (not on a grade alone), is not excluded and the assessment's results are released
 * (manual review gate, G04). The email never discloses an institution name, links to that assessment's results and is
 * deduplicated per assessment/provider; opting out stops further alerts.
 */

import { eq, like } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { evaluateMatches, fixtureProfile } from "@/lib/matching";
import { classifyInstitution } from "@/lib/commercial/introduction-fees";
import { exclusionEntriesFromTyped, providerExcluded } from "@/lib/services/exclusions";
import { resultsReleaseAllowed } from "@/lib/services/manual-review";
import { enqueueEmail } from "@/lib/services/outbox";

export type NewProviderAlertInput = {
  optedIn: boolean;
  /** The results of the assessment have been released by the manual review. */
  released: boolean;
  /** Provider status for this assessment: only "eligible" (all essentials met) may trigger an alert. */
  matchStatus: string;
  excluded: boolean;
  /** Provider is active, approved and has an effective agreement. */
  providerApproved: boolean;
  inScope: boolean;
  alreadyNotified: boolean;
  contactEmail: string;
};

export function decideNewProviderAlert(i: NewProviderAlertInput): { notify: boolean; reason: string } {
  if (!i.optedIn) return { notify: false, reason: "opted out" };
  if (!i.providerApproved) return { notify: false, reason: "provider not approved" };
  if (!i.released) return { notify: false, reason: "results not released" };
  if (i.excluded) return { notify: false, reason: "excluded" };
  if (!i.inScope) return { notify: false, reason: "outside the selected search scope" };
  if (i.matchStatus !== "eligible") return { notify: false, reason: "essential requirements are not all met" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.contactEmail)) return { notify: false, reason: "no authorised contact email" };
  if (i.alreadyNotified) return { notify: false, reason: "already notified" };
  return { notify: true, reason: "newly qualifying provider" };
}

export function newProviderAlertKey(applicationId: string, providerId: string): string {
  return `new-provider:${applicationId}:${providerId}`;
}

function appBaseUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "https://finsyndeo.vercel.app";
}

/** Call once when a provider becomes approved/active. Idempotent per assessment and provider. */
export async function notifyNewProviderMatches(providerId: string): Promise<{ notified: number; skipped: number }> {
  const db = getDb();
  const [provider] = await db.select().from(schema.providers).where(eq(schema.providers.id, providerId)).limit(1);
  if (!provider) return { notified: 0, skipped: 0 };

  const prefs = await db
    .select()
    .from(schema.platformSettings)
    .where(like(schema.platformSettings.key, "applicant_match_alerts:%"));

  let notified = 0;
  let skipped = 0;
  for (const pref of prefs) {
    const value = (pref.value ?? {}) as { enabled?: boolean };
    const applicationId = pref.key.slice("applicant_match_alerts:".length);
    if (value.enabled !== true) {
      skipped++;
      continue;
    }
    const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, applicationId)).limit(1);
    if (!app || app.route !== "institution" || !app.currentRevisionId) {
      skipped++;
      continue;
    }
    const [revision] = await db
      .select()
      .from(schema.assessmentRevisions)
      .where(eq(schema.assessmentRevisions.id, app.currentRevisionId))
      .limit(1);
    if (!revision?.confirmedAt) {
      skipped++;
      continue;
    }
    const typed = revision.typedData as Record<string, unknown> & {
      searchScope?: { types?: string[]; countries?: string[] };
      context?: { contact?: { email?: string } };
    };
    const release = await resultsReleaseAllowed({ route: app.route, revisionId: revision.id });
    const row = { id: provider.id, code: provider.code, name: provider.legalName, country: provider.country, approved: provider.approved, agreement: provider.agreementSigned, active: provider.active, introEligible: true };
    const result = evaluateMatches(typed, [row], { [provider.id]: fixtureProfile(row) });
    const scope = typed.searchScope ?? {};
    const decision = decideNewProviderAlert({
      optedIn: true,
      released: release.allowed,
      matchStatus: result.matches[0]?.status ?? "unsupported",
      excluded: providerExcluded(exclusionEntriesFromTyped(typed), { legalName: provider.legalName, code: provider.code }),
      providerApproved: provider.active && provider.approved,
      inScope:
        (!scope.countries?.length || scope.countries.includes(provider.country)) &&
        (!scope.types?.length || scope.types.includes(classifyInstitution({ institutionType: provider.legalName }))),
      alreadyNotified: false, // the outbox idempotency key below is the durable de-duplication
      contactEmail: String(typed.context?.contact?.email ?? ""),
    });
    if (!decision.notify) {
      skipped++;
      continue;
    }
    const event = await enqueueEmail({
      templateId: "E04",
      businessEvent: "matching.new_provider",
      idempotencyKey: newProviderAlertKey(applicationId, provider.id),
      to: [String(typed.context?.contact?.email)],
      vars: { "case reference": applicationId.slice(0, 8).toUpperCase() },
      revisionId: revision.id,
      subjectOverride: "A new provider matches your requirements",
      bodyOverride:
        `<p>A newly approved provider now matches the requirements of your saved assessment.</p>` +
        `<p><a href="${appBaseUrl()}/applicant/results?id=${applicationId}">View your results</a>. ` +
        `Institution names stay confidential until you request an introduction. You can turn these alerts off at any time.</p>`,
    });
    // `onConflictDoNothing` returns nothing for a repeat alert: counted as skipped, never sent twice.
    if (event) notified++;
    else skipped++;
  }
  return { notified, skipped };
}
