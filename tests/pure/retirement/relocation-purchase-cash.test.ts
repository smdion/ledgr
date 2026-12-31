/** A relocation's large purchases' money in the FI projection (relocation-purchase-cash.ts). */
import { describe, expect, it } from "vitest";
import { precomputePurchases } from "@/lib/pure/retirement/relocation";
import {
  purchaseCash,
  purchaseImpactByYear,
} from "@/lib/pure/retirement/relocation-purchase-cash";

const purchases = [
  // 2030: a $60,000 house, 20% down ($12,000), and a car's $8,000 cash: $20,000 out. The loan:
  // $48,000 at 6% ÷ 12 over 360 months is $287.78 a month, $3,453.36 a year, 2030 to 2059.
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
const run = {
  inflationRate: 0,
  asOfDate: new Date(2029, 0, 1),
  withdrawalsStartYear: 2040,
  projectionEndYear: 2065,
};
const leftOut = (names: string[], year: number, net: number) => ({
  kind: "large-purchase-left-out",
  names,
  year,
  net,
});

describe("purchaseCash", () => {
  const saved = [{ year: 2031, contributionRate: 0.1 }];
  const cash = purchaseCash(purchases, run);
  const flows = cash.from(2029, saved);
  const expenseIn = (year: number) =>
    flows.oneTimeExpenses!.filter((e) => e.year === year);

  it("a working year's net outlay is a one-time expense, its loan payments left to the budget", () => {
    expect(flows.oneTimeExpenses!.filter((e) => e.year < 2040)).toEqual([
      { year: 2030, amount: 20000, label: "House, Car" },
    ]);
  });

  it("a year's net gain is a lump sum into retirement money, among the saved overrides by year", () => {
    expect(flows.accumulationOverrides.map((o) => o.year)).toEqual([
      2031, 2032, 2041,
    ]);
    expect(flows.accumulationOverrides[1]!.lumpSums).toEqual([
      expect.objectContaining({
        amount: 30000,
        targetParentCategory: "Retirement",
        label: "Condo",
      }),
    ]);
  });

  it("a retirement year's purchase is charged with the payments of a loan taken while working", () => {
    // 40,000 + 3,453.36.
    expect(expenseIn(2040)).toEqual([
      { year: 2040, amount: 43453.36, label: "House, Boat" },
    ]);
  });

  it("a retirement year's sale pays that year's loan payments before its gain goes in", () => {
    // 100,000 − 75,000 − 3,453.36.
    expect(expenseIn(2041)).toEqual([]);
    expect(flows.accumulationOverrides[2]!.lumpSums).toEqual([
      expect.objectContaining({ amount: 21546.64, label: "House, Cabin" }),
    ]);
  });

  it("the loan's payments are charged each retirement year through its last, and none after", () => {
    const payments = flows.oneTimeExpenses!.filter((e) => e.year > 2041);
    expect(payments.map((e) => e.year)).toEqual(
      Array.from({ length: 18 }, (_, i) => 2042 + i),
    );
    expect(new Set(payments.map((e) => e.amount))).toEqual(new Set([3453.36]));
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

  it("only a purchase past the projection's last year is left out, with a reason", () => {
    expect(cash.leftOut(2029)).toEqual([leftOut(["Hut"], 2070, -500)]);
  });

  it("names every purchase of a left-out year", () => {
    const two = purchaseCash(
      [
        { name: "Boat", purchaseYear: 2070, purchasePrice: 1000 },
        { name: "Dock", purchaseYear: 2070, purchasePrice: 500 },
      ],
      run,
    );
    expect(two.leftOut(2029)).toEqual([leftOut(["Boat", "Dock"], 2070, -1500)]);
  });
});

describe("purchaseCash, a retirement year's loan payments and upkeep", () => {
  // Bought in 2024 with nothing down: $72,000 over 10 years at 0% is $600 a month through 2033,
  // and $100 a month of upkeep that never ends.
  const van = [
    {
      name: "Van",
      purchaseYear: 2024,
      purchasePrice: 72000,
      downPaymentPercent: 0,
      loanRate: 0,
      loanTermYears: 10,
      ongoingMonthlyCost: 100,
    },
  ];
  const amounts = (dates: {
    asOfDate: Date;
    withdrawalsStartYear: number;
    retirementYearWorkMonths?: Record<number, number>;
    inflationRate?: number;
  }) =>
    Object.fromEntries(
      purchaseCash(van, { inflationRate: 0, ...dates, projectionEndYear: 2034 })
        .from(dates.asOfDate.getFullYear(), [])
        .oneTimeExpenses!.map((e) => [e.year, e.amount]),
    );

  it("already retired: year 0 is charged for its months left, and upkeep outlasts the loan", () => {
    // 700 × 3 months left = 2,100; whole years 8,400; 2034 only the upkeep, 1,200.
    expect(
      amounts({ asOfDate: new Date(2026, 9, 7), withdrawalsStartYear: 2026 }),
    ).toEqual({
      2026: 2100,
      2027: 8400,
      2028: 8400,
      2029: 8400,
      2030: 8400,
      2031: 8400,
      2032: 8400,
      2033: 8400,
      2034: 1200,
    });
  });

  it("upkeep grows with inflation from year 0; the loan payments stay flat", () => {
    const charged = amounts({
      asOfDate: new Date(2030, 0, 1),
      withdrawalsStartYear: 2030,
      inflationRate: 0.1,
    });
    // 600 a month flat, and 100 grown at 10% a year: 100, 110, 121, 133.10, then the upkeep alone.
    expect(charged).toEqual({
      2030: 8400,
      2031: 8520,
      2032: 8652,
      2033: 8797.2,
      2034: 1756.92,
    });
  });

  it("a year retired partway is charged after its last earner's work months", () => {
    // The last earner works 9 months of 2032: 700 × 3 = 2,100.
    const charged = amounts({
      asOfDate: new Date(2026, 9, 7),
      withdrawalsStartYear: 2032,
      retirementYearWorkMonths: { 1: 6, 2: 9 },
    });
    expect(charged).toEqual({ 2032: 2100, 2033: 8400, 2034: 1200 });
  });

  it("a move after a purchase leaves it out completely, but keeps what was owned before the first year", () => {
    const financed = (name: string, purchaseYear: number) => ({
      ...van[0]!,
      name,
      purchaseYear,
      downPaymentPercent: 0.5,
    });
    // The van is owned already; the car is dated before the move and the boat in its year.
    // A half loan over 10 years at 0% is $300 a month, and $100 of upkeep: $4,800 a year.
    const { oneTimeExpenses } = purchaseCash(
      [...van, financed("Car", 2027), financed("Boat", 2033)],
      {
        inflationRate: 0,
        asOfDate: new Date(2026, 0, 1),
        withdrawalsStartYear: 2030,
        projectionEndYear: 2034,
      },
    ).from(2033, []);
    expect(oneTimeExpenses).toEqual([
      // The van's 8,400, and the boat's 36,000 down and 4,800.
      { year: 2033, amount: 49200, label: "Van, Boat" },
      // The van's loan is over: 1,200 and 4,800.
      { year: 2034, amount: 6000, label: "Van, Boat" },
    ]);
  });

  it("a retirement year worked to its end is charged nothing", () => {
    const charged = amounts({
      asOfDate: new Date(2026, 9, 7),
      withdrawalsStartYear: 2032,
      retirementYearWorkMonths: { 1: 12 },
    });
    expect(charged).toEqual({ 2033: 8400, 2034: 1200 });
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
