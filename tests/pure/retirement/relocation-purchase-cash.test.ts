/** A relocation's large purchases' cash in the FI projection (relocation-purchase-cash.ts). */
import { describe, expect, it } from "vitest";
import { precomputePurchases } from "@/lib/pure/retirement/relocation";
import type { LargePurchaseLeftOut } from "@/lib/config/relocation-reasons";
import {
  purchaseCash,
  purchaseImpactByYear,
} from "@/lib/pure/retirement/relocation-purchase-cash";

const purchases = [
  // 2030: a $60,000 house, 20% down ($12,000), and a car's $8,000 cash: $20,000 out.
  {
    name: "House",
    purchaseYear: 2030,
    purchasePrice: 60000,
    downPaymentPercent: 0.2,
    loanRate: 0.06,
    loanTermYears: 30,
  },
  { name: "Car", purchaseYear: 2030, purchasePrice: 8000 },
  // 2032: a $100,000 condo paid from a $130,000 sale: $30,000 in.
  {
    name: "Condo",
    purchaseYear: 2032,
    purchasePrice: 100000,
    saleProceeds: 130000,
  },
  // 2028: before the run's first year, so left out.
  { name: "Old", purchaseYear: 2028, purchasePrice: 5000 },
  // 2040, a retirement year: a $40,000 boat and a $25,000 downsizing gain.
  { name: "Boat", purchaseYear: 2040, purchasePrice: 40000 },
  {
    name: "Cabin",
    purchaseYear: 2041,
    purchasePrice: 75000,
    saleProceeds: 100000,
  },
  // 2070: past the projection's last year.
  { name: "Hut", purchaseYear: 2070, purchasePrice: 500 },
];
const run = { retirementYear: 2040, projectionEndYear: 2065 };
const leftOut = (
  names: string[],
  year: number,
  net: number,
  why: LargePurchaseLeftOut,
) => ({ kind: "large-purchase-left-out", names, year, net, why });

describe("purchaseCash", () => {
  const saved = [{ year: 2031, contributionRate: 0.1 }];
  const cash = purchaseCash(purchases, run);
  const flows = cash.from(2029, saved);

  it("a working year's net outlay is a one-time expense, named by its purchases", () => {
    expect(flows.oneTimeExpenses).toEqual([
      { year: 2030, amount: 20000, label: "House, Car" },
    ]);
  });

  it("a working year's net gain is a lump sum into retirement money, among the saved overrides by year", () => {
    expect(flows.accumulationOverrides.map((o) => o.year)).toEqual([
      2031, 2032,
    ]);
    expect(flows.accumulationOverrides[1]!.lumpSums).toEqual([
      expect.objectContaining({
        amount: 30000,
        targetParentCategory: "Retirement",
        label: "Condo",
      }),
    ]);
  });

  it("a year whose sale pays its outlay exactly moves nothing", () => {
    const even = purchaseCash(
      [
        {
          name: "Swap",
          purchaseYear: 2030,
          purchasePrice: 9000,
          saleProceeds: 9000,
        },
      ],
      run,
    );
    expect(even.from(2029, [])).toEqual({
      oneTimeExpenses: [],
      accumulationOverrides: [],
    });
    expect(even.leftOut(2029)).toEqual([]);
  });

  it("a retirement year's or a later year's cash is left out, either way, with a reason", () => {
    expect(cash.leftOut(2029)).toEqual([
      leftOut(["Boat"], 2040, -40000, "retirementYear"),
      leftOut(["Cabin"], 2041, 25000, "retirementYear"),
      leftOut(["Hut"], 2070, -500, "retirementYear"),
    ]);
  });

  it("a working year past the projection's last year is named as that", () => {
    const short = purchaseCash(purchases, {
      retirementYear: 2080,
      projectionEndYear: 2065,
    });
    expect(short.leftOut(2069)).toEqual([
      leftOut(["Hut"], 2070, -500, "outsideProjection"),
    ]);
  });

  it("names every purchase of a left-out year", () => {
    const two = purchaseCash(
      [
        { name: "Boat", purchaseYear: 2040, purchasePrice: 1000 },
        { name: "Dock", purchaseYear: 2040, purchasePrice: 500 },
      ],
      run,
    );
    expect(two.leftOut(2029)).toEqual([
      leftOut(["Boat", "Dock"], 2040, -1500, "retirementYear"),
    ]);
  });
});

it("purchaseImpactByYear nets each purchase year as the analysis card does", () => {
  expect(purchaseImpactByYear(precomputePurchases(purchases))).toEqual(
    new Map([
      [2030, -20000],
      [2032, 30000],
      [2028, -5000],
      [2040, -40000],
      [2041, 25000],
      [2070, -500],
    ]),
  );
});
