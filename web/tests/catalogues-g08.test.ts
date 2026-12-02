import { describe, expect, it } from "vitest";
import {
  INDUSTRY_CATALOGUE,
  resolveIndustryId,
  hasClientFundsTrigger,
  higherRiskIndustryIds,
} from "@/lib/catalogues/industries";
import { REGION_CATALOGUE, resolveRegionId, regionLabels } from "@/lib/catalogues/regions";
import {
  concreteCurrencyCodes,
  formatMoney,
  parseFormattedMoney,
  requiresActualCurrency,
} from "@/lib/catalogues/currencies";
import {
  feeForIntroduction,
  priceBasket,
  availableOpportunityCount,
  MAX_INTRODUCTION_OPPORTUNITIES,
} from "@/lib/commercial/introduction-fees";
import { assertPublicHttpUrl } from "@/lib/integrations/website-extract";

describe("G08 industry catalogue", () => {
  it("has no generic Other option", () => {
    expect(INDUSTRY_CATALOGUE.some((i) => /other/i.test(i.label))).toBe(false);
    expect(INDUSTRY_CATALOGUE.some((i) => i.id === "other")).toBe(false);
  });

  it("includes CBD, Arms, Fiduciary, remittance and maps legacy labels", () => {
    expect(INDUSTRY_CATALOGUE.find((i) => i.id === "cbd_products")).toBeTruthy();
    expect(INDUSTRY_CATALOGUE.find((i) => i.id === "arms_defence")).toBeTruthy();
    expect(INDUSTRY_CATALOGUE.find((i) => i.id === "fiduciary_corporate")).toBeTruthy();
    expect(INDUSTRY_CATALOGUE.find((i) => i.id === "money_transfer_remittance")).toBeTruthy();
    expect(resolveIndustryId("Forex brokerage & CFD dealing")).toBe("forex_cfd");
    expect(resolveIndustryId("Other")).toBeNull();
  });

  it("does not treat video games as client-funds trigger", () => {
    expect(hasClientFundsTrigger(["video_games_esports"])).toBe(false);
    expect(hasClientFundsTrigger(["forex_cfd", "video_games_esports"])).toBe(true);
    expect(higherRiskIndustryIds()).toContain("gambling_betting");
  });
});

describe("G08 regions", () => {
  it("exposes the eight agreed regions", () => {
    expect(REGION_CATALOGUE).toHaveLength(8);
    expect(regionLabels()).toContain("European Union");
    expect(regionLabels()).toContain("Latin America and Caribbean");
    expect(resolveRegionId("United Kingdom")).toBe("uk");
  });
});

describe("G01 currencies", () => {
  it("requires actual ISO codes and formats money", () => {
    expect(
      requiresActualCurrency({
        fiat: [],
        multicurrency: true,
        multicurrencyBalances: [],
        otherFiat: [],
      })
    ).toBe(false);
    expect(
      concreteCurrencyCodes({
        fiat: ["EUR"],
        multicurrency: true,
        multicurrencyBalances: ["GBP"],
        otherFiat: ["CHF"],
      })
    ).toEqual(expect.arrayContaining(["EUR", "GBP", "CHF"]));
    expect(formatMoney(50000, "EUR")).toMatch(/50/);
    expect(parseFormattedMoney("€50,000")).toBe(50000);
    expect(parseFormattedMoney("Unknown")).toBeNull();
  });
});

describe("G06 introduction fees", () => {
  it("prices bank-first and tools correctly", () => {
    const empty = { slots: [], freeNonBankAvailable: true };
    expect(feeForIntroduction("bank", empty).amountMinor).toBe(25000);
    expect(feeForIntroduction("bank", empty).consumesFreeNonBank).toBe(false);
    expect(feeForIntroduction("non_bank", empty).amountMinor).toBe(0);
    expect(feeForIntroduction("tools", empty).amountMinor).toBe(0);
    expect(feeForIntroduction("tools", empty).consumesFreeNonBank).toBe(false);

    const basket = priceBasket(["bank", "non_bank", "non_bank"], empty);
    expect(basket.totalMinor).toBe(25000 + 0 + 5000);
    expect(availableOpportunityCount(empty)).toBe(MAX_INTRODUCTION_OPPORTUNITIES);
  });
});

describe("G03 website URL safety", () => {
  it("blocks private and loopback destinations", () => {
    expect(() => assertPublicHttpUrl("http://127.0.0.1/")).toThrow();
    expect(() => assertPublicHttpUrl("http://169.254.169.254/latest")).toThrow();
    expect(() => assertPublicHttpUrl("https://example.com")).not.toThrow();
  });
});
