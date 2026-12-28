/**
 * Answer key, one-time expenses (a purchase's cash, paid once from retirement
 * money). Each figure is worked by hand beside it from the decided rule and the
 * invented household; none is read from `src/`.
 */
import { assert, describe, it } from "vitest";
import { cents, runOneYear } from "../../fixtures/answer-key";
import { engineHousehold } from "../../fixtures/answer-key-household";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { acct, household } from "../fixtures/two-person-household";

/** Two brackets, 10% to `top` then 30%, and no standard deduction. */
function bands(top: number) {
  return {
    distributionTaxRates: {
      ...household([]).decumulationDefaults.distributionTaxRates,
      taxBrackets: [
        { threshold: 0, baseWithholding: 0, rate: 0.1 },
        { threshold: top, baseWithholding: top / 10, rate: 0.3 },
      ],
      standardDeduction: undefined,
    },
  } satisfies Partial<ProjectionInput["decumulationDefaults"]>;
}

describe("answer key: a gap year's purchase costs what it adds to the draw", () => {
  // MFJ, both born 1966. Person 1 has stopped working and owns a 1,000,000
  // Traditional IRA; person 2 earns 100,000 to 2030. Spending of 100,000 is more
  // than a 100,000 pay brings home, so 2026 draws. Brackets 10% to 110,000, then
  // 30%: past the wages, the spending's draw fills the 10,000 left at 10% and goes
  // on at 30%. So every dollar a purchase adds is taxed 30%: 21,000 ÷ 0.7 =
  // 30,000 withdrawn, 9,000 of it tax. The spending's own draw doesn't move.
  const run = (oneTimeExpenses: ProjectionInput["oneTimeExpenses"]) => {
    const input = engineHousehold({
      status: "MFJ",
      people: [
        { birthYear: 1966, job: { salary: 0, lastYear: 2020 } },
        { birthYear: 1966, job: { salary: 100_000, lastYear: 2030 } },
      ],
      traditionalIra: 1_000_000,
      spending: 100_000,
      endYear: 2032,
    });
    const decumulationDefaults = {
      ...input.decumulationDefaults,
      ...bands(110_000),
    };
    const row = runOneYear(
      { ...input, decumulationDefaults, oneTimeExpenses },
      2026,
    );
    assert(row.phase === "accumulation" && row.gapDraw, "2026 is a gap year");
    return { gap: row.gapDraw, expense: row.oneTimeExpense };
  };

  it("engine/OTE-gap-marginal [ENG-44] a 21,000 purchase withdraws 30,000 and costs 9,000", () => {
    const alone = run([]).gap;
    assert(alone.withdrawal > 10_000, "the spending's draw fills the 10% band");
    const { gap, expense } = run([{ year: 2026, amount: 21_000 }]);
    assert(expense, "2026 charges the purchase");
    const { withdrawal, taxCost, unmetNeed } = expense;
    cents(
      { withdrawal, taxCost, unmetNeed },
      { withdrawal: 30_000, taxCost: 9_000, unmetNeed: 0 },
      0.02,
    );
    cents(
      { withdrawal: gap.withdrawal, taxCost: gap.taxCost },
      { withdrawal: alone.withdrawal, taxCost: alone.taxCost },
      0.02,
    );
  });
});

describe("answer key: a purchase in a part year 0 is the year's income once", () => {
  // MFJ, Ann 78 and Bo 65, as of March 7: year 0 has 10 months left. Ann works at
  // 120,000 through 2027, and spending is inside pay. A 60,000 purchase in 2026 is
  // drawn from her 1,000,000 Traditional IRA. Brackets 10% to 100,000, then 30%:
  // the wages are past 100,000, so it is 60,000 ÷ 0.7 = 85,714.29 (the year's RMD,
  // 41,493.78, is inside it). It happens once, so 2026's MAGI is 120,000 +
  // 85,714.29 = 205,714.29, under MFJ's first IRMAA tier (218,000): no surcharge in
  // 2028. Scaled to a whole year (× 12/10) it would read 222,857.14, and both pay.
  it("engine/OTE-working-year0-irmaa [ENG-44] 2028's IRMAA reads the purchase's draw once: 0", () => {
    const input = household(
      [acct("Traditional IRA", "ira", 1_000_000, 1)],
      {
        retirementYear: 2028,
        currentSalary: 120_000,
        oneTimeExpenses: [{ year: 2026, amount: 60_000 }],
      },
      bands(100_000),
    );
    const row = runOneYear(input, 2028);
    assert(row.phase === "decumulation", "2028 is a retirement year");
    cents({ irmaa: row.irmaaCost }, { irmaa: 0 });
  });
});
