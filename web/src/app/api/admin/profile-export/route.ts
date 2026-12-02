import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session-server";
import { loadAuthContext, requireRole } from "@/lib/permissions";
import { getDb, schema } from "@/lib/db";
import { and, eq } from "drizzle-orm";
import { fieldsFromTypedData, packProfileDocx } from "@/lib/documents/docx-profile";
import { getReviewForRevision } from "@/lib/services/manual-review";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "admin");

    const { searchParams } = new URL(request.url);
    const applicationId = searchParams.get("applicationId");
    const revisionId = searchParams.get("revisionId");
    if (!applicationId || !revisionId) {
      return NextResponse.json({ error: "applicationId and revisionId are required." }, { status: 400 });
    }

    const db = getDb();
    const [revision] = await db
      .select()
      .from(schema.assessmentRevisions)
      .where(
        and(
          eq(schema.assessmentRevisions.id, revisionId),
          eq(schema.assessmentRevisions.applicationId, applicationId)
        )
      )
      .limit(1);
    if (!revision) return NextResponse.json({ error: "Revision not found." }, { status: 404 });

    const [app] = await db
      .select()
      .from(schema.applications)
      .where(eq(schema.applications.id, applicationId))
      .limit(1);
    if (!app) return NextResponse.json({ error: "Application not found." }, { status: 404 });

    const [client] = await db
      .select()
      .from(schema.canonicalClients)
      .where(eq(schema.canonicalClients.id, app.clientId))
      .limit(1);

    const review = await getReviewForRevision(revisionId);
    const typed = revision.typedData as Record<string, unknown>;
    const packed = await packProfileDocx({
      assessmentId: applicationId,
      route: app.route,
      revision: revision.revisionNumber,
      submittedAt: revision.confirmedAt?.toISOString() ?? null,
      exportedAt: new Date().toISOString(),
      applicantName: client?.displayName ?? "Applicant",
      fields: fieldsFromTypedData(typed),
      reviewNotes: review?.privateNotes ?? review?.rationale ?? undefined,
    });

    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await db.insert(schema.profileExports).values({
      applicationId,
      revisionId,
      generatedByUserId: user.id,
      fileName: packed.fileName,
      contentHash: packed.contentHash,
      expiresAt,
    });

    await db.insert(schema.auditEvents).values({
      actorUserId: user.id,
      action: "profile_export.generated",
      resourceType: "application",
      resourceId: applicationId,
      metadata: { revisionId, contentHash: packed.contentHash },
    });

    return new NextResponse(new Uint8Array(packed.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${packed.fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
