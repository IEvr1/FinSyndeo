/**
 * MC12 — anonymous acquiring capability summary for a released result card.
 *
 * Built only from a provider's APPROVED offer revision that publishes a `merchantOffering` block (the MC13 offering
 * shape). Nothing is invented: when no approved data exists the card shows no capability rows. The summary never
 * contains the institution's name, contact details or internal rules.
 */

import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { MERCHANT_METHOD_DEFS } from "@/lib/questionnaire/merchant-config";
import type { MerchantOffering } from "@/lib/matching/merchant-offering";

export type AcquiringSummary = {
  capabilities: string[];
  currencies: string[];
  settlement: string;
  commercialTerms: string;
};

export function summariseOffering(
  offering: Partial<MerchantOffering> & { commercialTerms?: string },
  channelsLabel = true
): AcquiringSummary {
  const capabilities: string[] = [];
  if (channelsLabel) {
    if (offering.channels?.online === "yes") capabilities.push("Online card acquiring");
    if (offering.channels?.pos === "yes") capabilities.push("In-person POS");
  }
  const currencies = new Set<string>();
  for (const def of MERCHANT_METHOD_DEFS) {
    const m = offering.methods?.[def.id];
    if (m?.supported === "yes") {
      if (def.id !== "cards") capabilities.push(def.label);
      if (Array.isArray(m.currencies)) m.currencies.forEach((c) => currencies.add(c.toUpperCase()));
    }
  }
  const fiat = Object.keys(offering.settlement?.fiat ?? {});
  const parts: string[] = [];
  if (fiat.length) parts.push(`Fiat settlement: ${fiat.join(", ")}`);
  if (offering.settlement?.cryptoSettlement === "yes") parts.push("Crypto settlement available");
  return {
    capabilities,
    currencies: [...currencies],
    settlement: parts.join(" · "),
    commercialTerms: offering.commercialTerms ?? "",
  };
}

export async function acquiringSummaryFor(providerId: string): Promise<AcquiringSummary | null> {
  const db = getDb();
  const [rev] = await db
    .select()
    .from(schema.providerOfferRevisions)
    .where(
      and(eq(schema.providerOfferRevisions.providerId, providerId), eq(schema.providerOfferRevisions.approvalStatus, "approved"))
    )
    .orderBy(desc(schema.providerOfferRevisions.revisionNumber))
    .limit(1);
  const offering = (rev?.profileData as { merchantOffering?: Partial<MerchantOffering> & { commercialTerms?: string } } | undefined)
    ?.merchantOffering;
  return offering ? summariseOffering(offering) : null;
}
