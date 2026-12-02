import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session-server";
import { loadAuthContext, requireRole } from "@/lib/permissions";
import { remedyFailedIntroduction } from "@/lib/services/basket";

/** PB11 - replacement or refund for a failed delivery. Admin only. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "admin");
    const { id } = await params;
    const body = (await request.json()) as { remedy?: string; replacementProviderId?: string };
    const remedy = body.remedy === "replace" ? "replace" : body.remedy === "refund" ? "refund" : null;
    if (!remedy) return NextResponse.json({ error: "remedy must be replace or refund." }, { status: 400 });
    const result = await remedyFailedIntroduction({
      introductionId: id,
      remedy,
      actorUserId: user.id,
      replacementProviderId: body.replacementProviderId,
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
