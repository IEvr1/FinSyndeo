import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session-server";
import { loadAuthContext, requireRole } from "@/lib/permissions";
import { computeMatches, getApplicationForOwner, getProviderPublicSummary } from "@/lib/services/applications";
import { classifyProvider, indicativeFeeFor, solutionRefFor } from "@/lib/services/basket";
import { acquiringSummaryFor } from "@/lib/services/acquiring-summary";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const ctx = await loadAuthContext(user);
    requireRole(ctx, "applicant");
    const { id } = await params;
    const result = await computeMatches(id, user.id, user.email, user.name?.split(" ")[0]);
    const gated = Boolean((result as { gated?: boolean }).gated);
    if (gated) {
      // G04 / PB08 — do not expose match rows or internal counts while under review.
      return NextResponse.json({
        gated: true,
        reviewState: (result as { reviewState?: string }).reviewState,
        message:
          (result as { message?: string }).message ??
          "Your assessment is under review. We'll email you when your results are available or if we need further information.",
        matches: [],
        eligibleCount: 0,
        conditionalCount: 0,
      });
    }
    const app = await getApplicationForOwner(id, user.id);
    const enriched = {
      ...result,
      route: app?.route,
      matches: await Promise.all(
        (result.matches ?? []).map(async (m) => {
          const p = await getProviderPublicSummary(String(m.provider));
          // G06 / PB09 — anonymous applicant results: type/country/fee only, no legal name.
          const klass = classifyProvider(p ? { legalName: p.legalName } : null, app?.route ?? "individual");
          const fee = app ? await indicativeFeeFor(app.clientId, klass) : { amountMinor: 0 };
          return {
            ...m,
            // Stable per-assessment solution reference; the provider code is never disclosed to the applicant.
            solutionRef: solutionRefFor(id, String(m.provider)),
            providerCountry: p?.country ?? "",
            institutionType: klass === "bank" ? "Bank" : klass === "tools" ? "Tools / infrastructure" : "Non-bank institution",
            institutionClass: klass,
            // CR08.5: tools / infrastructure providers form their own result group (always free, never an account).
            group: klass === "tools" ? "tools" : "accounts",
            introFeeMinor: fee.amountMinor,
            // MC12: anonymous acquiring capabilities from the approved offer revision (null when none published).
            acquiring: app?.route === "merchant" || app?.route === "both" ? await acquiringSummaryFor(String(m.provider)) : undefined,
            institutionLegalName: undefined,
          };
        })
      ),
    };
    return NextResponse.json(enriched);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
