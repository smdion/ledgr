/** The bridge to penalty-free money — read from the engine's projection. */
import { describe, it, expect } from "vitest";
import { retirementBridge } from "@/lib/pure/retirement/retirement-bridge";
import { runDeflator } from "@/lib/pure/simulation/dollars";
import type { EngineYearProjection } from "@/lib/pure/engine/types/index";
import type { EligibilityReason } from "@/lib/config/eligibility-reason";

type Acct = {
  name: string;
  category: string;
  taxType: string;
  ownerName?: string;
  ownerPersonId?: number;
  parentCategory?: string;
  balance: number;
  withdrawal?: number;
  penaltyFreeAmount?: number;
  penaltyExposedAmount?: number;
  rothBasisUncertain?: boolean;
  reason?: EligibilityReason;
};

const acct = (
  o: Partial<Acct> & Pick<Acct, "name" | "category" | "taxType">,
): Acct => ({
  ownerName: "Pat",
  ownerPersonId: 1,
  parentCategory: "Retirement",
  balance: 0,
  withdrawal: 0,
  penaltyFreeAmount: 0,
  penaltyExposedAmount: 0,
  ...o,
});

/** An account in the engine's row shape: the draw fields under `draw`,
 *  Roth basis under `roth`. */
const asRow = ({
  withdrawal,
  penaltyFreeAmount,
  penaltyExposedAmount,
  rothBasisUncertain,
  reason,
  ...rest
}: Acct) => ({
  ...rest,
  draw: {
    withdrawal: withdrawal ?? 0,
    penaltyFreeAmount,
    penaltyExposedAmount,
    ...(reason ? { reason } : {}),
  },
  ...(rothBasisUncertain !== undefined
    ? { roth: { basisUncertain: rothBasisUncertain } }
    : {}),
});

const year = (
  y: number,
  age: number,
  accounts: Acct[],
  o: Record<string, unknown> = {},
): EngineYearProjection =>
  ({
    year: y,
    age,
    phase: "decumulation",
    afterTaxNeed: 60_000,
    ssIncome: 0,
    deliveredAfterTax: 60_000,
    unmetNeedMaterial: false,
    nonRetirementShortfall: 0,
    penaltyCost: 0,
    projectedExpenses: 60_000,
    budgetOnlyExpenses: 60_000,
    rothConversionAmount: 0,
    individualAccountBalances: accounts.map(asRow),
    ...o,
  }) as never;

const accum = { year: 2039, age: 54, phase: "accumulation" } as never;

/** The bridge with no inflation: every amount as the engine gives it. */
const bridgeOf = (rows: readonly EngineYearProjection[]) =>
  retirementBridge(rows, runDeflator(null));

describe("retirementBridge", () => {
  it("unknown without per-account eligibility (e.g. an older cached result)", () => {
    const unjudged = acct({
      name: "Taxable",
      category: "brokerage",
      taxType: "afterTax",
      balance: 900_000,
      penaltyFreeAmount: undefined,
      penaltyExposedAmount: undefined,
    });
    expect(bridgeOf([accum, year(2040, 55, [unjudged])])).toEqual({
      status: "unknown",
    });
    expect(bridgeOf([accum, year(2040, 55, [])])).toEqual({
      status: "unknown",
    });
  });

  it("nothing locked at the start: no bridge", () => {
    expect(
      bridgeOf([
        accum,
        year(2040, 55, [
          acct({
            name: "Taxable",
            category: "brokerage",
            taxType: "afterTax",
            balance: 900_000,
            penaltyFreeAmount: 900_000,
          }),
        ]),
      ]),
    ).toEqual({ status: "nothingLocked", year: 2040, age: 55 });
  });

  const brokerage = (free: number, w = 0) =>
    acct({
      name: "Taxable",
      category: "brokerage",
      taxType: "afterTax",
      balance: free,
      penaltyFreeAmount: free,
      withdrawal: w,
    });
  const ira = (exposed: number, free = 0) =>
    acct({
      name: "Roth IRA",
      category: "ira",
      taxType: "taxFree",
      balance: free + exposed,
      penaltyFreeAmount: free,
      penaltyExposedAmount: exposed,
    });
  const hsa = acct({
    name: "HSA",
    category: "hsa",
    taxType: "hsa",
    balance: 50_000,
    penaltyExposedAmount: 50_000,
  });
  const portfolio = acct({
    name: "Side brokerage",
    category: "brokerage",
    taxType: "afterTax",
    parentCategory: "Portfolio",
    balance: 99_000,
    penaltyFreeAmount: 99_000,
  });

  it("the bridge: years while money is locked, sources at the start, unlock year, tightest cushion", () => {
    const b = bridgeOf([
      accum,
      year(2040, 55, [
        brokerage(200_000, 60_000),
        ira(300_000, 40_000),
        hsa,
        portfolio,
      ]),
      year(2041, 56, [
        brokerage(150_000, 60_000),
        ira(320_000, 40_000),
        hsa,
        portfolio,
      ]),
      year(2042, 57, [
        brokerage(100_000, 60_000),
        ira(0, 400_000),
        hsa,
        portfolio,
      ]),
    ]);
    expect(b).toMatchObject({
      status: "bridge",
      firstYear: 2040,
      lastYear: 2041,
      startAge: 55,
      endAge: 56,
      // Portfolio savings and the HSA aren't counted as bridge money.
      sources: [
        { kind: "brokerage", amount: 200_000 },
        { kind: "roth", amount: 40_000 },
      ],
      hsa: 50_000,
      unlocks: [{ name: "Pat", year: 2042 }],
      cushion: { amount: 130_000, year: 2041 },
    });
    if (b.status === "bridge")
      expect(b.years.map((y) => [y.year, y.short, y.covered])).toEqual([
        [2040, false, 60_000],
        [2041, false, 60_000],
      ]);
  });

  it("only an HSA locked: no bridge, its money is set apart", () => {
    expect(bridgeOf([year(2041, 60, [brokerage(200_000), hsa])])).toEqual({
      status: "nothingLocked",
      year: 2041,
      age: 60,
    });
  });

  it("each year carries its own penalty: covered from open money, then from locked money", () => {
    const b = bridgeOf([
      year(2040, 55, [brokerage(60_000, 60_000), ira(300_000)]),
      year(2041, 56, [brokerage(0), ira(300_000)], { penaltyCost: 7_000 }),
      year(2042, 57, [brokerage(0), ira(230_000)], { penaltyCost: 7_500 }),
    ]);
    if (b.status !== "bridge") throw new Error(b.status);
    expect(b.years.map((y) => [y.short, y.cause, y.penalty])).toEqual([
      [false, null, 0],
      [false, null, 7_000],
      [false, null, 7_500],
    ]);
    expect(b.penaltyCost).toBe(14_500);
  });

  it("a short year says why; strategy cuts, penalties, conversions, unowned accounts are noted", () => {
    const b = bridgeOf([
      year(
        2040,
        55,
        [
          brokerage(10_000),
          ira(300_000),
          acct({
            name: "Old 401k",
            category: "401k",
            taxType: "preTax",
            ownerPersonId: undefined,
            ownerName: undefined,
            balance: 5_000,
            penaltyFreeAmount: 5_000,
          }),
        ],
        {
          unmetNeedMaterial: true,
          nonRetirementShortfall: 40_000,
          deliveredAfterTax: 20_000,
          budgetOnlyExpenses: 70_000,
          penaltyCost: 1_000,
          rothConversionAmount: 25_000,
        },
      ),
      year(2041, 56, [brokerage(0), ira(300_000)], {
        unmetNeedMaterial: true,
        deliveredAfterTax: 0,
      }),
    ]);
    if (b.status !== "bridge") throw new Error(b.status);
    expect(b.years.map((y) => [y.cause, y.covered])).toEqual([
      ["portfolioExcluded", 20_000],
      ["outOfMoney", 0],
    ]);
    expect(b).toMatchObject({
      strategyCut: 10_000,
      penaltyCost: 1_000,
      conversionsDuring: true,
      unownedAccounts: ["Old 401k"],
    });
  });

  it("an account whose owner isn't among the people is noted as unowned, as the engine runs it", () => {
    const b = bridgeOf([
      year(2040, 55, [
        brokerage(10_000),
        ira(300_000),
        acct({
          name: "Gone owner's IRA",
          category: "ira",
          taxType: "preTax",
          ownerPersonId: 9,
          ownerName: undefined,
          balance: 5_000,
          penaltyFreeAmount: 5_000,
          reason: { kind: "no_owner" },
        }),
      ]),
    ]);
    if (b.status !== "bridge") throw new Error(b.status);
    expect(b.unownedAccounts).toEqual(["Gone owner's IRA"]);
  });

  it("every amount is in today's dollars, and a part under $1 shows as none", () => {
    // 10% a year from a plan starting at the start of 2038: 2040's flows ÷ 1.21.
    const deflate = runDeflator({
      planStart: { year: 2038, yearShareLeft: 0 },
      annualInflation: 0.1,
    });
    const b = retirementBridge(
      [
        year(
          2040,
          55,
          [
            brokerage(121_000, 60_500),
            ira(300_000, 1),
            { ...hsa, balance: 60_500 },
          ],
          {
            afterTaxNeed: 121_000,
            deliveredAfterTax: 121_000,
            ssIncome: 12_100,
            budgetOnlyExpenses: 72_600,
            projectedExpenses: 60_500,
            penaltyCost: 0.605,
          },
        ),
      ],
      deflate,
    );
    if (b.status !== "bridge") throw new Error(b.status);
    expect(b.years[0]).toMatchObject({ year: 2040 });
    expect(b.years[0]!.need).toBeCloseTo(100_000, 6);
    expect(b.years[0]!.covered).toBeCloseTo(100_000, 6);
    expect(b.years[0]!.ssIncome).toBeCloseTo(10_000, 6);
    expect(b).toMatchObject({
      // Start-of-year money at the year before's closing prices: ÷ 1.1. The Roth's $1 reads $0.91.
      sources: [{ kind: "brokerage", amount: 110_000 }],
      // The HSA's closing balance in 2040: ÷ 1.21.
      hsa: 50_000,
      // $60,500 of brokerage and the Roth's $1 left after the draws: ÷ 1.21.
      cushion: { amount: 50_000.83, year: 2040 },
      strategyCut: 10_000,
      // $0.605 of penalties reads $0.50: under $1, none.
      penaltyCost: 0,
    });
    expect(b.years[0]!.penalty).toBe(0);
  });
});
