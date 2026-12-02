/**
 * G04 — Corporate manual due diligence and results-release gate.
 * Individual Private Banking follows PB08 (not this corporate gate).
 */

import { desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { enqueueEmail } from "@/lib/services/outbox";
import { applicantEmailVars } from "@/lib/email/vars";
import type { PbClearance } from "@/lib/services/pb-screening";

export const CORPORATE_ROUTES = [
  "bank",
  "merchant",
  "both",
  "financing",
  "correspondent",
  // CR11: the Financial institution route is stored as "institution" (apiRouteFromValues); it waits for the same
  // manual corporate decision before detailed results are released.
  "institution",
  "crypto",
] as const;

export type CorporateRoute = (typeof CORPORATE_ROUTES)[number];

export type ReviewState =
  | "under_review"
  | "more_info"
  | "keep_under_review"
  | "approved_release"
  | "unable_to_proceed";

export function isCorporateRoute(route: string): boolean {
  return (CORPORATE_ROUTES as readonly string[]).includes(route);
}

/** PB follows PB08 — may auto-release low-risk; corporate always waits. */
export function requiresManualResultsRelease(route: string): boolean {
  return isCorporateRoute(route) && route !== "private";
}

/** Individual Private Banking uses the PB08 screening path, never the corporate manual gate. */
export function isPrivateBankingRoute(route: string): boolean {
  return route === "individual" || route === "private";
}

/**
 * PB08 - record the clearance decision bound to this revision. A manual (reviewer) decision is never overwritten
 * by a later automatic run. Approved low-risk clearance opens results immediately.
 */
export async function recordPbClearance(params: {
  applicationId: string;
  revisionId: string;
  clearance: PbClearance;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.manualReviewDecisions)
    .where(eq(schema.manualReviewDecisions.revisionId, params.revisionId))
    .limit(1);
  if (existing) return existing;

  const state: ReviewState =
    params.clearance.state === "cleared"
      ? "approved_release"
      : params.clearance.state === "more_info"
        ? "more_info"
        : params.clearance.state === "unable_to_proceed"
          ? "unable_to_proceed"
          : "under_review";

  const [row] = await db
    .insert(schema.manualReviewDecisions)
    .values({
      applicationId: params.applicationId,
      revisionId: params.revisionId,
      reviewState: state,
      rationale: params.clearance.rationale,
      clarificationRequest:
        state === "more_info" ? `Please review: ${params.clearance.missing.join(", ")}.` : null,
      evidenceRefs: [params.clearance.evidence],
      staffNotifiedAt: state === "under_review" || state === "unable_to_proceed" ? new Date() : null,
    })
    .returning();

  await db.insert(schema.auditEvents).values({
    action: `pb_screening.${params.clearance.state}`,
    resourceType: "application",
    resourceId: params.applicationId,
    metadata: {
      revisionId: params.revisionId,
      policyVersion: params.clearance.evidence.policyVersion,
      screenedAt: params.clearance.evidence.screenedAt,
    },
  });
  return row;
}

export function applicantReviewMessage(state: ReviewState): string {
  switch (state) {
    case "under_review":
    case "keep_under_review":
      return "Your assessment is under review. We'll email you when your results are available or if we need further information.";
    case "more_info":
      return "More information needed";
    case "approved_release":
      return "Results ready";
    case "unable_to_proceed":
      return "We're unable to proceed with this request. Please contact SOPHIMA for assistance.";
  }
}

export async function enterUnderReview(params: {
  applicationId: string;
  revisionId: string;
  route: string;
  notifyStaff?: boolean;
}) {
  if (!requiresManualResultsRelease(params.route)) {
    return null;
  }

  const db = getDb();
  const existing = await db
    .select()
    .from(schema.manualReviewDecisions)
    .where(eq(schema.manualReviewDecisions.revisionId, params.revisionId))
    .limit(1);

  if (existing[0]) {
    await db
      .update(schema.manualReviewDecisions)
      .set({ reviewState: "under_review", updatedAt: new Date() })
      .where(eq(schema.manualReviewDecisions.id, existing[0].id));
    return existing[0];
  }

  const [row] = await db
    .insert(schema.manualReviewDecisions)
    .values({
      applicationId: params.applicationId,
      revisionId: params.revisionId,
      reviewState: "under_review",
      staffNotifiedAt: params.notifyStaff === false ? null : new Date(),
    })
    .returning();

  await db.insert(schema.auditEvents).values({
    action: "manual_review.entered",
    resourceType: "application",
    resourceId: params.applicationId,
    metadata: { revisionId: params.revisionId, route: params.route },
  });

  return row;
}

export async function getReviewForRevision(revisionId: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.manualReviewDecisions)
    .where(eq(schema.manualReviewDecisions.revisionId, revisionId))
    .limit(1);
  return row ?? null;
}

export async function resultsReleaseAllowed(params: {
  route: string;
  revisionId: string;
}): Promise<{ allowed: boolean; state: ReviewState | "not_required" | "missing"; message?: string }> {
  if (!requiresManualResultsRelease(params.route) && !isPrivateBankingRoute(params.route)) {
    return { allowed: true, state: "not_required" };
  }
  const review = await getReviewForRevision(params.revisionId);
  if (!review) {
    return {
      allowed: false,
      state: "missing",
      message: applicantReviewMessage("under_review"),
    };
  }
  const state = review.reviewState as ReviewState;
  if (state === "approved_release") {
    return { allowed: true, state };
  }
  return {
    allowed: false,
    state,
    message:
      state === "more_info" && review.clarificationRequest
        ? `${applicantReviewMessage(state)}: ${review.clarificationRequest}`
        : applicantReviewMessage(state),
  };
}

export async function recordReviewDecision(params: {
  applicationId: string;
  revisionId: string;
  reviewerUserId: string;
  reviewState: ReviewState;
  rationale?: string;
  privateNotes?: string;
  clarificationRequest?: string;
  evidenceRefs?: unknown[];
  contactEmail?: string;
  contactFirstName?: string;
  route?: string;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.manualReviewDecisions)
    .where(eq(schema.manualReviewDecisions.revisionId, params.revisionId))
    .limit(1);

  const values = {
    reviewState: params.reviewState,
    rationale: params.rationale ?? null,
    privateNotes: params.privateNotes ?? null,
    clarificationRequest: params.clarificationRequest ?? null,
    evidenceRefs: params.evidenceRefs ?? [],
    reviewerUserId: params.reviewerUserId,
    updatedAt: new Date(),
    applicantNotifiedAt:
      params.reviewState === "approved_release" ||
      params.reviewState === "more_info" ||
      params.reviewState === "unable_to_proceed"
        ? new Date()
        : existing?.applicantNotifiedAt ?? null,
  };

  let row;
  if (existing) {
    [row] = await db
      .update(schema.manualReviewDecisions)
      .set(values)
      .where(eq(schema.manualReviewDecisions.id, existing.id))
      .returning();
  } else {
    [row] = await db
      .insert(schema.manualReviewDecisions)
      .values({
        applicationId: params.applicationId,
        revisionId: params.revisionId,
        ...values,
      })
      .returning();
  }

  await db.insert(schema.auditEvents).values({
    actorUserId: params.reviewerUserId,
    action: `manual_review.${params.reviewState}`,
    resourceType: "application",
    resourceId: params.applicationId,
    metadata: { revisionId: params.revisionId, rationale: params.rationale },
  });

  if (params.contactEmail && params.reviewState === "approved_release") {
    const vars = applicantEmailVars({
      firstName: params.contactFirstName,
      caseReference: params.applicationId,
      service: params.route ?? "assessment",
    });
    await enqueueEmail({
      templateId: "E04",
      businessEvent: "manual_review.results_ready",
      idempotencyKey: `results_ready:${params.applicationId}:${params.revisionId}`,
      to: [params.contactEmail],
      vars,
      revisionId: params.revisionId,
    });
  }

  return row;
}

export async function listCorporateReviewQueue() {
  const db = getDb();
  const apps = await db
    .select({
      id: schema.applications.id,
      route: schema.applications.route,
      status: schema.applications.status,
      currentRevisionId: schema.applications.currentRevisionId,
      updatedAt: schema.applications.updatedAt,
      clientId: schema.applications.clientId,
      displayName: schema.canonicalClients.displayName,
    })
    .from(schema.applications)
    .leftJoin(
      schema.canonicalClients,
      eq(schema.applications.clientId, schema.canonicalClients.id)
    )
    .where(inArray(schema.applications.route, [...CORPORATE_ROUTES, "individual"]))
    .orderBy(desc(schema.applications.updatedAt))
    .limit(200);

  const revisionIds = apps.map((a) => a.currentRevisionId).filter(Boolean) as string[];
  const reviews =
    revisionIds.length === 0
      ? []
      : await db
          .select()
          .from(schema.manualReviewDecisions)
          .where(inArray(schema.manualReviewDecisions.revisionId, revisionIds));

  const byRevision = new Map(reviews.map((r) => [r.revisionId, r]));

  return apps
    .map((a) => ({
      ...a,
      review: a.currentRevisionId ? byRevision.get(a.currentRevisionId) ?? null : null,
    }))
    // PB08: individual cases only appear when screening routed them to a reviewer; auto-cleared cases do not.
    .filter(
      (a) =>
        !isPrivateBankingRoute(a.route) ||
        (a.review !== null && (a.review.reviewState !== "approved_release" || a.review.reviewerUserId !== null))
    );
}

export async function returnToReviewOnMaterialChange(params: {
  applicationId: string;
  previousRevisionId: string | null;
  newRevisionId: string;
  route: string;
}) {
  if (!requiresManualResultsRelease(params.route)) return null;
  return enterUnderReview({
    applicationId: params.applicationId,
    revisionId: params.newRevisionId,
    route: params.route,
    notifyStaff: true,
  });
}
