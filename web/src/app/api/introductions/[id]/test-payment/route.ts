import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session-server";
import { getDb, schema } from "@/lib/db";
import { loadAuthContext, requireRole } from "@/lib/permissions";
import { confirmPaidIntroduction, failPayment } from "@/lib/services/basket";

/**
 * Test checkout (no paid vendor). Disabled in production unless ALLOW_TEST_CHECKOUT=true.
 * A "success" outcome writes a verified test payment then runs the same confirmation as the real webhook.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_TEST_CHECKOUT !== "true") {
      return NextResponse.json({ error: "Test checkout is disabled." }, { status: 403 });
    }
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "applicant");
    const { id } = await params;
    const body = (await request.json()) as { outcome?: string };

    const db = getDb();
    const [intro] = await db
      .select()
      .from(schema.introductionRequests)
      .where(eq(schema.introductionRequests.id, id))
      .limit(1);
    if (!intro) return NextResponse.json({ error: "Introduction not found." }, { status: 404 });
    const [app] = await db
      .select()
      .from(schema.applications)
      .where(and(eq(schema.applications.id, intro.applicationId), eq(schema.applications.ownerUserId, user.id)))
      .limit(1);
    if (!app) return NextResponse.json({ error: "Introduction not found." }, { status: 404 });

    if (body.outcome !== "success") {
      await failPayment(id);
      return NextResponse.json({ ok: false, message: "Payment failed. Your basket is unchanged." });
    }

    const quote = (intro.quoteSnapshot ?? {}) as { amountMinor?: number; currency?: string };
    await db
      .insert(schema.payments)
      .values({
        introductionRequestId: id,
        gateway: "test",
        gatewayOrderId: `test-${id}`,
        amountMinor: quote.amountMinor ?? 0,
        currency: quote.currency ?? "EUR",
        idempotencyKey: `test-${id}`,
        status: "verified",
        verifiedAt: new Date(),
        webhookEvidence: { test: true },
      })
      .onConflictDoNothing();
    await confirmPaidIntroduction(id, quote.amountMinor);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
