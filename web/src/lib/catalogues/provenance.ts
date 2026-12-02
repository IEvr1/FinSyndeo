/**
 * G03 — Source labels for confirmed facts.
 * Declared | Website extracted | Independently confirmed
 */

export const FACT_SOURCES = ["declared", "website_extracted", "independently_confirmed"] as const;
export type FactSource = (typeof FACT_SOURCES)[number];

export type ConfirmedFact<T = unknown> = {
  value: T;
  source: FactSource;
  /** Original extracted text before user amendment (internal). */
  extractedText?: string | null;
  sourceUrl?: string | null;
  recordedAt: string; // ISO
  amended?: boolean;
};

export function declaredFact<T>(value: T): ConfirmedFact<T> {
  return { value, source: "declared", recordedAt: new Date().toISOString() };
}

export function websiteFact<T>(value: T, extractedText: string, sourceUrl?: string): ConfirmedFact<T> {
  return {
    value,
    source: "website_extracted",
    extractedText,
    sourceUrl: sourceUrl ?? null,
    recordedAt: new Date().toISOString(),
  };
}

export function confirmedFact<T>(value: T, prior?: ConfirmedFact<T>): ConfirmedFact<T> {
  return {
    value,
    source: "independently_confirmed",
    extractedText: prior?.extractedText,
    sourceUrl: prior?.sourceUrl,
    recordedAt: new Date().toISOString(),
    amended: prior ? prior.value !== value : false,
  };
}

export function factSourceLabel(source: FactSource): string {
  switch (source) {
    case "declared":
      return "Declared";
    case "website_extracted":
      return "Website extracted";
    case "independently_confirmed":
      return "Independently confirmed";
  }
}
