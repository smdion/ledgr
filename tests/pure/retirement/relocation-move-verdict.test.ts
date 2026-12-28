/**
 * Whether a relocation move works: the plan holds, and no purchase the move makes draws locked
 * retirement money (fictional figures; the penalty on $20,000 at 10% is $2,000).
 */
import { describe, it, expect } from "vitest";
import { moveProblem } from "@/lib/pure/retirement/relocation-move-verdict";

type Run = Parameters<typeof moveProblem>[0];

const LOCKED = { amount: 20_000, cost: 2_000 };

const workingYear = (
  year: number,
  facts: { penalized?: { amount: number; cost: number }; unmet?: number } = {},
) => ({
  year,
  age: year - 1990,
  phase: "accumulation" as const,
  ...(facts.unmet && {
    oneTimeExpense: { need: 50_000, unmetNeed: facts.unmet },
  }),
  individualAccountBalances: [
    { category: "brokerage", draw: { withdrawal: 30_000 } },
    {
      category: "401k",
      draw: { withdrawal: 20_000, penalized: facts.penalized },
    },
  ],
});

const run = (...years: ReturnType<typeof workingYear>[]) =>
  // eslint-disable-next-line no-restricted-syntax -- a minimal run: only the fields the verdict reads
  ({ projectionByYear: years }) as unknown as Run;

const HOUSE_2028 = new Map([[2028, -50_000]]);

describe("moveProblem", () => {
  it("a purchase paid from open money is no problem", () => {
    expect(
      moveProblem(run(workingYear(2027), workingYear(2028)), 2027, HOUSE_2028),
    ).toBeNull();
  });

  it("a purchase that draws locked money is one, though the plan holds", () => {
    const drawn = run(
      workingYear(2027),
      workingYear(2028, { penalized: LOCKED }),
    );
    expect(moveProblem(drawn, 2027, HOUSE_2028)).toBe(
      "purchase-draws-locked-money",
    );
  });

  it("a plan that fails is named first", () => {
    const failed = run(workingYear(2028, { penalized: LOCKED, unmet: 10_000 }));
    expect(moveProblem(failed, 2027, HOUSE_2028)).toBe("plan-fails");
  });

  it.each([
    ["in a year with no purchase", 2027, new Map([[2029, -50_000]])],
    ["in a year whose sale pays for the purchase", 2027, new Map([[2028, 0]])],
    ["before the move, which skips that year's purchase", 2029, HOUSE_2028],
  ])("locked money drawn %s is the plan's own", (_name, moveYear, impact) => {
    const drawn = run(
      workingYear(2028, { penalized: LOCKED }),
      workingYear(2029),
    );
    expect(moveProblem(drawn, moveYear, impact)).toBeNull();
  });

  it("a penalty under a dollar is rounding", () => {
    const cents = run(
      workingYear(2028, { penalized: { amount: 9, cost: 0.9 } }),
    );
    expect(moveProblem(cents, 2027, HOUSE_2028)).toBeNull();
  });
});
