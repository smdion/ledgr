/**
 * RMD smoothing sizes a conversion against what the plan will draw in the first
 * RMD year, by the plan's own spending strategy. Household:
 * `two-person-household.ts` (Ann alone here, 70 in 2026, so her first RMD is in
 * 2029, three years on), retired, 0% returns unless a case says otherwise.
 */
import { describe, expect, it, vi } from "vitest";

type Call = { year: number; need: number; later: number[] };
const calls = vi.hoisted(() => [] as Call[]);
vi.mock("@/lib/pure/engine/projection-year-handlers/later-need", async (o) => {
  const actual =
    await o<
      typeof import("@/lib/pure/engine/projection-year-handlers/later-need")
    >();
  return {
    laterYearsOf: (...args: Parameters<typeof actual.laterYearsOf>) => {
      const [, , thisYear, { targetWithdrawal }] = args;
      const laterYears = actual.laterYearsOf(...args);
      // Asked out of order, as a couple with two RMD years can ask.
      const [third, first, second] = [3, 1, 2].map(laterYears.needIn);
      calls.push({
        year: thisYear.year,
        need: targetWithdrawal / thisYear.setup.spendingShare,
        later: [first!, second!, third!],
      });
      return laterYears;
    },
  };
});

import { calculateProjection } from "@/lib/pure/engine";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import type { LumpSum } from "@/lib/pure/engine/types/year-overrides";
import { onePerson } from "../../../fixtures/engine-people";
import { shippedTaxTables } from "../../../helpers/tax-data";
import { acct, household } from "../../fixtures/two-person-household";

const BALANCE = 1_000_000;

function run(
  strategy: Partial<ProjectionInput["decumulationDefaults"]>,
  overrides: Parameters<typeof household>[1] = {},
  accounts = [acct("Traditional IRA", "ira", BALANCE, 1)],
) {
  calls.length = 0;
  const result = calculateProjection(
    household(
      accounts,
      {
        people: onePerson(1956),
        perPersonBirthYears: [1956],
        socialSecurityEntries: [],
        asOfDate: new Date(2026, 0, 1),
        currentAge: 70,
        birthYear: 1956,
        decumulationAnnualExpenses: 40_000,
        ...overrides,
      },
      { rmdSmoothingEnabled: true, ...strategy },
    ),
  );
  return { first: calls[0]!, years: result.projectionByYear };
}

/** A year's whole smoothing target: what it converted and what it couldn't. */
const targetOf = (y: ReturnType<typeof run>["years"][number]) =>
  y.phase === "decumulation"
    ? y.rothConversionAmount + (y.rmdSmoothingShortfall ?? 0)
    : 0;

describe("what RMD smoothing expects later years to draw", () => {
  it("a raise strategy's draw grows by the raise", () => {
    const { first } = run(
      { withdrawalStrategy: "fixed" },
      { inflationRate: 0.03, postRetirementRaise: 0.02 },
    );
    expect(first.later[0]).toBeCloseTo(first.need * 1.02, 2);
    expect(first.later[2]).toBeCloseTo(first.need * 1.02 ** 3, 2);
  });

  it("a loan payment in it stays flat, then ends", () => {
    // No tax or Social Security in the draw: 40,000, 10,000 of it the loan's, last paid in 2027.
    const { first } = run(
      { withdrawalStrategy: "fixed" },
      {
        inflationRate: 0.03,
        postRetirementRaise: 0.02,
        expenseEndings: [{ year: 2028, accumulation: 0, decumulation: 10_000 }],
      },
    );
    const perDollar = first.need / 40_000;
    expect(first.later[0]).toBeCloseTo((30_000 * 1.02 + 10_000) * perDollar, 2);
    expect(first.later[1]).toBeCloseTo(30_000 * 1.02 ** 2 * perDollar, 2);
  });

  it("Constant Percentage's balance grows every year, this one too", () => {
    const { first } = run(
      {
        withdrawalStrategy: "constant_percentage",
        strategyParams: {
          constant_percentage: { withdrawalPercent: 0.1, floorPercent: 0 },
        },
      },
      { returnRates: [{ label: "0", rate: 0.2 }] },
    );
    // 900,000 is left, 1,080,000 at the next year's start. Each year then keeps 90% and grows 20%.
    expect(first.later[0]).toBeCloseTo(108_000, 0);
    expect(first.later[2]).toBeCloseTo(108_000 * 1.08 ** 2, 0);
  });

  it("RMD-Based Spending's draw already leaves Social Security out, so it comes off once", () => {
    // 40,000 of budget, 10,000 a year of Social Security from 2028, no tax in the draw. Draws
    // 40,000, 40,000 and 30,000 leave 1,890,000 at 2029, half of it Ann's. She draws 945,000 ÷
    // 26.5 = 35,660.38. Bo, not yet at his RMD age, draws his half of 40,000 − 10,000.
    const { first } = run(
      {
        withdrawalStrategy: "rmd_spending",
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0,
          roth: 0,
          hsa: 0,
          brokerage: 0,
          grossUpForTaxes: false,
        },
      },
      {
        people: [...onePerson(1956), ...onePerson(1961, 2)],
        perPersonBirthYears: [1956, 1961],
        socialSecurityEntries: [
          {
            personId: 1,
            personName: "Ann",
            birthYear: 1956,
            startAge: 72,
            annualAmount: 10_000,
          },
        ],
      },
      [
        acct("Ann's IRA", "ira", BALANCE, 1),
        acct("Bo's IRA", "ira", BALANCE, 2),
      ],
    );
    expect(first.later[1]).toBeCloseTo(30_000, 0);
    expect(first.later[2]).toBeCloseTo(50_660.38, 0);
  });

  it("Spending Decline's draw grows by inflation less its decline, not by the raise", () => {
    const { first } = run(
      {
        withdrawalStrategy: "spending_decline",
        strategyParams: { spending_decline: { annualDeclineRate: 0.02 } },
      },
      { inflationRate: 0.03, postRetirementRaise: 0.1 },
    );
    // 1.03 × 0.98 = 1.0094 a year, three years on.
    expect(first.later[2]).toBeCloseTo(first.need * 1.0094 ** 3, 0);
  });

  it("Constant Percentage's draw follows the balance, down to its floor", () => {
    const at = (floorPercent: number) =>
      run({
        withdrawalStrategy: "constant_percentage",
        strategyParams: {
          constant_percentage: { withdrawalPercent: 0.1, floorPercent },
        },
      }).first;
    // 10% of 1,000,000, then of 900,000, 810,000 and 729,000: the third year
    // on is sized on the balance after the second's draw.
    expect(at(0).need).toBeCloseTo(100_000, 2);
    expect(at(0).later[2]).toBeCloseTo(72_900, 2);
    expect(at(0.95).later[2]).toBeCloseTo(95_000, 2);
  });

  it("RMD-Based Spending spends its RMD, so it leaves almost nothing to smooth", () => {
    const { first, years } = run({
      withdrawalStrategy: "rmd_spending",
      strategyParams: { rmd_spending: { rmdMultiplier: 1 } },
    });
    // Her first RMD year, age 73: the balance after three years' draws ÷ 26.5.
    const left = BALANCE - 3 * first.need;
    expect(first.later[2]).toBeCloseTo(left / 26.5, 0);
    // Every Traditional dollar left is the RMD's own base, so the target is cents.
    expect(targetOf(years[0]!)).toBeLessThan(1);
  });

  it.each([
    "spending_decline",
    "constant_percentage",
    "endowment",
    "vanguard_dynamic",
    "rmd_spending",
    "vpw",
  ] as const)(
    "%s: asking leaves the plan's own state alone",
    (withdrawalStrategy) => {
      const strategy = {
        withdrawalStrategy,
        rmdSmoothingMaxBracketTarget: 0,
        rothConversionTarget: 0,
      };
      const on = run(strategy).years.map((y) => y.projectedExpenses);
      expect(calls.length).toBeGreaterThan(0);
      const off = run({ ...strategy, rmdSmoothingEnabled: false });
      expect(on).toEqual(off.years.map((y) => y.projectedExpenses));
    },
  );

  // A tenth of the balance each year, so a later draw shows the balance it is sized on.
  const tenth = {
    withdrawalStrategy: "constant_percentage",
    strategyParams: {
      constant_percentage: { withdrawalPercent: 0.1, floorPercent: 0 },
    },
  } as const;

  it("starts from the money a part year leaves, not from a whole year's draw", () => {
    // July 1: half of the 100,000 is drawn, so 950,000 is left, then 855,000 and 769,500.
    const { first } = run(tenth, { asOfDate: new Date(2026, 6, 1) });
    expect(first.need).toBeCloseTo(100_000, 2);
    expect(first.later[2]).toBeCloseTo(76_950, 0);
  });

  it("counts a one-time expense already paid this year", () => {
    const at = (amount: number) =>
      run(tenth, { oneTimeExpenses: [{ year: 2026, amount, label: "Roof" }] })
        .first.later[2]!;
    // At least the 100,000 itself is gone, and two more tenths are drawn first.
    expect(at(0) - at(100_000)).toBeGreaterThanOrEqual(8_100 - 0.01);
  });

  it("VPW's draw rises with age against the same balance", () => {
    const { first } = run({ withdrawalStrategy: "vpw" });
    const rate = first.need / BALANCE;
    const nextRate = first.later[0]! / (BALANCE - first.need);
    const left = BALANCE - first.need - first.later[0]!;
    expect(nextRate).toBeGreaterThan(rate);
    expect(first.later[1]! / left).toBeGreaterThan(nextRate);
  });

  it("counts a lump sum that landed this year", () => {
    const later = (lumpSums: LumpSum[]) =>
      run(tenth, { decumulationOverrides: [{ year: 2026, lumpSums }] }).first
        .later[2]!;
    const landed = later([
      { amount: 100_000, targetAccount: "ira", taxType: "traditional" },
    ]);
    // A tenth of the 100,000 after two more tenths are drawn: 100,000 × 0.9² × 0.1.
    expect(landed - later([])).toBeCloseTo(8_100, 0);
  });

  it("a couple's older RMD year still leaves an excess under RMD-Based Spending", () => {
    // Ann's first RMD is in 2029, Bo's (born 1961) in 2036. Her RMD is compared with only her
    // share of the household's draw that year, and part of that draw is still Bo's budget.
    const { years } = run(
      { withdrawalStrategy: "rmd_spending" },
      {
        people: [...onePerson(1956), ...onePerson(1961, 2)],
        perPersonBirthYears: [1956, 1961],
      },
      [
        acct("Ann's IRA", "ira", BALANCE, 1),
        acct("Bo's IRA", "ira", BALANCE, 2),
      ],
    );
    expect(targetOf(years[0]!)).toBeGreaterThan(10_000);
  });

  it("a trial's balance grows at the returns it expects, not at its own", () => {
    const at = (rate: number) =>
      run(tenth, {
        returnRates: [{ label: "0", rate }],
        forecastReturns: new Map([[70, 0.2]]),
      });
    const good = at(0.5).first;
    // As a plan at 20%: a tenth of 1,080,000 next year.
    expect(good.later[0]).toBeCloseTo(108_000, 0);
    expect(at(-0.3).first.later).toEqual(good.later);
    // The next year starts from what the trial's own returns left.
    const nextNeed = (rate: number) => {
      at(rate);
      return calls[1]!.need;
    };
    expect(nextNeed(0.5)).toBeGreaterThan(nextNeed(-0.3));
  });

  it("a trial reads its own inflation to this year and the plan's after it", () => {
    const decline = {
      withdrawalStrategy: "spending_decline",
      strategyParams: { spending_decline: { annualDeclineRate: 0.02 } },
    } as const;
    const at = (inflationShocks: number[]) =>
      run(decline, { inflationRate: 0.03, inflationShocks }).first;
    // Later years' shocks change nothing the first year expects.
    expect(at([0, 0.05, 0.05, 0.05]).later).toEqual(at([0, 0, 0, 0]).later);
    expect(at([0, 0.05, 0.05, 0.05]).later[2]).toBeCloseTo(
      at([0, 0, 0, 0]).need * 1.0094 ** 3,
      0,
    );
    // 2027's own draw holds its shock, and what 2027 expects starts from that draw.
    at([0, 0.05, 0.05, 0.05]);
    const second = calls[1]!;
    expect(second.year).toBe(2027);
    expect(second.later[2]).toBeCloseTo(second.need * 1.0094 ** 3, 0);
  });
});
