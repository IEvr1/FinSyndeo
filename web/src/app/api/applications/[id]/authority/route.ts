import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session-server";
import { loadAuthContext, requireRole } from "@/lib/permissions";
import { getApplicationForOwner } from "@/lib/services/applications";
import { authorityView, latestAuthority, requestAuthority } from "@/lib/services/authority";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "applicant");
    const { id } = await params;
    const app = await getApplicationForOwner(id, user.id);
    if (!app) return NextResponse.json({ error: "Application not found." }, { status: 404 });
    return NextResponse.json({ authority: authorityView(await latestAuthority(id)) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "applicant");
    const { id } = await params;
    const body = (await request.json()) as {
      method?: string;
      clientName?: string;
      clientEmail?: string;
      representativeName?: string;
      representativeEmail?: string;
      capacity?: string;
      firm?: string;
      fileName?: string;
      mimeType?: string;
      base64?: string;
      /** CB07A corporate limited authorisation. */
      route?: string;
      signatoryName?: string;
      signatoryEmail?: string;
      resend?: boolean;
      /** MC02: which corporate service the authority is for ("merchant" | default bank). */
      service?: string;
      subject?: { name?: string; identifier?: string; jurisdiction?: string; structure?: string };
    };
    const method = body.method === "upload" ? "upload" : body.method === "link" ? "link" : null;
    if (!method) return NextResponse.json({ error: "Choose upload or secure link." }, { status: 400 });
    const corporate = body.route === "corporate";
    const structure =
      body.subject?.structure === "trust" || body.subject?.structure === "other" ? body.subject.structure : "entity";
    const result = await requestAuthority({
      applicationId: id,
      ownerUserId: user.id,
      method,
      route: corporate ? "corporate" : "private",
      service:
        body.service === "correspondent"
          ? "correspondent"
          : body.service === "financing"
            ? "financing"
            : body.service === "merchant"
              ? "merchant"
              : "bank",
      // Corporate: the authorised signatory takes the place of the client; the representative keeps their own email.
      clientName: String((corporate ? body.signatoryName : body.clientName) ?? ""),
      clientEmail: String((corporate ? body.signatoryEmail : body.clientEmail) ?? ""),
      representativeName: String(body.representativeName ?? ""),
      representativeEmail: corporate ? String(body.representativeEmail ?? user.email ?? "") : undefined,
      capacity: String(body.capacity ?? ""),
      firm: body.firm,
      resend: body.resend === true,
      subject: corporate
        ? {
            name: String(body.subject?.name ?? ""),
            identifier: String(body.subject?.identifier ?? ""),
            jurisdiction: String(body.subject?.jurisdiction ?? ""),
            structure,
          }
        : undefined,
      evidence:
        method === "upload"
          ? {
              fileName: String(body.fileName ?? "authorisation"),
              mimeType: String(body.mimeType ?? ""),
              base64: String(body.base64 ?? ""),
            }
          : undefined,
    });
    return NextResponse.json({
      authority: authorityView(result.authority),
      duplicate: result.duplicate,
      message: result.message,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
