/**
 * Answer key, ENG-11: whose account an employer match lands in. Worked by hand
 * from the plan's terms, never read from `src/`. Invented household only.
 *
 * The rules, and where they come from:
 * - A match is earned by one person's contribution to one plan, and is paid
 *   into that person's account in that plan (IRC § 401(m)(4)(A)).
 * - It is pre-tax money even when the contribution is Roth. A Roth match
 *   isn't covered (`plan-exclusions.ts`).
 *
 * Casey earns $95,000 and Drew $70,000. Each puts in 8% and has a 100% match
 * on the first 4% of pay. No raises, no growth, so every whole year is:
 * - Casey: 8% × 95,000 = 7,600 to the Roth side; 4% × 95,000 = 3,800 match, pre-tax.
 * - Drew: 8% × 70,000 = 5,600 and 4% × 70,000 = 2,800 match, both pre-tax.
 * - The household's match is 6,600.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { calculateProjection } from "@/lib/pure/engine/projection";
import type {
  ContributionSpec,
  EngineAccumulationYear,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import { paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";
import { twoEarners } from "../fixtures/two-earners";
import { acct } from "../fixtures/two-person-household";

const CASEY = 1;
const DREW = 2;
const PAY = { [CASEY]: 95_000, [DREW]: 70_000 };
const NO_MATCH = { "401k": 0, "403b": 0, hsa: 0, ira: 0, brokerage: 0 };

const caseyRoth = acct("Casey 401k", "401k", 110_000, CASEY, "taxFree");
const caseyTraditional = acct("Casey 401k", "401k", 110_000, CASEY);
const drewPlan = acct("Drew 401k", "401k", 70_000, DREW);

/** 8% of its person's pay into `account`, with `share` of the household's match. */
const plan = (
  account: ReturnType<typeof acct>,
  personId: 1 | 2,
  share: number,
): Partial<ContributionSpec> => ({
  category: "401k",
  name: account.name,
  taxTreatment: account.taxType === "taxFree" ? "tax_free" : "pre_tax",
  method: "percent_of_salary",
  value: 0.08,
  salaryFraction: PAY[personId]! / 165_000,
  personPayShare: 1,
  baseAnnual: 0.08 * PAY[personId]!,
  personId,
  employerShare: share,
  contributionAccountId: personId,
  account: paysInto(withAccountId(account)),
});

function years(
  casey: ReturnType<typeof acct>,
  overrides: Partial<ProjectionInput> = {},
  more: Partial<ContributionSpec>[] = [],
  moreAccounts: ReturnType<typeof acct>[] = [],
) {
  const match = { ...NO_MATCH, "401k": 6_600 };
  const result = calculateProjection(
    twoEarners(
      {
        currentSalary: 165_000,
        salaryByPerson: PAY,
        salaryGrowthRate: 0,
        salaryGrowthRateByPerson: { [CASEY]: 0, [DREW]: 0 },
        returnRates: [{ label: "0%", rate: 0 }],
        baseYearEmployerMatch: match,
        employerMatchRateByCategory: { ...NO_MATCH, "401k": 0.04 },
        individualAccounts: [casey, drewPlan, ...moreAccounts].map((a) =>
          withAccountId(a),
        ),
        ...overrides,
      },
      [
        plan(casey, CASEY, 3_800 / 6_600),
        plan(drewPlan, DREW, 2_800 / 6_600),
        ...more,
      ],
    ),
  );
  return result.projectionByYear.filter(
    (y): y is EngineAccumulationYear => y.phase === "accumulation",
  );
}

/** What each person's parts of `category` took in: own money and match, by tax type. */
const moneyIn = (
  row: EngineAccumulationYear,
  owner: number,
  taxType: string,
  category = "401k",
) => {
  const parts = row.individualAccountBalances.filter(
    (a) =>
      a.ownerPersonId === owner &&
      a.taxType === taxType &&
      a.category === category,
  );
  return {
    own: parts.reduce((sum, a) => sum + a.contribution, 0),
    match: parts.reduce((sum, a) => sum + a.employerMatch, 0),
  };
};

describe("answer key: a match lands in the account that earns it (ENG-11)", () => {
  it("engine/ENG11-match-roth [ENG-11] a Roth saver's match is on their own pre-tax side", () => {
    const row = years(caseyRoth)[1]!;
    const roth = moneyIn(row, CASEY, "taxFree");
    const caseyPreTax = moneyIn(row, CASEY, "preTax");
    const drew = moneyIn(row, DREW, "preTax");
    cents(
      {
        caseyRothOwn: roth.own,
        caseyRothMatch: roth.match,
        caseyPreTaxOwn: caseyPreTax.own,
        caseyPreTaxMatch: caseyPreTax.match,
        drewOwn: drew.own,
        drewMatch: drew.match,
        household: row.totalEmployer,
      },
      {
        caseyRothOwn: 7_600,
        caseyRothMatch: 0,
        caseyPreTaxOwn: 0,
        caseyPreTaxMatch: 3_800,
        drewOwn: 5_600,
        drewMatch: 2_800,
        household: 6_600,
      },
    );
  });

  it("engine/ENG11-match-traditional [ENG-11] balances don't set the split", () => {
    const row = years(caseyTraditional)[1]!;
    cents(
      {
        casey: moneyIn(row, CASEY, "preTax").match,
        drew: moneyIn(row, DREW, "preTax").match,
      },
      { casey: 3_800, drew: 2_800 },
    );
  });

  // Casey's pay doubles in 2028; the match follows it, Drew's stays.
  it("engine/ENG11-match-raise [ENG-11] each match follows its own person's pay", () => {
    const row = years(caseyRoth, {
      perPersonSalaryOverrides: [
        { personId: CASEY, year: 2028, value: 190_000 },
      ],
    })[2]!;
    cents(
      {
        casey: moneyIn(row, CASEY, "preTax").match,
        drew: moneyIn(row, DREW, "preTax").match,
        household: row.totalEmployer,
      },
      { casey: 7_600, drew: 2_800, household: 10_400 },
    );
  });

  // Casey's employer puts $1,000 in their HSA; Drew's HSA gets none.
  it("engine/ENG11-match-hsa [ENG-11] employer HSA money stays in its own HSA", () => {
    const hsa = (name: string, owner: number) =>
      acct(name, "hsa", 5_000, owner, "hsa");
    const saving = (
      account: ReturnType<typeof acct>,
      personId: number,
      id: number,
      share: number,
    ): Partial<ContributionSpec> => ({
      category: "hsa",
      name: account.name,
      taxTreatment: "hsa",
      method: "fixed_monthly",
      value: 100,
      salaryFraction: 0,
      baseAnnual: 1_200,
      personId,
      employerShare: share,
      matchNeedsContribution: false,
      contributionScaling: "fixed_dollars",
      contributionAccountId: id,
      account: paysInto(withAccountId(account)),
    });
    const caseyHsa = hsa("Casey HSA", CASEY);
    const drewHsa = hsa("Drew HSA", DREW);
    const rows = years(
      caseyRoth,
      {
        baseYearEmployerMatch: { ...NO_MATCH, "401k": 6_600, hsa: 1_000 },
        employerMatchRateByCategory: {
          ...NO_MATCH,
          "401k": 0.04,
          hsa: 1_000 / 165_000,
        },
      },
      [saving(caseyHsa, CASEY, 3, 1), saving(drewHsa, DREW, 4, 0)],
      [caseyHsa, drewHsa],
    );
    cents(
      {
        casey: moneyIn(rows[1]!, CASEY, "hsa", "hsa").match,
        caseyOwn: moneyIn(rows[1]!, CASEY, "hsa", "hsa").own,
        drew: moneyIn(rows[1]!, DREW, "hsa", "hsa").match,
      },
      { casey: 1_000, caseyOwn: 1_200, drew: 0 },
    );
    // Every year, part year 0 included: the accounts hold the household's match.
    for (const row of rows)
      for (const slot of row.slots)
        expect(
          row.individualAccountBalances
            .filter((a) => a.category === slot.category)
            .reduce((sum, a) => sum + a.employerMatch, 0),
          `${row.year} ${slot.category}`,
        ).toBeCloseTo(slot.employerMatch, 2);
  });
});
