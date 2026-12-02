import { NextResponse } from "next/server";
import { reviewWebsite } from "@/lib/integrations/website-review";

/**
 * CB00 / CB02 — "Review website information". Returns a factual summary and suggested identity facts with their
 * source URL and retrieval status/time. The applicant confirms or corrects every value; nothing is trusted as verified.
 */

const RATE = new Map<string, { count: number; resetAt: number }>();

function rateLimit(ip: string): boolean {
  const now = Date.now();
  const row = RATE.get(ip);
  if (!row || row.resetAt < now) {
    RATE.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (row.count >= 10) return false;
  row.count += 1;
  return true;
}

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "anon";
    if (!rateLimit(ip)) {
      return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
    }
    const body = (await request.json()) as { url?: string };
    const url = String(body.url ?? "").trim();
    if (!url || url.length > 300) {
      return NextResponse.json({ error: "Enter a valid website address." }, { status: 400 });
    }
    return NextResponse.json({ review: await reviewWebsite(url) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
