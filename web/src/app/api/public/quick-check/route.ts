import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { and, eq } from "drizzle-orm";
import { feeSummaryCopy, RENEWAL_DAYS } from "@/lib/commercial/introduction-fees";
import { runPrivateQuickCheck, type PrivateQuickCheckAnswers } from "@/lib/quick-check/private-banking";
import { runMerchantQuickCheck, type MerchantQuickCheckAnswers } from "@/lib/quick-check/merchant";
import { runFinancingQuickCheck, type FinancingQuickCheckAnswers } from "@/lib/quick-check/financing";
import { runCorporateQuickCheck, type CorporateQuickCheckAnswers } from "@/lib/quick-check/legal-entity-bank";
import { runCorrespondentQuickCheck, type CorrespondentQuickCheckAnswers } from "@/lib/quick-check/correspondent";

/**
 * G02 / PB01 — Public Quick Check aggregate contract.
 * Returns only approved aggregate potential-solution counts by institution type
 * and a separate aggregate location list. Never returns provider IDs/names/logos.
 */

type Body = {
  route?: string;
  answers?: Record<string, unknown>;
};

const RATE = new Map<string, { count: number; resetAt: number }>();

function rateLimit(ip: string): boolean {
  const now = Date.now();
  const row = RATE.get(ip);
  if (!row || row.resetAt < now) {
    RATE.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (row.count >= 30) return false;
  row.count += 1;
  return true;
}

const ALLOWED_KEYS = new Set([
  // CR00 correspondent Quick Check
  "category",
  "authorisationJurisdiction",
  "status",
  "accountScope",
  "clientTypes",
  "regions",
  "residence",
  "nationalities",
  "taxResidences",
  "currencies",
  "multicurrency",
  "placement",
  "placementBand",
  "services",
  "wealth",
  "industries",
  "jurisdiction",
  "entityType",
  "accounts",
  "virtualIbans",
  "baas",
  "scopeTypes",
  "scopeCountries",
  // MC01 merchant acquiring Quick Check
  "licenceStatus",
  "licenceJurisdiction",
  "channels",
  "methods",
  "localCurrencies",
  "markets",
  "volumeBand",
  // FN00 financing Quick Check
  "purpose",
  "amount",
  "currency",
  "structures",
]);

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x)).slice(0, 80) : [];
}

const PRELIMINARY_NOTICE =
  "These are preliminary results. The full assessment may show fewer options, including none.";

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "anon";
    if (!rateLimit(ip)) {
      return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
    }

    const body = (await request.json()) as Body;
    const route = String(body.route ?? "private");
    // answers validated narrowly — only allow known keys (no free-form injection surface to matching dump)
    const answers = body.answers ?? {};
    for (const key of Object.keys(answers)) {
      if (!ALLOWED_KEYS.has(key)) {
        return NextResponse.json({ error: "Unsupported Quick Check field." }, { status: 400 });
      }
    }

    const db = getDb();
    const providers = await db
      .select({
        id: schema.providers.id,
        code: schema.providers.code,
        legalName: schema.providers.legalName,
        country: schema.providers.country,
        approved: schema.providers.approved,
        agreementSigned: schema.providers.agreementSigned,
        active: schema.providers.active,
      })
      .from(schema.providers)
      .where(and(eq(schema.providers.active, true), eq(schema.providers.approved, true)));

    let aggregate;
    if (route === "private" || route === "individual") {
      const a: PrivateQuickCheckAnswers = {
        residence: String(answers.residence ?? ""),
        nationalities: strList(answers.nationalities),
        taxResidences: strList(answers.taxResidences),
        currencies: strList(answers.currencies),
        multicurrency: answers.multicurrency === true,
        placementBand: String(answers.placementBand ?? ""),
        services: strList(answers.services),
        wealth: String(answers.wealth ?? ""),
        scopeTypes: strList(answers.scopeTypes),
        scopeCountries: strList(answers.scopeCountries),
      };
      aggregate = runPrivateQuickCheck(a, providers);
    } else if (route === "corporate" || route === "bank") {
      // CB00: same typed record and matching predicates as the full corporate assessment; aggregate only.
      const a: CorporateQuickCheckAnswers = {
        entityType: String(answers.entityType ?? ""),
        jurisdiction: String(answers.jurisdiction ?? ""),
        industries: strList(answers.industries),
        currencies: strList(answers.currencies),
        multicurrency: answers.multicurrency === true,
        accounts: strList(answers.accounts),
        virtualIbans: answers.virtualIbans === true,
        baas: answers.baas === true,
        scopeTypes: strList(answers.scopeTypes),
        scopeCountries: strList(answers.scopeCountries),
      };
      aggregate = runCorporateQuickCheck(a, providers);
    } else if (route === "merchant") {
      // MC01: same answer schema and matching predicates as the full merchant assessment; aggregate only.
      const channels = (answers.channels ?? {}) as { online?: unknown; pos?: unknown };
      const markets = Array.isArray(answers.markets) ? (answers.markets as Array<Record<string, unknown>>) : [];
      const a: MerchantQuickCheckAnswers = {
        jurisdiction: String(answers.jurisdiction ?? ""),
        entityType: String(answers.entityType ?? ""),
        industries: strList(answers.industries),
        licenceStatus: String(answers.licenceStatus ?? ""),
        licenceJurisdiction: String(answers.licenceJurisdiction ?? ""),
        channels: { online: channels.online === true, pos: channels.pos === true },
        methods: strList(answers.methods),
        localCurrencies: strList(answers.localCurrencies),
        markets: markets.slice(0, 40).map((m) => ({ kind: String(m.kind ?? ""), name: String(m.name ?? "") })),
        volumeBand: String(answers.volumeBand ?? ""),
        scopeTypes: strList(answers.scopeTypes),
        scopeCountries: strList(answers.scopeCountries),
      };
      aggregate = runMerchantQuickCheck(a, providers);
    } else if (route === "financing") {
      // FN00: same answer schema and matching predicates as the full financing assessment; aggregate only.
      const amount = Number(answers.amount);
      const a: FinancingQuickCheckAnswers = {
        jurisdiction: String(answers.jurisdiction ?? ""),
        entityType: String(answers.entityType ?? ""),
        industries: strList(answers.industries),
        purpose: String(answers.purpose ?? ""),
        amount: Number.isFinite(amount) && amount > 0 ? amount : null,
        currency: String(answers.currency ?? "").toUpperCase().slice(0, 3),
        structures: strList(answers.structures),
        scopeTypes: strList(answers.scopeTypes),
        scopeCountries: strList(answers.scopeCountries),
      };
      aggregate = runFinancingQuickCheck(a, providers);
    } else if (route === "correspondent" || route === "institution") {
      // CR00: same answer schema and matching predicates as the full correspondent assessment; aggregate only.
      const a: CorrespondentQuickCheckAnswers = {
        category: String(answers.category ?? ""),
        jurisdiction: String(answers.jurisdiction ?? ""),
        authorisationJurisdiction: String(answers.authorisationJurisdiction ?? ""),
        status: String(answers.status ?? ""),
        accountScope: String(answers.accountScope ?? ""),
        clientTypes: strList(answers.clientTypes),
        regions: strList(answers.regions),
        currencies: strList(answers.currencies),
        multicurrency: answers.multicurrency === true,
        scopeTypes: strList(answers.scopeTypes),
        scopeCountries: strList(answers.scopeCountries),
      };
      aggregate = runCorrespondentQuickCheck(a, providers);
    } else {
      // Other routes keep the original coarse aggregate until their Quick Check predicates bind.
      const byCountry = new Map<string, number>();
      for (const p of providers) byCountry.set(p.country, (byCountry.get(p.country) ?? 0) + 1);
      const total = providers.length;
      aggregate = {
        noOptions: total === 0,
        byInstitutionType: { bank: total > 0 && total < 3 ? ("suppressed" as const) : total },
        locations:
          total < 3
            ? []
            : [...byCountry.entries()].filter(([, n]) => n >= 3).map(([country, count]) => ({ country, count })),
        locationsByType: {} as Record<string, Array<{ country: string; count: number }>>,
      };
    }

    return NextResponse.json({
      preliminary: true,
      notice: PRELIMINARY_NOTICE,
      fees: feeSummaryCopy(),
      renewalDays: RENEWAL_DAYS,
      maxIntroductionOpportunities: 3,
      noOptions: aggregate.noOptions,
      aggregates: {
        byInstitutionType: aggregate.byInstitutionType,
        locations: aggregate.locations,
        locationsByType: aggregate.locationsByType,
      },
      // Explicitly never include: providerIds, names, logos, contacts, rules, per-provider reasons.
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
