/** A Projection year as the chat's plan_years table lists it. */
import { describe, expect, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { planYearRow } from "@/lib/pure/retirement/plan-year-row";
import { makeInput } from "../fixtures/engine-arbitraries";

const half = (value: number) => value / 2;
const third = (value: number) => value / 3;

const base = makeInput().decumulationDefaults;
const yearsOf = (withdrawalStrategy: typeof base.withdrawalStrategy) =>
  calculateProjection(
    makeInput({
      decumulationDefaults: {
        ...base,
        withdrawalStrategy,
        // Tax comes out of the withdrawal, so the engine's `spending` is short by it.
        distributionTaxRates: {
          ...base.distributionTaxRates,
          grossUpForTaxes: false,
        },
      },
    }),
  ).projectionByYear;

describe("planYearRow", () => {
  it("leaves a working year's retired-only figures missing, and a retired year's contributions", () => {
    const [first, ...rest] = yearsOf("fixed");
    const last = rest.at(-1);
    if (first?.phase !== "accumulation" || last?.phase !== "decumulation")
      throw new Error("the plan works, then retires");
    expect(planYearRow(first, half, third)).toMatchObject({
      phase: "working",
      pay: half(first.projectedSalary),
      own_contributions: half(first.totalEmployee),
      withdrawals: null,
      income_tax: null,
      shortfall: null,
      traditional_balance: third(first.balanceByTaxType.preTax),
    });
    expect(planYearRow(last, half, third)).toMatchObject({
      phase: "retired",
      own_contributions: null,
      withdrawals: half(last.totalWithdrawal),
      social_security: half(last.ssIncome),
    });
  });

  it("spends what the plan could pay when money runs short", () => {
    const year = yearsOf("fixed").at(-1);
    if (year?.phase !== "decumulation") throw new Error("the plan retires");
    const same = (value: number) => value;
    const planned = {
      ...year,
      withdrawalSized: false,
      projectedExpenses: 72_000,
      unmetNeedMaterial: true,
    };
    // 72,000 planned, 9,000 of it not covered after tax: 72,000 − 9,000 = 63,000.
    expect(
      planYearRow({ ...planned, netUnmetNeed: 9_000 }, same, same).spending,
    ).toBe(63_000);
    // Nothing covered: 72,000 − 72,000 = 0.
    expect(
      planYearRow({ ...planned, netUnmetNeed: 72_000 }, same, same).spending,
    ).toBe(0);
  });

  it("spends what the strategy sets when funded: the budget, or the withdrawal it sizes", () => {
    const retired = (strategy: typeof base.withdrawalStrategy) =>
      yearsOf(strategy).flatMap((y) => (y.phase === "decumulation" ? [y] : []));
    const fixed = retired("fixed");
    expect(fixed.some((y) => y.spending !== y.projectedExpenses)).toBe(true);
    for (const year of fixed)
      expect(planYearRow(year, half, third).spending).toBe(
        half(year.projectedExpenses),
      );
    const sized = retired("constant_percentage").filter(
      (y) => y.withdrawalSized,
    );
    expect(sized.length).toBeGreaterThan(0);
    for (const year of sized)
      expect(planYearRow(year, half, third).spending).toBe(half(year.spending));
  });
});
