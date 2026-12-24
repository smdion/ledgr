/**
 * What a spending strategy reads of a retirement year, this one or a later one.
 * Household: `two-person-household.ts` (Ann born 1948, Bo born 1961), as of 2026.
 */
import { describe, expect, it } from "vitest";
import { buildProjectionContext } from "@/lib/pure/engine/projection-year-handlers/context";
import { strategyYearOf } from "@/lib/pure/engine/projection-year-handlers/strategy-year";
import { validateEngineInputs } from "@/lib/pure/engine/input-validation";
import { resolveLumpSums } from "@/lib/pure/engine/lump-sum-targets";
import { initialCrossYearState } from "@/lib/pure/engine/spending-strategy";
import { acct, household } from "../../fixtures/two-person-household";

const BALANCE = 900_000;

function yearOf(year: number, priceLevel: number) {
  const base = household([
    acct("Ann's IRA", "ira", 600_000, 1),
    acct("Bo's IRA", "ira", 300_000, 2),
  ]);
  const input = {
    ...base,
    stockShareByAge: { 78: 0.4, 80: 0.35 },
    socialSecurityEntries: base.socialSecurityEntries?.map((entry) =>
      entry.personId === 1 ? { ...entry, annualAmount: 20_000 } : entry,
    ),
  };
  const { targets, byYear } = resolveLumpSums(input);
  const ctx = {
    ...buildProjectionContext(input, validateEngineInputs(input, [])),
    lumpSumTargets: targets,
    lumpSumsByYear: byYear,
  };
  const indBalance = new Map(
    ctx.indAccounts.map((part) => [ctx.indKey(part), part.startingBalance]),
  );
  const at = { year, balance: BALANCE, prices: priceLevel };
  return strategyYearOf(ctx, { indBalance }, at, {
    projectedExpenses: 40_000,
    effectiveInflation: 0,
    cpiInflation: 0,
    hasBudgetOverride: false,
    expenseEndingFactor: 1,
    crossYearState: initialCrossYearState(),
  });
}

describe("strategyYearOf", () => {
  it("reads the plan's age and stock share, and the younger spouse's age", () => {
    expect(yearOf(2026, 1)).toMatchObject({
      yearIndex: 0,
      age: 78,
      youngestAge: 65,
      stockShare: 0.4,
      yearsToProjectionEnd: 4,
    });
    expect(yearOf(2028, 1)).toMatchObject({
      yearIndex: 2,
      age: 80,
      youngestAge: 67,
      stockShare: 0.35,
      yearsToProjectionEnd: 2,
    });
  });

  it("grows a whole year's Social Security by the prices it is given", () => {
    expect(yearOf(2028, 1.1)).toMatchObject({
      ssIncome: 22_000,
      ssIncomeToday: 20_000,
      ssGrowthFactor: 1.1,
    });
  });

  it("splits the balance it is given between the RMD owners, at that year's ages", () => {
    const { portfolioBalance, rmdOwners } = yearOf(2028, 1);
    expect(portfolioBalance).toBe(BALANCE);
    const owners = rmdOwners();
    expect(owners.map((o) => [o.age, Math.round(o.balance)])).toEqual([
      [80, 600_000],
      [67, 300_000],
    ]);
  });
});
