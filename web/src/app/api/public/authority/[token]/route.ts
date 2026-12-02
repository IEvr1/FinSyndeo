import { NextResponse } from "next/server";
import { authorityByToken, clientDecideByToken, clientFacingAuthority } from "@/lib/services/authority";

/**
 * PB02 / CB07A - the client (or the corporate authorised signatory) reviews and electronically confirms the limited
 * authorisation via a secure link. Corporate signatories also give their capacity; the date is recorded server-side.
 */

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const row = await authorityByToken(token);
    if (!row) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
    return NextResponse.json({ authority: clientFacingAuthority(row) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const body = (await request.json()) as { decision?: string; confirmName?: string; capacity?: string };
    const decision = body.decision === "accepted" ? "accepted" : body.decision === "declined" ? "declined" : null;
    if (!decision) return NextResponse.json({ error: "Choose confirm or decline." }, { status: 400 });
    const row = await authorityByToken(token);
    if (!row) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
    if (
      decision === "accepted" &&
      String(body.confirmName ?? "").trim().toLowerCase() !== row.clientName.trim().toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Please type your full name exactly as shown to confirm." },
        { status: 400 }
      );
    }
    const updated = await clientDecideByToken(
      token,
      decision,
      row.route === "corporate"
        ? { name: String(body.confirmName ?? ""), capacity: String(body.capacity ?? "") }
        : undefined
    );
    return NextResponse.json({ authority: clientFacingAuthority(updated) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
