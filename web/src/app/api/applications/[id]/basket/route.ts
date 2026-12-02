import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session-server";
import { loadAuthContext, requireRole } from "@/lib/permissions";
import { BASKET_DISCLAIMER, confirmBasket } from "@/lib/services/basket";

/**
 * PB10 - confirm the basket. Price, consent and allowance are verified server-side; repeating the same
 * confirmation returns the original requests without creating or charging anything twice.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "applicant");
    const { id } = await params;
    const body = (await request.json()) as { providerIds?: string[]; consent?: boolean };
    const result = await confirmBasket({
      applicationId: id,
      ownerUserId: user.id,
      providerIds: Array.isArray(body.providerIds) ? body.providerIds.map(String) : [],
      consent: body.consent === true,
    });
    return NextResponse.json({ basket: result, disclaimer: BASKET_DISCLAIMER });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
