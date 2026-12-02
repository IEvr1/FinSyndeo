import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session-server";
import { getDb, schema } from "@/lib/db";
import { loadAuthContext, requireRole } from "@/lib/permissions";
import { adminDecideAuthority } from "@/lib/services/authority";

/** PB02 - Admin reviews an uploaded written authorisation. GET returns the evidence for authorised review. */

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "admin");
    const { id } = await params;
    const db = getDb();
    const [row] = await db
      .select()
      .from(schema.representativeAuthorities)
      .where(eq(schema.representativeAuthorities.id, id))
      .limit(1);
    if (!row?.evidenceBase64) return NextResponse.json({ error: "No evidence on file." }, { status: 404 });
    return new NextResponse(Buffer.from(row.evidenceBase64, "base64"), {
      headers: {
        "Content-Type": row.evidenceMimeType ?? "application/octet-stream",
        "Content-Disposition": `inline; filename="${(row.evidenceFileName ?? "authorisation").replace(/"/g, "")}"`,
        "X-Evidence-Sha256": row.evidenceSha256 ?? "",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "admin");
    const { id } = await params;
    const body = (await request.json()) as { decision?: string; note?: string };
    const decision = body.decision === "accepted" ? "accepted" : body.decision === "declined" ? "declined" : null;
    if (!decision) return NextResponse.json({ error: "decision must be accepted or declined." }, { status: 400 });
    const row = await adminDecideAuthority({
      authorityId: id,
      decision,
      actorUserId: user.id,
      note: body.note,
    });
    return NextResponse.json({ status: row.status });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
