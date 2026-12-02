import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session-server";
import { loadAuthContext, requireRole } from "@/lib/permissions";
import { introductionsView } from "@/lib/services/basket";

/** PB11 - availability out of three, renewal dates and anonymous introduction rows for the underlying applicant. */
export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "applicant");
    const applicationId = new URL(request.url).searchParams.get("applicationId");
    if (!applicationId) return NextResponse.json({ error: "applicationId is required." }, { status: 400 });
    return NextResponse.json(await introductionsView(applicationId, user.id));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
