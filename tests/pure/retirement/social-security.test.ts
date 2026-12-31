/**
 * Social Security claiming-age calculator — spousal "greater of" logic and
 * the claiming-age sweep.
 *
 * Fixture style mirrors `withdrawal-bracket-optimizer.test.ts`: a
 * hand-constructed household run through `calculateProjection`/
 * `sweepClaimingAges` as a real black box, no engine internals imported.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import {
  computeAdjustedBenefit,
  computeSpousalBenefit,
  pickClaimingAge,
  sweepClaimingAges,
} from "@/lib/pure/retirement/social-security";
import type {
  EngineDecumulationYear,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import { capsFromBaseLimits, withCapsAge } from "../../helpers/irs-limit-caps";
import { shippedTaxTables } from "../../helpers/tax-data";
import {
  makeAccumulationDefaults,
  MFJ_2025_SCHEDULE,
} from "../fixtures/engine-fixtures";
import { onePerson } from "../../fixtures/engine-people";
import { sweepOnePerson } from "../fixtures/claiming-sweep";
import {
  engineInput,
  primaryBenefit,
  withAccountIds,
  type OneBenefit,
} from "../fixtures/engine-input";

const AS_OF = new Date("2025-03-07");

/**
 * Single-person household, deliberately similar in shape to
 * `withdrawal-bracket-optimizer.test.ts`'s `MAIN_HOUSEHOLD` — enough
 * balance that no claiming-age candidate in the default 62-70 sweep
 * depletes the portfolio, so the sweep exercises real ranking rather than
 * the depletion-exclusion path.
 */
function makeSingleHousehold(): ProjectionInput {
  return engineInput(
    withCapsAge({
      budgetContributionLines: 0,
      accumulationDefaults: makeAccumulationDefaults({
        contributionRate: 0.2,
        accountSplits: {
          "401k": 0.7,
          "403b": 0,
          hsa: 0.05,
          ira: 0.05,
          brokerage: 0.2,
        },
        taxSplits: { "401k": 0.9, ira: 1.0 },
      }),
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "bracket_filling",
        withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        distributionTaxRates: {
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          brokerage: 0.15,
          taxBrackets: MFJ_2025_SCHEDULE,
        },
      },
      accumulationOverrides: [],
      decumulationOverrides: [],
      currentAge: 62,
      people: onePerson(AS_OF.getFullYear() - 62),
      withdrawalsStartYear: AS_OF.getFullYear() + 0,
      projectionEndYear: AS_OF.getFullYear() + 33,
      currentSalary: 0,
      salaryGrowthRate: 0.03,
      salaryCap: null,
      salaryOverrides: [],
      budgetOverrides: [],
      irsLimitCaps: capsFromBaseLimits({
        baseLimits: {
          "401k": 23500,
          "403b": 23500,
          hsa: 4300,
          ira: 7000,
          brokerage: 0,
        },
        catchupLimits: {
          "401k": 7500,
          ira: 1000,
          hsa: 1000,
          "401k_super": 11250,
        },
        currentAge: 62,
      }),
      limitGrowthRate: 0.02,

      employerMatchRateByCategory: {
        "401k": 0.03,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
      startingBalances: {
        preTax: 1600000,
        taxFree: 80000,
        afterTax: 150000,
        afterTaxBasis: 100000,
        hsa: 20000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 1400000,
          roth: 80000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 20000 },
        ira: { structure: "roth_traditional", traditional: 200000, roth: 0 },
        brokerage: {
          structure: "basis_tracking",
          balance: 150000,
          basis: 100000,
        },
      },
      annualExpenses: 90000,
      decumulationAnnualExpenses: 90000,
      inflationRate: 0.025,
      returnRates: [{ label: "6%", rate: 0.06 }],
      birthYear: 1963, // age 62 in 2025 -> FRA 66y10m (1955-1959 band doesn't apply; 1960+ is 67 — 1963 is 1960+)
      socialSecurityEntries: [
        {
          personId: 1,
          personName: "Owner",
          annualAmount: 40000,
          startAge: 67,
          birthYear: 1963,
        },
      ],
      asOfDate: AS_OF,
      filingStatus: "Single",
      individualAccounts: withAccountIds([
        {
          name: "401k",
          category: "401k",
          taxType: "preTax",
          startingBalance: 1400000,
          ownerName: "Owner",
          ownerPersonId: 1,
          parentCategory: "Retirement",
        },
        {
          name: "401k",
          category: "401k",
          taxType: "taxFree",
          startingBalance: 80000,
          ownerName: "Owner",
          ownerPersonId: 1,
          parentCategory: "Retirement",
        },
        {
          name: "IRA",
          category: "ira",
          taxType: "preTax",
          startingBalance: 200000,
          ownerName: "Owner",
          ownerPersonId: 1,
          parentCategory: "Retirement",
        },
        {
          name: "HSA",
          category: "hsa",
          taxType: "hsa",
          startingBalance: 20000,
          ownerName: "Owner",
          ownerPersonId: 1,
          parentCategory: "Retirement",
        },
        {
          name: "Brokerage",
          category: "brokerage",
          taxType: "afterTax",
          startingBalance: 150000,
          startingBasis: 100000,
          ownerName: "Owner",
          ownerPersonId: 1,
          parentCategory: "Retirement",
        },
      ]),
    }),
  );
}

describe("computeAdjustedBenefit", () => {
  it("returns PIA unchanged when claiming exactly at FRA", () => {
    // birthYear 1963 -> FRA 67y0m (1960+ band)
    expect(computeAdjustedBenefit(30000, 1963, 67 * 12)).toBeCloseTo(30000, 2);
  });

  it("reduces PIA for early claiming", () => {
    expect(computeAdjustedBenefit(30000, 1963, 62 * 12)).toBeCloseTo(
      30000 * 0.7,
      2,
    );
  });

  it("increases PIA for delayed claiming", () => {
    expect(computeAdjustedBenefit(30000, 1963, 70 * 12)).toBeCloseTo(
      30000 * 1.24,
      2,
    );
  });
});

describe("computeSpousalBenefit — greater-of logic", () => {
  const workerPia = 40000; // the OTHER person's PIA
  const spouseBirthYear = 1963; // claiming spouse — FRA 67

  it("returns the spousal amount when it exceeds the spouse's own benefit", () => {
    // Spouse's own benefit is small; spousal (50% of 40000 = 20000 at FRA) dwarfs it.
    const result = computeSpousalBenefit(
      2000,
      workerPia,
      spouseBirthYear,
      67 * 12, // spouse claims spousal benefit at FRA, no reduction
    );
    expect(result).toBeCloseTo(20000, 2);
  });

  it("returns the spouse's own benefit when it exceeds the spousal amount", () => {
    const result = computeSpousalBenefit(
      25000, // spouse's own benefit already exceeds any spousal amount
      workerPia,
      spouseBirthYear,
      67 * 12,
    );
    expect(result).toBe(25000);
  });

  it("never adds own + spousal — the household gets the greater, not both", () => {
    const ownBenefit = 18000;
    const result = computeSpousalBenefit(
      ownBenefit,
      workerPia,
      spouseBirthYear,
      67 * 12,
    );
    // At FRA, spousal = 50% * 40000 = 20000, which exceeds ownBenefit (18000)
    // -> result should be 20000, NOT 18000 + 20000 = 38000.
    expect(result).toBeCloseTo(20000, 2);
    expect(result).not.toBeCloseTo(ownBenefit + 20000, 2);
  });

  it("applies the spousal early-claiming reduction at the CLAIMING SPOUSE's FRA", () => {
    // FRA 67, claiming spousal at 62 (60 months early) -> 32.5% of PIA total
    // (answer-key ret/S16 works the same reduction).
    const result = computeSpousalBenefit(
      0,
      workerPia,
      spouseBirthYear,
      62 * 12,
    );
    expect(result).toBeCloseTo(workerPia * 0.325, 0);
  });

  it("keys the reduction off the CLAIMING SPOUSE's FRA, not the worker's (mixed-FRA couple)", () => {
    // Claiming spouse born 1962 -> FRA 67; worker born 1954 -> FRA 66.
    // Spouse claims spousal at 62 = 60 months before THEIR FRA (67):
    //   36 * 25/36% + 24 * 5/12% = 25% + 10% = 35% reduction -> 0.65 mult.
    // If it wrongly used the WORKER's FRA (66), that's 48 months early ->
    //   36 * 25/36% + 12 * 5/12% = 30% -> 0.70 mult (would overstate ~7.7%).
    const correct = computeSpousalBenefit(0, workerPia, 1962, 62 * 12);
    expect(correct).toBeCloseTo(workerPia * 0.5 * 0.65, 0);
    // Guard against the old bug's number specifically.
    expect(correct).not.toBeCloseTo(workerPia * 0.5 * 0.7, 0);
  });

  describe("own + excess", () => {
    it("adds up to half the worker's PIA at FRA", () => {
      // Own PIA 12k, worker PIA 48k, both at FRA 67.
      // Own 12000 + excess (24000 - 12000) = 24000.
      const total = computeSpousalBenefit(12000, 48000, 1963, 67 * 12);
      expect(total).toBeCloseTo(24000, 2);
    });

    it("reduces the own benefit and the excess on their own schedules for an early claimer", () => {
      // Own PIA 12k, worker PIA 48k, claim at 62 (FRA 67).
      // Own: 12000 * 0.70 = 8400. Excess: (24000 - 12000) * 0.65 = 7800. Total 16200,
      // where the greater of 8400 and 24000 * 0.65 would be 15600.
      const total = computeSpousalBenefit(12000, 48000, 1963, 62 * 12);
      expect(total).toBeCloseTo(16200, 2);
    });

    it("no spousal top-up when own PIA already exceeds half the worker's PIA", () => {
      // Own PIA 30k > 0.5 * 48k = 24k -> excess is 0 -> just the reduced
      // own benefit (delayed here: claim at 70, FRA 67 -> 1.24).
      const result = computeSpousalBenefit(30000, 48000, 1963, 70 * 12);
      expect(result).toBeCloseTo(30000 * 1.24, 2);
    });
  });
});

describe("pickClaimingAge", () => {
  const candidate = (
    claimingAge: number,
    finalNetWorth: number,
    fails = false,
  ) => ({
    claimingAge,
    adjustedAnnualBenefit: 0,
    finalNetWorth,
    fails,
  });
  const ages = [62, 63, 64, 65, 66, 67, 68, 69, 70];

  it("picks the earliest age when every candidate ties exactly", () => {
    const tied = ages.map((age) => candidate(age, 15_444_776.54));
    expect(pickClaimingAge([...tied].reverse())).toBe(62);
  });

  it("treats a spread under $1 as a tie: the earliest age wins", () => {
    const spread = ages.map((age, i) => candidate(age, 1_000_000 + i * 0.0625));
    expect(pickClaimingAge(spread)).toBe(62);
  });

  it("picks the best when it leads by more than $1", () => {
    const spread = ages.map((age) =>
      candidate(age, age === 68 ? 1_000_005 : 1_000_000),
    );
    expect(pickClaimingAge(spread)).toBe(68);
  });

  it("never picks a failing candidate, and is null when all fail", () => {
    expect(
      pickClaimingAge([
        candidate(62, 2_000_000, true),
        candidate(70, 1_000_000),
      ]),
    ).toBe(70);
    expect(pickClaimingAge([candidate(62, 1, true)])).toBeNull();
  });

  it("never ranks a non-finite final net worth, and is null when none is finite", () => {
    expect(
      pickClaimingAge([
        candidate(62, Number.NaN),
        candidate(65, Number.POSITIVE_INFINITY),
        candidate(70, 1_000_000),
      ]),
    ).toBe(70);
    expect(
      pickClaimingAge([candidate(62, Number.NaN), candidate(70, Number.NaN)]),
    ).toBeNull();
  });
});

describe("sweepClaimingAges", () => {
  const person = { pia: 30000, dateOfBirth: "1963-06-15" };

  it("returns one candidate per default age (62-70 inclusive = 9)", () => {
    const result = sweepOnePerson(makeSingleHousehold(), person);
    expect(result.candidates).toHaveLength(9);
    expect(
      result.candidates.map((c) => c.claimingAge).sort((a, b) => a - b),
    ).toEqual([62, 63, 64, 65, 66, 67, 68, 69, 70]);
  });

  it("each candidate's adjustedAnnualBenefit matches computeAdjustedBenefit directly (no drift between the sweep and a manual single-age run)", () => {
    const result = sweepOnePerson(makeSingleHousehold(), {
      ...person,
      ages: [62, 67, 70],
    });
    for (const candidate of result.candidates) {
      expect(candidate.adjustedAnnualBenefit).toBeCloseTo(
        computeAdjustedBenefit(30000, 1963, candidate.claimingAge * 12),
        2,
      );
    }
  });

  it("honors a caller-supplied subset of ages", () => {
    const result = sweepOnePerson(makeSingleHousehold(), {
      ...person,
      ages: [65, 70],
    });
    expect(
      result.candidates.map((c) => c.claimingAge).sort((a, b) => a - b),
    ).toEqual([65, 70]);
  });

  it("recommends a non-null, non-depleted age for a well-funded household", () => {
    const result = sweepOnePerson(makeSingleHousehold(), person);
    expect(result.recommendedAge).not.toBeNull();
    const recommended = result.candidates.find(
      (c) => c.claimingAge === result.recommendedAge,
    );
    expect(recommended?.fails).toBe(false);
  });

  it("a caller-supplied buildCandidateInput can vary a SPOUSE's entry per candidate age (the mechanism the multi-person router relies on)", () => {
    // Proves the injected builder actually drives what calculateProjection
    // sees, at every candidate age — not just the swept person's own
    // amount. A spouse's entry here is deliberately set to a DIFFERENT
    // amount at each claiming age (spouseAmountForAge), standing in for
    // real spousal-top-up math the router computes via
    // buildSocialSecurityEntries. The two single-age sweeps below (age 62
    // vs 70) must produce DIFFERENT final net worth.
    const base = makeSingleHousehold();
    const spouseAmountForAge = (claimingAge: number) =>
      claimingAge === 62 ? 5000 : 25000;

    function buildCandidateInput(claimingAge: number): ProjectionInput {
      return {
        ...base,
        people: [
          { personId: 1, birthYear: 1963, birthMonth: 6, medicarePartD: true },
          { personId: 2, birthYear: 1965, birthMonth: 1, medicarePartD: true },
        ],
        socialSecurityEntries: [
          {
            personId: 1,
            personName: "Owner",
            annualAmount: computeAdjustedBenefit(30000, 1963, claimingAge * 12),
            startAge: claimingAge,
            birthYear: 1963,
          },
          {
            personId: 2,
            personName: "Spouse",
            annualAmount: spouseAmountForAge(claimingAge),
            startAge: 67,
            birthYear: 1965,
          },
        ],
      };
    }

    const at62 = sweepClaimingAges({
      ...person,
      ages: [62],
      buildCandidateInput,
    });
    const at70 = sweepClaimingAges({
      ...person,
      ages: [70],
      buildCandidateInput,
    });

    expect(at62.candidates).toHaveLength(1);
    expect(at70.candidates).toHaveLength(1);
    expect(at62.candidates[0]!.finalNetWorth).not.toBeCloseTo(
      at70.candidates[0]!.finalNetWorth,
      -3, // differ by at least $500 — proves the spouse-side amount (not
      // just the swept person's own claiming-age adjustment) reached the
      // projection.
    );
  });
});

// One person's adjusted amount runs through the engine as the hand-worked figure does.
describe("PIA wiring equivalence (plan §8) — engine level", () => {
  it("a PIA-derived annualAmount produces an identical projection to manually passing the same pre-computed amount", () => {
    const pia = 30000;
    const birthYear = 1963; // FRA 67
    const claimingAge = 63; // 48 months early
    // Golden literal, NOT computeAdjustedBenefit called a second time — an
    // earlier version of this test called the same function on both sides
    // and only proved calculateProjection is deterministic (f(x) === f(x)).
    // FRA 67, 48 months early: 36mo * 5/9% + 12mo * 5/12% = 20% + 5% = 25%
    // reduction -> 0.75 multiplier (answer-key ret/S3 works the same
    // 48 months).
    const expectedAdjustedAmount = pia * 0.75;

    const base = makeSingleHousehold();
    const paying = (annualAmount: number): ProjectionInput => ({
      ...base,
      socialSecurityEntries: primaryBenefit(base, annualAmount, claimingAge),
    });
    const computedAmount = computeAdjustedBenefit(
      pia,
      birthYear,
      claimingAge * 12,
    );
    expect(computedAmount).toBeCloseTo(expectedAdjustedAmount, 2);
    const resultA = calculateProjection(paying(expectedAdjustedAmount));
    const resultB = calculateProjection(paying(computedAmount));

    expect(resultB.projectionByYear).toEqual(resultA.projectionByYear);
    expect(resultB.retirementDepletionAge).toBe(resultA.retirementDepletionAge);
  });
});

describe("Social Security in the engine (COLA and its tax)", () => {
  const decum = (input: ProjectionInput) =>
    calculateProjection(input).projectionByYear.filter(
      (y): y is EngineDecumulationYear => y.phase === "decumulation",
    );
  const household = ({
    socialSecurityAnnual,
    ssStartAge,
    ...overrides
  }: OneBenefit & Partial<ProjectionInput>): ProjectionInput => {
    const base = makeSingleHousehold();
    return {
      ...base,
      socialSecurityEntries: primaryBenefit(
        base,
        socialSecurityAnnual,
        ssStartAge,
      ),
      ...overrides,
    };
  };

  it("grows with general inflation; in today's dollars it stays as entered", () => {
    const input = household({
      socialSecurityAnnual: 30000,
      ssStartAge: 62,
      inflationRate: 0.03,
    });
    const asOfYear = input.asOfDate.getFullYear();
    const years = decum(input);
    expect(years.length).toBeGreaterThan(10);
    // A retired year 0 is paid for its months left (UD-01): read a year's rate.
    for (const y of years) {
      const yearly = y.ssIncome / (y.proRateFraction ?? 1);
      const today = yearly / Math.pow(1.03, y.year - asOfYear);
      expect(today).toBeCloseTo(30000, 0);
    }
    expect(years[10]!.ssIncome).toBeGreaterThan(years[0]!.ssIncome);
  });

  it("follows the inflation rate, not the Spending raise", () => {
    const year = (postRetirementRaise: number) =>
      decum(
        household({
          socialSecurityAnnual: 30000,
          ssStartAge: 62,
          inflationRate: 0.02,
          postRetirementRaise,
        }),
      )[5]!.ssIncome;
    expect(year(0.04)).toBe(year(0.02));
  });

  it("a benefit before it starts pays nothing; the claim year pays from the birth month", () => {
    const base = household({ socialSecurityAnnual: 30000, ssStartAge: 67 });
    // Born in July: the claim year owes July to December, half a year.
    const years = decum({
      ...base,
      people: base.people.map((p) => ({ ...p, birthMonth: 7 })),
    });
    const asOfYear = base.asOfDate.getFullYear();
    const at = (age: number) => years.find((y) => y.age === age)!;
    const today = (age: number) =>
      at(age).ssIncome /
      Math.pow(1 + base.inflationRate, at(age).year - asOfYear);
    expect(at(66).ssIncome).toBe(0);
    expect(today(67)).toBeCloseTo(15000, 0);
    expect(today(68)).toBeCloseTo(30000, 0);
  });

  it("taxable Social Security is taxed even in a year with no withdrawal", () => {
    // A benefit above spending: the portfolio pays nothing for spending,
    // and the surplus covers the tax — no draw, no shortfall.
    const years = decum(
      household({
        socialSecurityAnnual: 200000,
        ssStartAge: 62,
        annualExpenses: 90000,
        decumulationAnnualExpenses: 90000,
      }),
    );
    const first = years[0]!;
    expect(first.ssTaxCost).toBeGreaterThan(0);
    expect(first.taxCost).toBe(first.ssTaxCost);
    expect(first.totalWithdrawal).toBe(0);
    expect(first.unmetNeed ?? 0).toBe(0);
    expect(first.unmetNeedMaterial).toBe(false);
    expect(first.effectiveTaxRate).toBe(0);
  });

  it("the withdrawal pays what the surplus can't", () => {
    // Benefit a little over spending: its surplus covers part of the tax.
    const y = decum(
      household({
        socialSecurityAnnual: 180000,
        ssStartAge: 62,
        decumulationAnnualExpenses: 179000,
      }),
    )[0]!;
    const surplus = y.ssIncome - y.projectedExpenses;
    expect(surplus).toBeGreaterThan(0);
    expect(y.ssTaxCost).toBeGreaterThan(surplus);
    expect(y.totalWithdrawal).toBeGreaterThan(0);
    expect(y.totalWithdrawal + surplus - y.taxCost).toBeCloseTo(0, 0);
    expect(y.unmetNeedMaterial).toBe(false);
  });

  it("spends the stated amount in a torpedo year: the gross-up and the real year agree", () => {
    // A $30k benefit with a draw through the 50%/85% tiers.
    for (const y of decum(
      household({ socialSecurityAnnual: 30000, ssStartAge: 62 }),
    ).slice(0, 12)) {
      if (y.rmdExcessAmount > 0) continue;
      expect(Math.abs(y.spending - y.projectedExpenses)).toBeLessThan(1);
    }
  });
});
