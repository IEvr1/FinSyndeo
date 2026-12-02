/**
 * G05 — Complete Admin Word (DOCX) profile export for corporate assessments.
 */

import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
  BorderStyle,
} from "docx";
import { createHash } from "crypto";
import { merchantProfileFields } from "./merchant-profile";
import { correspondentProfileFields, isCorrespondentTyped } from "./correspondent-profile";
import { financingProfileFields } from "./financing-profile";
import { isLegalEntityBankTyped, legalEntityBankProfileFields } from "./legal-entity-bank-profile";

export type DocxField = {
  label: string;
  value: string;
  source?: string;
  section:
    | "overview"
    | "business"
    | "ownership"
    | "regulatory"
    | "solutions"
    | "financial"
    | "other"
    | "supporting"
    | "admin_evidence";
};

export type DocxProfileInput = {
  assessmentId: string;
  route: string;
  revision: number;
  submittedAt?: string | null;
  exportedAt: string;
  applicantName: string;
  fields: DocxField[];
  reviewNotes?: string;
};

const SECTION_TITLES: Record<DocxField["section"], string> = {
  overview: "Corporate overview",
  business: "Business and activities",
  ownership: "Ownership and representatives",
  regulatory: "Regulatory information",
  solutions: "Requested financial solutions",
  financial: "Financial and transaction profile",
  other: "Other responses",
  supporting: "Supporting information with review notes",
  admin_evidence: "Admin evidence (not applicant declarations)",
};

function heading(text: string) {
  return new Paragraph({
    text,
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 280, after: 120 },
  });
}

function metaLine(label: string, value: string) {
  return new Paragraph({
    spacing: { after: 60 },
    children: [
      new TextRun({ text: `${label}: `, bold: true }),
      new TextRun({ text: value || "—" }),
    ],
  });
}

function fieldPara(f: DocxField) {
  const source = f.source ? ` [${f.source}]` : "";
  return new Paragraph({
    spacing: { after: 80 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 1, color: "DDD5CA", space: 4 },
    },
    children: [
      new TextRun({ text: f.label, bold: true }),
      new TextRun({ text: source, italics: true, color: "826A50", size: 18 }),
      new TextRun({ text: `\n${f.value || "—"}` }),
    ],
  });
}

export function buildCompleteProfileDocument(input: DocxProfileInput): Document {
  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.LEFT,
      children: [
        new TextRun({
          text: "SOPHIMA AI — Complete corporate profile",
          bold: true,
          size: 32,
          color: "233B50",
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: "CONFIDENTIAL — authorised SOPHIMA administrators only. Export creates no approval or results-release event.",
          italics: true,
          size: 18,
          color: "82432F",
        }),
      ],
    }),
    metaLine("Assessment ID", input.assessmentId),
    metaLine("Route", input.route),
    metaLine("Revision", String(input.revision)),
    metaLine("Applicant", input.applicantName),
    metaLine("Submitted", input.submittedAt ?? "—"),
    metaLine("Exported", input.exportedAt),
  ];

  const order: DocxField["section"][] = [
    "overview",
    "business",
    "ownership",
    "regulatory",
    "solutions",
    "financial",
    "other",
    "supporting",
    "admin_evidence",
  ];

  for (const section of order) {
    const fields = input.fields.filter((f) => f.section === section);
    if (fields.length === 0 && section !== "supporting") continue;
    children.push(heading(SECTION_TITLES[section]));
    if (section === "supporting" && input.reviewNotes) {
      children.push(
        new Paragraph({
          spacing: { after: 120 },
          children: [
            new TextRun({ text: "Review notes: ", bold: true }),
            new TextRun(input.reviewNotes),
          ],
        })
      );
    }
    for (const f of fields) children.push(fieldPara(f));
  }

  return new Document({
    sections: [{ children }],
  });
}

export async function packProfileDocx(input: DocxProfileInput): Promise<{
  buffer: Buffer;
  fileName: string;
  contentHash: string;
}> {
  const doc = buildCompleteProfileDocument(input);
  const buffer = await Packer.toBuffer(doc);
  const contentHash = createHash("sha256").update(buffer).digest("hex");
  const safeRoute = input.route.replace(/[^a-z0-9_-]/gi, "_");
  const fileName = `sophima-profile-${safeRoute}-r${input.revision}-${input.assessmentId.slice(0, 8)}.docx`;
  return { buffer: Buffer.from(buffer), fileName, contentHash };
}

/** Flatten common typedData keys into DOCX fields (route-agnostic best-effort). */
export function fieldsFromTypedData(typed: Record<string, unknown>): DocxField[] {
  const fields: DocxField[] = [];
  const push = (section: DocxField["section"], label: string, value: unknown, source?: string) => {
    if (value === undefined || value === null || value === "") return;
    const rendered =
      typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);
    fields.push({ section, label, value: rendered, source });
  };

  const applicant = (typed.applicant as Record<string, unknown>) ?? typed;
  push("overview", "Legal / trading name", applicant.name ?? applicant.legalName ?? typed["legal-name"]);
  push("overview", "Website", applicant.website ?? typed.website);
  push("overview", "Incorporation jurisdiction", applicant.jurisdiction ?? typed.jurisdiction);
  push("overview", "Registration number", applicant.registrationNumber ?? typed["reg-number"]);
  push("overview", "Incorporation date", applicant.incorporationDate ?? typed["incorporation-date"]);
  push("overview", "Entity type", applicant.entityType ?? typed["entity-type"]);
  push("overview", "Address", applicant.address ?? typed.address);

  push("business", "Industries", typed.industries ?? typed.industry);
  push("business", "Business activity description", typed["business-description"] ?? typed.activityDescription);
  push("business", "Licensing / regulatory facts", typed.licensing ?? typed.regulatory);

  push("ownership", "Ownership / control", typed.ownership ?? typed.ubos);
  push("ownership", "Main contact", typed.contact ?? typed["main-contact"]);
  push("ownership", "Authority state", typed.authority ?? typed["authority-state"]);

  push("solutions", "Requested services", typed.services ?? typed.priorities);
  push("solutions", "Currencies", typed.currencies);
  push("solutions", "Account structures", typed.accounts ?? typed["account-structure"]);
  push("solutions", "Institution exclusions", typed.exclusions);

  push("financial", "Limits / forecasts", typed.limits ?? typed.forecasts);
  push("financial", "Funds and activity", typed.activity ?? typed.transfers);

  push("other", "Declarations", typed.declarations);
  push("other", "Notification preferences", typed.notifications);

  // CB08 / G05: complete corporate Business bank account profile (Doc 02).
  if (isLegalEntityBankTyped(typed)) fields.push(...legalEntityBankProfileFields(typed));

  // MC11.8: merchant acquiring active fields (Doc 03).
  if (typed.route === "merchant" || typed.route === "both") fields.push(...merchantProfileFields(typed));

  // CR11.2: correspondent / payment account active fields (Doc 04).
  if (isCorrespondentTyped(typed)) fields.push(...correspondentProfileFields(typed));

  // FN16.4: financing active fields (Doc 05).
  if (typed.route === "financing") fields.push(...financingProfileFields(typed));

  // Admin evidence — never presented as applicant declarations
  const evidence = typed._adminEvidence ?? typed.adminEvidence;
  if (evidence) {
    push("admin_evidence", "Reviewed source records", evidence, "Admin");
  }

  return fields;
}
