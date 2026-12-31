/**
 * Two people, two raises: what follows pay follows each person's own pay,
 * not the household's. The match on Bo's spec stays flat while Ann's raises
 * lift the household, and so does Bo's fixed brokerage saving.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import type {
  ContributionSpec,
  EngineAccumulationYear,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import {
  ANN_401K,
  BO_401K,
  boBrokerageSaving,
  twoEarners,
} from "../fixtures/two-earners";

const accumulation = (input: ProjectionInput) =>
  calculateProjection(input).projectionByYear.filter(
    (y): y is EngineAccumulationYear => y.phase === "accumulation",
  );
const matchOn = (y: EngineAccumulationYear) =>
  y.slots.find((s) => s.category === "401k")?.employerMatch ?? 0;

describe("pay that moves apart", () => {
  it("the match follows its own person's pay, not the household's", () => {
    const years = accumulation(twoEarners());
    expect(matchOn(years[1]!)).toBeCloseTo(6000, 0);
    expect(matchOn(years[19]!)).toBeCloseTo(6000, 0);
  });

  it("a person's raise moves the match on their own spec", () => {
    const years = accumulation(
      twoEarners({ salaryGrowthRateByPerson: { 1: 0, 2: 0.1 } }),
    );
    expect(matchOn(years[2]!)).toBeCloseTo(6000 * 1.1 ** 2, 0);
  });

  it("a fixed saving that scales with pay follows its own person", () => {
    const input = twoEarners({}, boBrokerageSaving);
    const y = accumulation(input)[10]!;
    const slot = y.slots.find((s) => s.category === "brokerage");
    expect(slot?.employeeContrib).toBeCloseTo(1200, 0);
  });

  describe("a change to a 0% rate", () => {
    const paused = (spec: Partial<ContributionSpec> = {}) => {
      const year = 2029;
      const specs: Partial<ContributionSpec>[] = [
        {
          category: "401k",
          name: "Bo",
          method: "percent_of_salary",
          value: 0.05,
          salaryFraction: 0.4,
          baseAnnual: 3000,
          personId: 2,
          employerShare: 1,
          personPayShare: 1,
          contributionAccountId: 1,
          account: BO_401K,
          ...spec,
        },
      ];
      const base = twoEarners({}, specs);
      const years = accumulation({
        ...base,
        accumulationDefaults: {
          ...base.accumulationDefaults,
          contributionRate: 0.05,
        },
        accumulationOverrides: [{ year, contributionRate: 0 }],
      });
      return {
        before: years.find((r) => r.year === year - 1)!,
        during: years.find((r) => r.year === year)!,
        after: years.find((r) => r.year === year + 2)!,
      };
    };
    const contrib = (r: EngineAccumulationYear) =>
      r.slots.reduce((s, x) => s + x.employeeContrib, 0);

    it("stops contributions and the match that depends on them, until changed", () => {
      const { before, during, after } = paused();
      expect(contrib(before)).toBeGreaterThan(0);
      expect(contrib(during)).toBe(0);
      expect(matchOn(during)).toBe(0);
      expect(contrib(after)).toBe(0);
    });

    it("flat employer money keeps coming", () => {
      const { during, before } = paused({ matchNeedsContribution: false });
      expect(contrib(during)).toBe(0);
      expect(matchOn(during)).toBeGreaterThan(matchOn(before) * 0.9);
    });

    it("match on Portfolio savings keeps coming", () => {
      const { during } = paused({ parentCategory: "Portfolio" });
      expect(matchOn(during)).toBeGreaterThan(0);
    });
  });

  // Ann goes from 90,000 to 108,000 in 2028, when both take a 5% match under a new profile, whose
  // dollars the payload sizes on the new pay: Ann 5,400, Bo 3,000.
  const switchedMatch = (salaryByPerson: Record<number, number>) => {
    const dollars = Object.values(salaryByPerson).length > 1 ? 8400 : 5400;
    const match = (amount: number) => ({
      "401k": amount,
      "403b": 0,
      hsa: 0,
      ira: 0,
      brokerage: 0,
    });
    const input = twoEarners({
      salaryByPerson,
      salaryGrowthRateByPerson: { 1: 0, 2: 0 },
      perPersonSalaryOverrides: [{ personId: 1, year: 2028, value: 108000 }],
    });
    const bo = input.contributionSpecs![0]!;
    const share = 5400 / dollars;
    const years = accumulation({
      ...input,
      profileSwitches: [
        {
          year: 2028,
          contributionSpecs: [
            {
              ...bo,
              name: "Ann",
              personId: 1,
              ownerName: "Ann",
              employerShare: share,
              contributionAccountId: 2,
              account: ANN_401K,
            },
            ...(share < 1 ? [{ ...bo, employerShare: 1 - share }] : []),
          ],
          employerMatchRateByCategory: match(0.05),
          baseYearContributions: match(0),
          baseYearEmployerMatch: match(dollars),
          contributionRate: 0.05,
        },
      ],
    });
    return matchOn(years.find((y) => y.year === 2028)!);
  };

  it("two earners' match in a year switch grows from its dollars; a sole earner's is the rate", () => {
    // 5,400 × 108,000 ÷ 90,000 + 3,000: the dollars were already on the new pay.
    expect(switchedMatch({ 1: 90000, 2: 60000 })).toBeCloseTo(9480, 2);
    expect(switchedMatch({ 1: 90000 })).toBeCloseTo(5400, 2);
  });

  // Ann earns 100,000 and Bo, with no job, has a row of his own whose employer money is 1,000 a
  // year: 1% of the household's pay, which is Ann's. Her 10% raise makes it 1,100.
  it("employer money on the row of someone with no pay follows the sole earner's pay", () => {
    const years = accumulation(
      twoEarners({
        salaryByPerson: { 1: 100000 },
        salaryGrowthRateByPerson: { 1: 0.1 },
        employerMatchRateByCategory: {
          "401k": 0.01,
          "403b": 0,
          hsa: 0,
          ira: 0,
          brokerage: 0,
        },
      }),
    );
    expect(matchOn(years[1]!)).toBeCloseTo(1100, 2);
  });

  it("raises that match keep the household figure", () => {
    const years = accumulation(
      twoEarners({ salaryGrowthRateByPerson: { 1: 0.03, 2: 0.03 } }),
    );
    expect(matchOn(years[5]!)).toBeCloseTo(6000 * 1.03 ** 5, 0);
  });
});

describe("whose salary a working year's is", () => {
  it("with one earner, it is all theirs; the other person has none", () => {
    const years = accumulation(
      twoEarners({
        salaryByPerson: { 2: 60000 },
        salaryGrowthRateByPerson: { 2: 0.03 },
      }),
    );
    for (const y of years.slice(0, 3))
      expect(y.projectedSalaryByPerson).toEqual({ 2: y.projectedSalary });
    expect(years[2]!.projectedSalary).toBeGreaterThan(60000);
  });
});
