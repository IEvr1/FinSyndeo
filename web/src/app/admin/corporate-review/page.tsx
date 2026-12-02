import Link from "next/link";
import { AdminFunctionPage } from "@/components/AdminFunctionPage";
import { AdminDataTable } from "@/components/admin/AdminDataTable";
import { AdminStatusPill } from "@/components/admin/AdminStatusPill";
import { AdminToolbar } from "@/components/admin/AdminToolbar";
import { formatDate, shortId } from "@/lib/admin/queries";
import { listCorporateReviewQueue } from "@/lib/services/manual-review";
import { formatAssessmentRoute } from "@/lib/questionnaire/private-banking-config";
import { CorporateReviewActions } from "@/components/admin/CorporateReviewActions";

export default async function AdminCorporateReviewPage() {
  const rows = await listCorporateReviewQueue();

  return (
    <AdminFunctionPage
      eyebrow="Due diligence"
      title="Corporate results release"
      lead="Every corporate submission waits for an authorised human decision before detailed matching results are released. Private Banking follows PB08 separately."
    >
      <AdminToolbar hint={`${rows.length} corporate assessments`} />
      <AdminDataTable
        rows={rows}
        rowKey={(r) => r.id}
        emptyTitle="No corporate assessments"
        emptyDescription="Business bank, merchant, financing, correspondent and crypto wallet cases appear here after confirmation."
        columns={[
          { key: "id", header: "Case", render: (r) => shortId(r.id) },
          { key: "client", header: "Applicant", render: (r) => r.displayName ?? shortId(r.clientId) },
          { key: "route", header: "Route", render: (r) => formatAssessmentRoute(r.route) },
          {
            key: "appStatus",
            header: "App status",
            render: (r) => <AdminStatusPill label={r.status} tone="muted" />,
          },
          {
            key: "review",
            header: "Review state",
            render: (r) => (
              <AdminStatusPill
                label={r.review?.reviewState ?? "not started"}
                tone={r.review?.reviewState === "approved_release" ? "brand" : "muted"}
              />
            ),
          },
          { key: "updated", header: "Updated", render: (r) => formatDate(r.updatedAt) },
          {
            key: "actions",
            header: "Actions",
            render: (r) =>
              r.currentRevisionId ? (
                <div className="flex flex-col gap-2">
                  <Link className="link-btn text-sm" href={`/admin/cases`}>
                    Open cases
                  </Link>
                  <CorporateReviewActions
                    applicationId={r.id}
                    revisionId={r.currentRevisionId}
                    route={r.route}
                  />
                </div>
              ) : (
                "—"
              ),
          },
        ]}
      />
    </AdminFunctionPage>
  );
}
