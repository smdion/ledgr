/**
 * Whether a relocation move works: the plan holds, and the move adds no early-withdrawal penalty,
 * for a purchase or for living costs (fictional figures; the penalty on $20,000 at 10% is $2,000).
 */
import { describe, it, expect } from "vitest";
import { moveProblem } from "@/lib/pure/retirement/relocation-move-verdict";

type Run = Parameters<typeof moveProblem>[0];

const LOCKED = { amount: 20_000, cost: 2_000 };
const MORE_LOCKED = { amount: 25_000, cost: 2_500 };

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
const NO_PURCHASE = new Map<number, number>();
/** The household that stays, drawing no locked money. */
const STAY = run(workingYear(2027), workingYear(2028), workingYear(2029));

describe("moveProblem", () => {
  it("a purchase paid from open money is no problem", () => {
    const paid = run(workingYear(2027), workingYear(2028));
    expect(moveProblem(paid, STAY, 2027, HOUSE_2028)).toBeNull();
  });

  it("a purchase that draws locked money is one, though the plan holds", () => {
    const drawn = run(
      workingYear(2027),
      workingYear(2028, { penalized: LOCKED }),
    );
    expect(moveProblem(drawn, STAY, 2027, HOUSE_2028)).toBe(
      "purchase-draws-locked-money",
    );
  });

  it.each([
    ["with no purchase", NO_PURCHASE],
    ["the year before the purchase", new Map([[2029, -50_000]])],
    ["in a year whose sale pays for the purchase", new Map([[2028, 0]])],
  ])("living costs that draw locked money %s are one", (_name, impact) => {
    const drawn = run(
      workingYear(2027),
      workingYear(2028, { penalized: LOCKED }),
      workingYear(2029, { penalized: LOCKED }),
    );
    expect(moveProblem(drawn, STAY, 2027, impact)).toBe(
      "living-costs-draw-locked-money",
    );
  });

  it("a plan that fails is named first", () => {
    const failed = run(workingYear(2028, { penalized: LOCKED, unmet: 10_000 }));
    expect(moveProblem(failed, STAY, 2027, HOUSE_2028)).toBe("plan-fails");
  });

  describe("a household that pays the penalty without moving", () => {
    const stay = run(workingYear(2028, { penalized: LOCKED }));

    it("isn't made unsafe by it", () => {
      expect(moveProblem(stay, stay, 2028, NO_PURCHASE)).toBeNull();
    });

    it("is when the move costs it more", () => {
      const moved = run(workingYear(2028, { penalized: MORE_LOCKED }));
      expect(moveProblem(moved, stay, 2028, NO_PURCHASE)).toBe(
        "living-costs-draw-locked-money",
      );
      expect(moveProblem(moved, stay, 2028, HOUSE_2028)).toBe(
        "purchase-draws-locked-money",
      );
    });
  });

  it("a year before the move isn't the move's", () => {
    const drawn = run(
      workingYear(2028, { penalized: LOCKED }),
      workingYear(2029),
    );
    expect(moveProblem(drawn, STAY, 2029, HOUSE_2028)).toBeNull();
  });

  it("a penalty under a dollar is rounding", () => {
    const cents = run(
      workingYear(2028, { penalized: { amount: 9, cost: 0.9 } }),
    );
    expect(moveProblem(cents, STAY, 2027, HOUSE_2028)).toBeNull();
  });
});
