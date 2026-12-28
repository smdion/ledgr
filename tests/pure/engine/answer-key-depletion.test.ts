/**
 * Answer key, ENG-27: the depletion year and age, and the accounts emptied.
 * Worked by hand, never read from `src/`. Invented household only.
 *
 * The rules, and where they come from:
 * - Depletion is the year retirement money runs out: Portfolio money is
 *   never spent in retirement and never counts (FIGURES § Retirement,
 *   Retirement money runs out; DESIGN § Retirement scope and the plan
 *   judge; § Account Categories, the retirement-scope contract).
 * - An account is emptied in the year it, or its Traditional or Roth part,
 *   is drawn to zero (FIGURES § Retirement, Account emptied).
 * - A person's age in a year is the age they reach in it: that year less
 *   their birth year (CALCULATIONS ENG-36, age in a year, by arithmetic;
 *   IRC 401(a)(9)(C) counts the calendar year in which one attains an age).
 * - A Roth IRA owner of 59½ or more draws regular contributions tax-free
 *   and penalty-free; they come out first (IRC 408A(d)(1), (d)(2)(A)(i),
 *   (d)(4)(B)). A Roth IRA has no RMD in its owner's life (IRC
 *   408A(c)(4)). Someone born in 1960 or later has their first RMD at 75
 *   (IRC 401(a)(9)(C)(v) as amended by SECURE 2.0 § 107), so in 2035.
 */
import { describe, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { cents } from "../../fixtures/answer-key";
import {
  engineHousehold,
  type KeyHousehold,
} from "../../fixtures/answer-key-household";

// Single, born 1960 (66 in 2026), retired, 0% return, no inflation, no
// Social Security, spending 30,000 a year through 2031. A Roth IRA of
// 100,000, all regular contributions: every draw is untaxed, so a draw is
// the year's spending. End of 2026: 70,000; 2027: 40,000; 2028: 10,000;
// 2029 draws the last 10,000 and leaves 20,000 unmet. Retirement money is
// gone in 2029, at age 2029 − 1960 = 69, and the Roth part of the IRA
// category is emptied then.
const household: KeyHousehold = {
  status: "Single",
  people: [{ birthYear: 1960 }],
  rothIra: {
    balance: 100_000,
    regular: 100_000,
    conversions: 0,
    latestConversionYear: null,
  },
  spending: 30_000,
  endYear: 2031,
};

function depletion(h: KeyHousehold) {
  const result = calculateProjection(engineHousehold(h));
  const y2029 = result.projectionByYear.find((y) => y.year === 2029);
  return {
    result,
    figures: {
      year: result.retirementDepletionYear ?? NaN,
      age: result.retirementDepletionAge ?? NaN,
      unmet2029:
        y2029?.phase === "decumulation" ? (y2029.unmetNeed ?? NaN) : NaN,
      emptied: result.accountDepletions.length,
    },
  };
}

describe("answer key: depletion (ENG-27)", () => {
  it("engine/ENG27-roth [ENG-27] retirement money runs out in 2029, at 69, and the Roth part is emptied then", () => {
    const { result, figures } = depletion(household);
    cents(figures, { year: 2029, age: 69, unmet2029: 20_000, emptied: 1 });
    const [emptied] = result.accountDepletions;
    cents(
      {
        ira: emptied?.category === "ira" ? 1 : 0,
        roth: emptied?.subType === "roth" ? 1 : 0,
        year: emptied?.depletionYear ?? NaN,
        age: emptied?.depletionAge ?? NaN,
      },
      { ira: 1, roth: 1, year: 2029, age: 69 },
    );
  });

  // The same household with a 50,000 Traditional IRA held as Portfolio
  // money. It is never spent, and its first RMD is in 2035, past the plan's
  // end, so it keeps its 50,000. The depletion is the same: 2029, at 69,
  // and the one part emptied is still the Roth part.
  it("engine/ENG27-portfolio [ENG-27] Portfolio money beside it changes no depletion and is never emptied", () => {
    const { result, figures } = depletion({
      ...household,
      portfolioTraditionalIra: 50_000,
    });
    cents(figures, { year: 2029, age: 69, unmet2029: 20_000, emptied: 1 });
    const portfolioIra = result.projectionByYear
      .find((y) => y.year === 2031)
      ?.individualAccountBalances.find((a) => a.name === "A Portfolio IRA");
    cents(
      {
        roth: result.accountDepletions[0]?.subType === "roth" ? 1 : 0,
        portfolioIra: portfolioIra?.balance ?? NaN,
      },
      { roth: 1, portfolioIra: 50_000 },
    );
  });
});
