"use client";

import { useState } from "react";
import { CountrySearchSelect } from "@/components/questionnaire/CountrySearchSelect";
import {
  LE_MAX_ROWS,
  LE_SUB_COUNT,
  LE_SUB_FILE_KEY,
  leSubKey,
  rowCount,
} from "@/lib/questionnaire/legal-entity-bank-config";
import type { FieldValue, QuestionnaireValues } from "@/lib/questionnaire/types";
import { FieldError, Hint, TextField, YesNo, type Errors } from "./fields";

type Props = {
  values: QuestionnaireValues;
  onChange: (key: string, value: FieldValue) => void;
  fieldErrors?: Errors;
};

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const FIELDS = ["website", "mode", "name", "country", "activity", "confirmed", "status", "source"] as const;

function toBase64(buf: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * CB00.3 — holding company subsidiaries. Each entry starts with the subsidiary website and Review website, shows what
 * was retrieved (with its source) for confirmation, and asks only for missing facts. "Continue without a website" gives
 * manual name / country / activity entry. One optional group-structure file, kept with the assessment and available only
 * to authorised roles.
 */
export function SubsidiaryEntries({ values, onChange, fieldErrors }: Props) {
  const count = rowCount(values, LE_SUB_COUNT);
  const [busy, setBusy] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [fileError, setFileError] = useState("");

  async function review(i: number) {
    const url = String(values[leSubKey("website", i)] ?? "").trim();
    if (!url) return;
    setBusy(i);
    try {
      const res = await fetch("/api/public/website-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      onChange(leSubKey("mode", i), "website");
      onChange(leSubKey("confirmed", i), false);
      if (!res.ok) {
        setNotes((n) => ({ ...n, [i]: data.error ?? "The website could not be reviewed. Enter the details manually." }));
        return;
      }
      const r = data.review as {
        status: string;
        sourceUrl: string;
        summary: string;
        suggestions: { legalName?: string; incorporationCountry?: string };
        warnings: string[];
      };
      onChange(leSubKey("status", i), r.status);
      onChange(leSubKey("source", i), r.sourceUrl);
      // Ask only for missing facts: retrieved values prefill empty fields, the rest stay for manual entry.
      if (r.suggestions.legalName && !String(values[leSubKey("name", i)] ?? "").trim()) {
        onChange(leSubKey("name", i), r.suggestions.legalName);
      }
      if (r.suggestions.incorporationCountry && !String(values[leSubKey("country", i)] ?? "").trim()) {
        onChange(leSubKey("country", i), r.suggestions.incorporationCountry);
      }
      if (r.status === "retrieved" && r.summary && !String(values[leSubKey("activity", i)] ?? "").trim()) {
        onChange(leSubKey("activity", i), r.summary);
      }
      setNotes((n) => ({
        ...n,
        [i]:
          r.status === "retrieved"
            ? `Retrieved from ${r.sourceUrl}. Please confirm or correct the values; complete anything missing.`
            : (r.warnings[0] ?? "The website was insufficient. Enter the missing details manually."),
      }));
    } finally {
      setBusy(null);
    }
  }

  function removeEntry(i: number) {
    for (let j = i; j < count - 1; j += 1) {
      for (const f of FIELDS) {
        const next = values[leSubKey(f, j + 1)];
        onChange(leSubKey(f, j), (next ?? (f === "confirmed" ? false : "")) as FieldValue);
      }
    }
    for (const f of FIELDS) onChange(leSubKey(f, count - 1), f === "confirmed" ? false : "");
    onChange(LE_SUB_COUNT, String(count - 1));
    if (count - 1 === 0) onChange("le-has-subs", "No");
  }

  async function onFile(file: File | undefined) {
    setFileError("");
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setFileError("Please upload a file smaller than 2 MB.");
      return;
    }
    if (!/pdf|jpeg|png/.test(file.type)) {
      setFileError("Upload a PDF, JPG or PNG file.");
      return;
    }
    const buf = await file.arrayBuffer();
    onChange(LE_SUB_FILE_KEY, JSON.stringify({ name: file.name, mime: file.type, size: file.size, sha256: await sha256Hex(buf) }));
    onChange(`${LE_SUB_FILE_KEY}-b64`, toBase64(buf));
  }

  const hasSubs = String(values["le-has-subs"] ?? "");
  const fileRaw = String(values[LE_SUB_FILE_KEY] ?? "");
  let fileName = "";
  try {
    fileName = fileRaw ? (JSON.parse(fileRaw) as { name?: string }).name ?? "" : "";
  } catch {
    fileName = "";
  }

  return (
    <section className="panel" data-field="le-subsidiaries">
      <h3 className="mt-0">Subsidiaries</h3>
      <YesNo
        id="le-has-subs"
        label="Does the holding company have subsidiaries?"
        value={hasSubs}
        onChange={(v) => {
          onChange("le-has-subs", v);
          if (v === "Yes" && count < 1) onChange(LE_SUB_COUNT, "1");
        }}
        errors={fieldErrors}
      />
      {hasSubs === "Yes" && (
        <div data-field={LE_SUB_COUNT}>
          {Array.from({ length: count }, (_, i) => {
            const mode = String(values[leSubKey("mode", i)] ?? "");
            return (
              <section key={`sub-${i}`} className="panel">
                <h4 className="font-semibold mt-0">Subsidiary {i + 1}</h4>
                <TextField
                  id={leSubKey("website", i)}
                  label="Subsidiary website"
                  type="url"
                  placeholder="https://"
                  value={values[leSubKey("website", i)]}
                  onChange={(v) => {
                    onChange(leSubKey("website", i), v);
                    onChange(leSubKey("confirmed", i), false);
                  }}
                  errors={fieldErrors}
                />
                <div className="flex flex-wrap gap-3 mb-3">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy === i || !String(values[leSubKey("website", i)] ?? "").trim()}
                    onClick={() => void review(i)}
                  >
                    {busy === i ? "Reviewing…" : "Review website"}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      onChange(leSubKey("mode", i), "manual");
                      onChange(leSubKey("confirmed", i), false);
                    }}
                  >
                    Continue without a website
                  </button>
                </div>
                <FieldError id={leSubKey("mode", i)} errors={fieldErrors} />
                {notes[i] && <p className="hint">{notes[i]}</p>}
                {mode && (
                  <>
                    <TextField
                      id={leSubKey("name", i)}
                      label="Subsidiary legal name"
                      value={values[leSubKey("name", i)]}
                      onChange={(v) => onChange(leSubKey("name", i), v)}
                      errors={fieldErrors}
                    />
                    <div data-field={leSubKey("country", i)}>
                      <CountrySearchSelect
                        id={leSubKey("country", i)}
                        label="Country of incorporation"
                        required
                        value={String(values[leSubKey("country", i)] ?? "")}
                        onChange={(v) => onChange(leSubKey("country", i), v)}
                      />
                      <FieldError id={leSubKey("country", i)} errors={fieldErrors} />
                    </div>
                    <TextField
                      id={leSubKey("activity", i)}
                      label="Main activities"
                      multiline
                      value={values[leSubKey("activity", i)]}
                      onChange={(v) => onChange(leSubKey("activity", i), v)}
                      errors={fieldErrors}
                    />
                    {mode === "website" && (
                      <div data-field={leSubKey("confirmed", i)}>
                        <label className="checkline">
                          <input
                            type="checkbox"
                            checked={values[leSubKey("confirmed", i)] === true}
                            onChange={(e) => onChange(leSubKey("confirmed", i), e.target.checked)}
                          />
                          <span>I have confirmed or corrected these details.</span>
                        </label>
                        <FieldError id={leSubKey("confirmed", i)} errors={fieldErrors} />
                      </div>
                    )}
                  </>
                )}
                <button type="button" className="btn" onClick={() => removeEntry(i)}>
                  Remove
                </button>
              </section>
            );
          })}
          <button
            type="button"
            className="btn"
            disabled={count >= LE_MAX_ROWS}
            onClick={() => onChange(LE_SUB_COUNT, String(count + 1))}
          >
            Add subsidiary
          </button>
          <FieldError id={LE_SUB_COUNT} errors={fieldErrors} />
        </div>
      )}
      {hasSubs !== "" && (
        <label className="field mt-4">
          <span>Group structure (optional upload — PDF, JPG or PNG)</span>
          <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => void onFile(e.target.files?.[0])} />
          {fileName && (
            <span className="hint">
              Attached: {fileName}{" "}
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  onChange(LE_SUB_FILE_KEY, "");
                  onChange(`${LE_SUB_FILE_KEY}-b64`, "");
                }}
              >
                Remove
              </button>
            </span>
          )}
          {fileError && <span className="field-error">{fileError}</span>}
          <Hint>The file is kept with your assessment and made available only to authorised SOPHIMA roles.</Hint>
        </label>
      )}
    </section>
  );
}
