import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session-server";
import { loadAuthContext, requireRole } from "@/lib/permissions";
import { recordReviewDecision, type ReviewState } from "@/lib/services/manual-review";
import { getDb, schema } from "@/lib/db";
import { eq } from "drizzle-orm";

const ALLOWED: ReviewState[] = [
  "under_review",
  "more_info",
  "keep_under_review",
  "approved_release",
  "unable_to_proceed",
];

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "admin");

    const body = (await request.json()) as {
      applicationId?: string;
      revisionId?: string;
      route?: string;
      reviewState?: string;
      rationale?: string;
      privateNotes?: string;
      clarificationRequest?: string;
    };

    if (!body.applicationId || !body.revisionId || !body.reviewState) {
      return NextResponse.json({ error: "applicationId, revisionId and reviewState are required." }, { status: 400 });
    }
    if (!ALLOWED.includes(body.reviewState as ReviewState)) {
      return NextResponse.json({ error: "Invalid reviewState." }, { status: 400 });
    }

    const db = getDb();
    const [app] = await db
      .select()
      .from(schema.applications)
      .where(eq(schema.applications.id, body.applicationId))
      .limit(1);
    if (!app) return NextResponse.json({ error: "Application not found." }, { status: 404 });

    const row = await recordReviewDecision({
      applicationId: body.applicationId,
      revisionId: body.revisionId,
      reviewerUserId: user.id,
      reviewState: body.reviewState as ReviewState,
      rationale: body.rationale,
      privateNotes: body.privateNotes,
      clarificationRequest: body.clarificationRequest,
      contactEmail: user.email,
      route: body.route ?? app.route,
    });

    if (body.reviewState === "approved_release") {
      await db
        .update(schema.applications)
        .set({ status: "matching", updatedAt: new Date() })
        .where(eq(schema.applications.id, body.applicationId));
    }

    return NextResponse.json({ ok: true, review: row });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
