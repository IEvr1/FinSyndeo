import { describe, expect, it } from "vitest";
import { priceBasket, type AllowanceState } from "@/lib/commercial/introduction-fees";
import { buildTypedData } from "@/lib/questionnaire/buildTypedData";
import { getQuestionnaireFlow } from "@/lib/questionnaire/flows";
import {
  PB_MIN_PLACEMENT_EUR,
  amountBandLabel,
  amountInPlacementBand,
  currKey,
  currLevelKey,
  inAmountKey,
  inCountKey,
  inPurposeKey,
  inStateKey,
  outStateKey,
  placementBandById,
  placementBandForAmount,
  svcKey,
  wealthKey,
} from "@/lib/questionnaire/private-banking-config";
import { addTaxResidence, normaliseInstitutionKey, parseFxRows } from "@/lib/questionnaire/pb-helpers";
import type { CountryPickers, QuestionnaireValues } from "@/lib/questionnaire/types";
import { validatePrivateBankingFields } from "@/lib/questionnaire/validate-private-banking";
import { quickCheckPlacementEur, runPrivateQuickCheck } from "@/lib/quick-check/private-banking";
import {
  applyExclusionLock,
  exclusionEntriesFromTyped,
  getExclusionLock,
  lockExclusions,
  providerExcluded,
} from "@/lib/services/exclusions";
import { decidePbClearance, PB_MESSAGES } from "@/lib/services/pb-screening";

const fresh: AllowanceState = { slots: [], freeNonBankAvailable: true };
const HEALTHY = {
  un_consolidated: { status: "retrieved", version: "v1" },
  eu_sanctions: { status: "retrieved", version: "v1" },
  ofac_sdn: { status: "retrieved", version: "v1" },
  uk_sanctions: { status: "retrieved", version: "v1" },
};

function baseValues(): { values: QuestionnaireValues; pickers: CountryPickers } {
  return {
    values: {
      applicant: "individual",
      "pb-who": "self",
      "pb-contact-name": "Ada Lovelace",
      "pb-contact-email": "ada@example.com",
      "pb-privacy-ack": true,
      "pb-name": "Ada",
      "pb-surname": "O'Brien-Lovelace",
      "pb-dob": "1985-05-05",
      "pb-email": "ada@example.com",
      "pb-residence": "Cyprus",
      "pb-transfer": "300000",
      "pb-placement-band": "250k_500k",
      [currKey("EUR")]: true,
      [currKey("GBP")]: true,
      "pb-curr-multi": true,
      "pb-occupation": "Investor",
      [wealthKey("investments")]: true,
      "pb-fund-method": "bank_transfer",
      "pb-own-funds": "Yes",
      [inStateKey("EUR")]: "none",
      [outStateKey("EUR")]: "unknown",
      [inStateKey("GBP")]: "none",
      [outStateKey("GBP")]: "none",
      "pb-cx": "No",
      "pb-fx": "No",
    },
    pickers: {
      "pb-nationality": ["Cyprus", "Greece"],
      "pb-tax": ["Cyprus"],
    },
  };
}

describe("PB01 placement bands", () => {
  it("applies the 50,000 minimum and 250,000 / 500,000 boundaries", () => {
    expect(PB_MIN_PLACEMENT_EUR).toBe(50_000);
    expect(placementBandForAmount(49_999)).toBeNull();
    expect(placementBandForAmount(50_000)?.id).toBe("50k_250k");
    expect(placementBandForAmount(249_999.99)?.id).toBe("50k_250k");
    expect(placementBandForAmount(250_000)?.id).toBe("250k_500k");
    expect(placementBandForAmount(500_000)?.id).toBe("250k_500k");
    expect(placementBandForAmount(500_001)?.id).toBe("500k_1m");
    expect(placementBandForAmount(5_000_001)?.id).toBe("5m_plus");
  });

  it("treats Not yet known as unresolved and overlapping bands optimistically", () => {
    expect(quickCheckPlacementEur("unknown")).toBeNull();
    expect(quickCheckPlacementEur("250k_500k")).toBe(500_000);
    expect(quickCheckPlacementEur("50k_250k")).toBe(249_999);
    expect(amountInPlacementBand(300_000, placementBandById("250k_500k")!)).toBe(true);
    expect(amountInPlacementBand(250_000, placementBandById("50k_250k")!)).toBe(false);
  });

  it("keeps a second tax residence when the shortcut adds one country", () => {
    expect(addTaxResidence(["Greece"], "Cyprus")).toEqual(["Cyprus", "Greece"]);
  });

  it("quick check returns aggregates only and suppresses small groups", () => {
    const providers = Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`,
      code: `code${i}`,
      legalName: `Example Bank ${i}`,
      country: "Cyprus",
      approved: true,
      agreementSigned: true,
      active: true,
    }));
    const out = runPrivateQuickCheck(
      {
        residence: "Cyprus",
        nationalities: ["Cyprus"],
        taxResidences: ["Cyprus"],
        currencies: ["EUR"],
        placementBand: "250k_500k",
        services: [],
        wealth: "employment",
      },
      providers
    );
    const json = JSON.stringify(out);
    expect(json).not.toMatch(/Example Bank|code\d|"p\d"/);
    expect(out.noOptions).toBe(false);
  });
});

describe("PB02 authority gate (client side)", () => {
  it("representative declaration alone does not pass step 24", () => {
    const { values, pickers } = baseValues();
    values["pb-who"] = "representative";
    values["pb-rep-capacity"] = "Lawyer";
    values["pb-client-name"] = "Client Person";
    values["pb-client-email"] = "client@example.com";
    values["pb-authority-status"] = "pending";
    expect(validatePrivateBankingFields(24, values, pickers)?.fields["pb-authority"]).toBeTruthy();
    values["pb-authority-status"] = "accepted";
    expect(validatePrivateBankingFields(24, values, pickers)).toBeNull();
  });

  it("keeps client and representative emails distinct", () => {
    const { values, pickers } = baseValues();
    values["pb-who"] = "representative";
    values["pb-rep-capacity"] = "Lawyer";
    values["pb-client-name"] = "Client Person";
    values["pb-client-email"] = "ADA@example.com";
    values["pb-authority-status"] = "accepted";
    expect(validatePrivateBankingFields(24, values, pickers)?.fields["pb-client-email"]).toBeTruthy();
  });
});

describe("PB03 personal details", () => {
  it("accepts accents, apostrophes and hyphens; rejects future birth dates", () => {
    const { values, pickers } = baseValues();
    values["pb-name"] = "Zoë";
    expect(validatePrivateBankingFields(20, values, pickers)).toBeNull();
    values["pb-dob"] = "2999-01-01";
    expect(validatePrivateBankingFields(20, values, pickers)?.fields["pb-dob"]).toBeTruthy();
  });
});

describe("PB04 banking needs", () => {
  it("blocks placement below EUR 50,000", () => {
    const { values, pickers } = baseValues();
    values["pb-transfer"] = "49999";
    values["pb-placement-band"] = "";
    expect(validatePrivateBankingFields(21, values, pickers)?.fields["pb-transfer"]).toMatch(/50,000/);
  });

  it("requires an actual currency and two for Multicurrency; CHF works via Other", () => {
    const { values, pickers } = baseValues();
    values[currKey("EUR")] = false;
    values[currKey("GBP")] = false;
    expect(validatePrivateBankingFields(21, values, pickers)?.fields["pb-currencies"]).toBeTruthy();
    values[currKey("EUR")] = true;
    expect(validatePrivateBankingFields(21, values, pickers)?.fields["pb-currencies"]).toMatch(/at least two/);
    pickers["pb-curr-other"] = ["CHF"];
    expect(validatePrivateBankingFields(21, values, pickers)).toBeNull();
  });

  it("does not ask for or output liquid assets", () => {
    const { values, pickers } = baseValues();
    values["pb-assets"] = "€1 million to €5 million";
    const typed = buildTypedData(values, pickers) as { requirements: { private: Record<string, unknown> } };
    expect(typed.requirements.private.assets).toBeNull();
    expect(validatePrivateBankingFields(21, values, pickers)).toBeNull();
  });

  it("lists actual currency codes and keeps placement and investment separate", () => {
    const { values, pickers } = baseValues();
    pickers["pb-curr-other"] = ["CHF"];
    values["pb-investment"] = "120000";
    const typed = buildTypedData(values, pickers) as {
      requirements: { private: { currencies: Array<{ value: string }>; placement: number; investment: number; multicurrency: { requested: boolean } } };
    };
    const p = typed.requirements.private;
    expect(p.currencies.map((c) => c.value).sort()).toEqual(["CHF", "EUR", "GBP"]);
    expect(p.multicurrency.requested).toBe(true);
    expect(p.placement).toBe(300000);
    expect(p.investment).toBe(120000);
  });
});

describe("PB05 funding and activity", () => {
  it("proceeds with a third party and no sender name", () => {
    const { values, pickers } = baseValues();
    values["pb-own-funds"] = "No";
    values["pb-third-party-relationship"] = "Employer";
    values["pb-third-party-reason"] = "Salary";
    expect(validatePrivateBankingFields(23, values, pickers)).toBeNull();
  });

  it("requires platform name only for exchange crypto funding", () => {
    const { values, pickers } = baseValues();
    values["pb-fund-method"] = "crypto_wallet";
    values["pb-crypto-origin"] = "self_custody";
    values["pb-crypto-conversion"] = "unknown";
    expect(validatePrivateBankingFields(23, values, pickers)).toBeNull();
    values["pb-crypto-origin"] = "exchange";
    expect(validatePrivateBankingFields(23, values, pickers)?.fields["pb-crypto-platform"]).toBeTruthy();
  });

  it("validates expected activity per currency and keeps zero and unknown distinct", () => {
    const { values, pickers } = baseValues();
    values[inStateKey("GBP")] = "expected";
    expect(validatePrivateBankingFields(23, values, pickers)?.fields[inCountKey("GBP")]).toBeTruthy();
    values[inCountKey("GBP")] = "1-10";
    values[inAmountKey("GBP")] = "0-50k";
    values[inPurposeKey("employment")] = true;
    pickers["pb-incoming"] = ["Greece"];
    expect(validatePrivateBankingFields(23, values, pickers)).toBeNull();
    const typed = buildTypedData(values, pickers) as {
      requirements: { private: { monthlyByCurrency: Array<{ currency: string; incoming: { state: string }; outgoing: { state: string } }> } };
    };
    const eur = typed.requirements.private.monthlyByCurrency.find((m) => m.currency === "EUR")!;
    expect(eur.incoming.state).toBe("none");
    expect(eur.outgoing.state).toBe("unknown");
  });

  it("labels amount bands in the selected currency", () => {
    expect(amountBandLabel("50k-200k", "GBP")).toContain("£50,000");
    expect(amountBandLabel("0-50k", "EUR")).toMatch(/^Up to €50,000/);
  });
});

describe("PB06 FX and crypto", () => {
  it("asks FX only for multiple currencies or Multicurrency, crypto always", () => {
    const { values, pickers } = baseValues();
    values["pb-fx"] = "";
    expect(validatePrivateBankingFields(25, values, pickers)?.fields["pb-fx"]).toBeTruthy();
    // Single currency, no multicurrency: FX hidden, no hidden-field error.
    values[currKey("GBP")] = false;
    values["pb-curr-multi"] = false;
    expect(validatePrivateBankingFields(25, values, pickers)).toBeNull();
    values["pb-cx"] = "";
    expect(validatePrivateBankingFields(25, values, pickers)?.fields["pb-cx"]).toBeTruthy();
  });

  it("requires source and target to differ and positive volume", () => {
    const { values, pickers } = baseValues();
    values["pb-fx"] = "Yes";
    values["pb-fx-rows"] = JSON.stringify([{ source: "EUR", target: "EUR", volume: "0", count: "" }]);
    const result = validatePrivateBankingFields(25, values, pickers)!;
    expect(result.fields["pb-fx-target:0"]).toMatch(/differ/);
    expect(result.fields["pb-fx-volume:0"]).toBeTruthy();
    values["pb-fx-rows"] = JSON.stringify([{ source: "EUR", target: "GBP", volume: "1000", count: "1-10" }]);
    values["pb-fx-reason-personal_expenses"] = true;
    values["pb-fx-reason:personal_expenses"] = true;
    expect(parseFxRows(values)).toHaveLength(1);
    expect(validatePrivateBankingFields(25, values, pickers)).toBeNull();
  });
});

describe("PB07 exclusions", () => {
  it("locks on first check and ignores later edits", () => {
    const first = { exclusions: ["Alpha Bank"] };
    const locked = lockExclusions(first);
    expect(getExclusionLock(locked)?.entries).toEqual(["Alpha Bank"]);
    const edited = applyExclusionLock(locked, { exclusions: ["Beta Bank"] });
    expect(exclusionEntriesFromTyped(edited)).toEqual(["Alpha Bank"]);
    const draft = applyExclusionLock(locked, {
      wizardDraft: { version: 1, page: 40, values: {}, pickers: { "pb-exclusions": ["Gamma"] } },
    }) as { wizardDraft: { pickers: Record<string, string[]> } };
    expect(draft.wizardDraft.pickers["pb-exclusions"]).toEqual(["Alpha Bank"]);
    expect(lockExclusions(locked)).toBe(locked); // idempotent
  });

  it("resolves names, websites and aliases without exposing which provider matched", () => {
    expect(normaliseInstitutionKey("https://www.alphabank.com/home")).toBe("alphabank");
    expect(normaliseInstitutionKey("Alpha Bank plc")).toBe("alpha");
    expect(providerExcluded(["Alpha Bank plc"], { legalName: "Alpha Bank Public Company Ltd", code: "alpha" })).toBe(true);
    expect(providerExcluded(["alphabank.com"], { legalName: "Alpha Bank", code: "x" })).toBe(true);
    expect(providerExcluded(["Gamma"], { legalName: "Alpha Bank", code: "alpha" })).toBe(false);
  });
});

describe("PB08 screening path (not the corporate gate)", () => {
  const typed = {
    applicant: {
      personal: {
        name: "Ada",
        surname: "Lovelace",
        dateOfBirth: "1985-05-05",
        nationalities: ["Cyprus"],
        residence: "Cyprus",
        taxResidence: ["Cyprus"],
      },
    },
    requirements: { private: { thirdPartyFunding: null } },
  };

  it("opens low-risk cases immediately when required sources are healthy", async () => {
    const c = await decidePbClearance(typed, HEALTHY);
    expect(c.state).toBe("cleared");
    expect(c.evidence.policyVersion).toBeTruthy();
  });

  it("required-source outage prevents automatic clearance", async () => {
    const c = await decidePbClearance(typed, {});
    expect(c.state).toBe("under_review");
    expect(c.message).toBe(PB_MESSAGES.under_review);
  });

  it("missing facts prompt targeted correction", async () => {
    const c = await decidePbClearance({ applicant: { personal: { name: "Ada" } } }, HEALTHY);
    expect(c.state).toBe("more_info");
    expect(c.message).toBe("More information needed");
    expect(c.missing).toContain("date of birth");
  });
});

describe("PB10 basket pricing", () => {
  const total = (items: Array<"bank" | "non_bank">) => priceBasket(items, fresh).totalMinor;
  it("free-only", () => expect(total(["non_bank"])).toBe(0));
  it("bank-first leaves the free non-bank entitlement", () => {
    const r = priceBasket(["bank", "non_bank"], fresh);
    expect(r.lines.map((l) => l.amountMinor)).toEqual([25000, 0]);
  });
  it("three non-banks cost 100", () => expect(total(["non_bank", "non_bank", "non_bank"])).toBe(10000));
  it("one bank and two non-banks cost 300 regardless of order", () => {
    expect(total(["bank", "non_bank", "non_bank"])).toBe(30000);
    expect(total(["non_bank", "non_bank", "bank"])).toBe(30000);
  });
});

describe("PB flow wiring", () => {
  it("runs Quick Check, contact, personal details, then FX/crypto before review", () => {
    expect(getQuestionnaireFlow({ applicant: "individual" })).toEqual([0, 1, 19, 24, 20, 21, 22, 23, 25, 40]);
  });

  it("builds the typed record without liquid assets and with the representative separate", () => {
    const { values, pickers } = baseValues();
    values["pb-who"] = "representative";
    values["pb-rep-capacity"] = "Lawyer";
    values["pb-client-name"] = "Client Person";
    values["pb-client-email"] = "client@example.com";
    values[svcKey("fx")] = true;
    values[currLevelKey("EUR")] = "required";
    const typed = buildTypedData(values, pickers) as {
      representative: { clientEmail: string } | null;
      context: { contact: { email: string } };
      applicant: { personal: { email: string } };
    };
    expect(typed.representative?.clientEmail).toBe("client@example.com");
    expect(typed.context.contact.email).toBe("ada@example.com");
  });
});
