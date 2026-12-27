import { describe, it, expect } from "vitest";
import { computeRmdSmoothingTargets } from "@/lib/pure/engine/rmd-smoothing";
import type {
  RmdSmoothingInput,
  RmdSmoothingPersonInput,
} from "@/lib/pure/engine/rmd-smoothing";

function person(
  overrides: Partial<RmdSmoothingPersonInput> = {},
): RmdSmoothingPersonInput {
  return {
    personId: 1,
    currentAge: 60,
    rmdStartAge: 73,
    personTraditionalBalance: 500000,
    ...overrides,
  };
}

/** A draw of `need` this year on a 2% raise, and a flat 5% return. */
const laterYears = (need = 80000) => ({
  needIn: (yearsOn: number) => need * 1.02 ** yearsOn,
  returnIn: () => 0.05,
});

function baseInput(
  overrides: Partial<RmdSmoothingInput> = {},
): RmdSmoothingInput {
  return {
    enabled: true,
    people: [person()],
    spouses: new Map(),
    householdTraditionalBalance: 500000,
    traditionalShare: 0.5, // half the Retirement money is Traditional
    laterYears: laterYears(),
    ...overrides,
  };
}

describe("computeRmdSmoothingTargets", () => {
  it("sizes the future RMD with Table II when the spouse will be over 10 years younger at RMD age", () => {
    // Owner 70, first RMD at 73 (3 years on). A spouse 59 now is 62 then:
    // 11 years younger, so the divisor is Table II 73/62 = 27.2, not Table
    // III's 26.5. A larger divisor tolerates a larger balance: less to
    // convert. A spouse 60 now (63 then, exactly 10 years) leaves Table III.
    const at = (spouses: Map<number, number>) =>
      computeRmdSmoothingTargets(
        baseInput({
          people: [
            person({
              currentAge: 70,
              rmdStartAge: 73,
              personTraditionalBalance: 10_000_000,
            }),
          ],
          spouses,
          householdTraditionalBalance: 10_000_000,
        }),
      );
    const uniform = at(new Map());
    const joint = at(new Map([[1, 59]]));
    expect(uniform.householdSmoothingTarget).toBeGreaterThan(0);
    expect(joint.householdSmoothingTarget).toBeLessThan(
      uniform.householdSmoothingTarget,
    );
    expect(at(new Map([[1, 60]]))).toEqual(uniform);
  });

  it("reads each year's own return, by years from now", () => {
    // 2,000,000, three years, nothing drawn or allowed: × 1.1 × 1.2 × 1.0 ÷ 3 = 880,000. The
    // RMD year's own return (the fourth) comes after its RMD.
    const returns = [0.1, 0.2, 0, 9];
    const { householdSmoothingTarget } = computeRmdSmoothingTargets(
      baseInput({
        people: [person({ currentAge: 70, personTraditionalBalance: 2e6 })],
        householdTraditionalBalance: 2e6,
        laterYears: { needIn: () => 0, returnIn: (n) => returns[n]! },
      }),
    );
    expect(householdSmoothingTarget).toBe(880_000);
  });

  it("returns an all-zero result when disabled", () => {
    const result = computeRmdSmoothingTargets(baseInput({ enabled: false }));
    expect(result.householdSmoothingTarget).toBe(0);
    expect(result.byPerson).toEqual([]);
  });

  it("returns an all-zero result when no people are supplied", () => {
    const result = computeRmdSmoothingTargets(baseInput({ people: [] }));
    expect(result.householdSmoothingTarget).toBe(0);
  });

  it("skips a person already at or past RMD age", () => {
    const result = computeRmdSmoothingTargets(
      baseInput({ people: [person({ currentAge: 73, rmdStartAge: 73 })] }),
    );
    expect(result.byPerson).toEqual([]);
  });

  it("skips a person with no Traditional balance", () => {
    const result = computeRmdSmoothingTargets(
      baseInput({ people: [person({ personTraditionalBalance: 0 })] }),
    );
    expect(result.byPerson).toEqual([]);
  });

  it("produces a positive target for a person whose projected future RMD would exceed spending need", () => {
    const result = computeRmdSmoothingTargets(
      baseInput({
        people: [
          person({
            currentAge: 70,
            rmdStartAge: 73,
            // Large enough that even after 3 years of estimated
            // withdrawal + modest growth, the projected balance clears
            // what the (much smaller) projected spending need would
            // imply as a target RMD-driving balance -- regardless of the
            // exact IRS factor at 73.
            personTraditionalBalance: 10_000_000,
          }),
        ],
        householdTraditionalBalance: 10_000_000,
      }),
    );
    expect(result.byPerson).toHaveLength(1);
    expect(result.byPerson[0]!.thisYearSmoothingTarget).toBeGreaterThan(0);
    expect(result.householdSmoothingTarget).toBe(
      result.byPerson[0]!.thisYearSmoothingTarget,
    );
  });

  it("returns zero when the projected future RMD already lands at or under spending need", () => {
    const result = computeRmdSmoothingTargets(
      baseInput({
        people: [
          person({
            currentAge: 72,
            rmdStartAge: 73,
            personTraditionalBalance: 10000, // tiny balance, one year out
          }),
        ],
        householdTraditionalBalance: 10000,
      }),
    );
    expect(result.byPerson).toEqual([]);
    expect(result.householdSmoothingTarget).toBe(0);
  });

  it("floors the forward-projected balance at 0 instead of going negative when estimated withdrawals exceed growth", () => {
    // Small balance, large spending need relative to it, long horizon --
    // the balance should deplete to 0 well before rmdStartAge, not go
    // negative, and therefore produce zero target (nothing left to force
    // an RMD from).
    const result = computeRmdSmoothingTargets(
      baseInput({
        people: [
          person({
            currentAge: 55,
            rmdStartAge: 73,
            personTraditionalBalance: 50000,
          }),
        ],
        householdTraditionalBalance: 50000,
        traditionalShare: 1, // all Traditional -- aggressive drawdown
        laterYears: laterYears(100000),
      }),
    );
    expect(result.byPerson).toEqual([]);
  });

  it("computes independent targets for a two-person household with different ages/balances/shares", () => {
    const result = computeRmdSmoothingTargets(
      baseInput({
        people: [
          person({
            personId: 1,
            currentAge: 68,
            rmdStartAge: 73,
            personTraditionalBalance: 7_500_000,
          }),
          person({
            personId: 2,
            currentAge: 65,
            rmdStartAge: 75,
            personTraditionalBalance: 2_500_000,
          }),
        ],
        householdTraditionalBalance: 10_000_000,
      }),
    );
    expect(result.byPerson.length).toBeGreaterThan(0);
    const person1 = result.byPerson.find((p) => p.personId === 1);
    const person2 = result.byPerson.find((p) => p.personId === 2);
    // Person 1 has 3x the balance and less time -- their target, if
    // present, should not simply mirror person 2's.
    if (person1 && person2) {
      expect(person1.thisYearSmoothingTarget).not.toBe(
        person2.thisYearSmoothingTarget,
      );
    }
    const sum = result.byPerson.reduce(
      (s, p) => s + p.thisYearSmoothingTarget,
      0,
    );
    expect(result.householdSmoothingTarget).toBeCloseTo(sum, 2);
  });

  it("follows the structural Traditional share with no cliff at 0 (Q-smoothing (1))", () => {
    // Owner Q-smoothing (1), 2026-11-24: the share is the household's
    // structural Traditional share of its Retirement money, not this
    // year's draw mix, so a $0.00 vs $0.01 Traditional draw can't switch
    // the target between 0 and about balance ÷ years left. At share 0
    // nothing is drawn or tolerated: 5,000,000 × 1.05³ = 5,788,125 at RMD
    // age, ÷ 3 years = 1,929,375.00. A share near 0 lands on the same cent.
    const at = (traditionalShare: number) =>
      computeRmdSmoothingTargets(
        baseInput({
          people: [
            person({
              currentAge: 70,
              rmdStartAge: 73,
              personTraditionalBalance: 5_000_000,
            }),
          ],
          householdTraditionalBalance: 5_000_000,
          traditionalShare,
        }),
      ).householdSmoothingTarget;
    expect(at(0)).toBe(1_929_375);
    expect(at(1e-9)).toBe(1_929_375);
  });

  it("matches a hand-computed dollar target for a single person, single-share household", () => {
    // Three years from 70 to the RMD at 73: three growths (70, 71, 72) and two draws (71, 72)
    // before the prior year-end balance. Her Traditional part of each draw is half of it.
    //   70: 5,000,000 × 1.05 = 5,250,000
    //   71: (5,250,000 − 81,600 × 0.5) × 1.05 = 5,469,660
    //   72: (5,469,660 − 83,232 × 0.5) × 1.05 = 5,699,446.20
    // Allowed at 73: 84,896.64 × 0.5 × 26.5 = 1,124,880.48.
    // Excess 4,574,565.72 ÷ 3 = 1,524,855.24.
    const result = computeRmdSmoothingTargets(
      baseInput({
        people: [
          person({
            currentAge: 70,
            rmdStartAge: 73,
            personTraditionalBalance: 5_000_000,
          }),
        ],
        householdTraditionalBalance: 5_000_000,
      }),
    );
    expect(result.byPerson).toHaveLength(1);
    expect(result.byPerson[0]!.thisYearSmoothingTarget).toBeCloseTo(
      1524855.24,
      2,
    );
    expect(result.householdSmoothingTarget).toBeCloseTo(1524855.24, 2);
  });

  it("scales down correctly for a person who is only a fraction of the household's Traditional balance (personShare regression guard)", () => {
    // As above, with 40% of the household's Traditional money (2,000,000 of 5,000,000): their
    // part of each draw, and of the draw the RMD is held to, is 0.5 × 0.4 = 0.2.
    //   70: 2,000,000 × 1.05 = 2,100,000
    //   71: (2,100,000 − 16,320) × 1.05 = 2,187,864
    //   72: (2,187,864 − 16,646.40) × 1.05 = 2,279,778.48
    // Allowed at 73: 16,979.328 × 26.5 = 449,952.19. Excess 1,829,826.29 ÷ 3 = 609,942.10.
    const result = computeRmdSmoothingTargets(
      baseInput({
        people: [
          person({
            currentAge: 70,
            rmdStartAge: 73,
            personTraditionalBalance: 2_000_000,
          }),
        ],
        householdTraditionalBalance: 5_000_000,
      }),
    );
    expect(result.byPerson).toHaveLength(1);
    expect(result.byPerson[0]!.thisYearSmoothingTarget).toBeCloseTo(
      609942.1,
      2,
    );
  });
});
