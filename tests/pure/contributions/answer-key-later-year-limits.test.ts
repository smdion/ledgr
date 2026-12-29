/**
 * Answer key through the engine: a later year's IRA money stays within pay
 * (IRC 219(b)(1)), and a 401(k)'s is held to the employee limit alone: the
 * total limit on employee and employer money (415(c)) isn't checked. Worked
 * by hand from invented pay and limits, with no limit growth.
 */
import { describe, expect, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { capSpecMoney } from "@/lib/pure/engine/spec-caps";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import { buildCategoryRecord } from "@/lib/config/account-types";
import { cents } from "../../fixtures/answer-key";
import { acct, household } from "../fixtures/two-person-household";
import { makeContributionSpec, paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";

const ann401k = withAccountId(acct("Ann 401k", "401k", 0, 1));
const annIra = withAccountId(acct("Ann IRA", "ira", 0, 1));
const annBrokerage = withAccountId(
  acct("Ann Brokerage", "brokerage", 0, 1, "afterTax"),
);

const limits = {
  "401k_employee_limit": 24_500,
  "401k_catchup_limit": 8_000,
  "401k_super_catchup_limit": 11_250,
  "401k_total_additions_limit": 72_000,
  ira_limit: 7_500,
};

/** Ann's row into `account`: a fixed `dollars` a year. */
const row = (
  account: typeof ann401k,
  category: ContributionSpec["category"],
  dollars: number,
) =>
  makeContributionSpec({
    contributionAccountId: 1,
    category,
    account: paysInto(account),
    name: account.name,
    method: "fixed_annual",
    value: dollars,
    baseAnnual: dollars,
    taxTreatment: "pre_tax",
    personId: 1,
    contributionScaling: "fixed_dollars",
    parentCategory: "Retirement",
    employerShare: 1,
  });

describe("answer key: a later year's limits", () => {
  it("limits/L415-dollars [LIM-06] 60,000 of employer money doesn't cut a 24,500 deferral", () => {
    const { capped } = capSpecMoney([row(ann401k, "401k", 24_500)], [24_500], {
      ctx: { taxYear: 2030, filingStatus: "Single", limits },
      people: [{ id: 1, birthYear: 1990 }],
      employerMatch: buildCategoryRecord((c) => (c === "401k" ? 60_000 : 0)),
      wagesByPerson: new Map([[1, 200_000]]),
    });
    cents(capped[0]!.cappedAnnual, 24_500);
    expect(capped[0]!.reason).toBeNull();
  });

  it("limits/HSm-ENG [LIM-08] working past 65 with Medicare from March 2028: 5,400, then January and February's 900, then none (IRC 223(b)(7))", () => {
    // Self-only at 55 or more: 4,400 + 1,000 = 5,400 a year, 450 a month.
    const annHsa = withAccountId(acct("Ann HSA", "hsa", 0, 1, "hsa"));
    const result = calculateProjection(
      household([annHsa, annBrokerage], {
        asOfDate: new Date("2026-01-01"),
        currentAge: 65,
        birthYear: 1961,
        perPersonBirthYears: [1961],
        socialSecurityEntries: [
          {
            personId: 1,
            personName: "Ann",
            birthYear: 1961,
            startAge: 70,
            annualAmount: 0,
          },
        ],
        filingStatus: "Single",
        retirementYear: 2031,
        projectionEndYear: 2032,
        currentSalary: 100_000,
        salaryPersonId: 1,
        irsLimitCaps: {
          filingStatus: "Single",
          limits: { hsa_individual_limit: 4_400, hsa_catchup_limit: 1_000 },
          limitsYear: 2026,
          earlierLimits: [],
          held: [],
          people: [
            {
              id: 1,
              birthYear: 1961,
              medicareStart: { year: 2028, month: 3 },
            },
          ],
          accounts: [
            { personId: 1, accountType: "hsa", hsaCoverageType: "self_only" },
          ],
        },
        contributionSpecs: [
          {
            ...row(annHsa, "hsa", 5_400),
            taxTreatment: "hsa",
            hsaCoverageType: "self_only",
          },
        ],
      }),
    );
    const saved = (year: number) =>
      result.projectionByYear
        .find((r) => r.year === year)!
        .individualAccountBalances.find((a) => a.name === annHsa.name)!
        .contribution;
    cents(
      { y2027: saved(2027), y2028: saved(2028), y2029: saved(2029) },
      { y2027: 5_400, y2028: 900, y2029: 0 },
    );
  });

  it("limits/L219-ENG [LIM-06] a one-earner household's IRA stays within its pay (IRC 219(b)(1)): 5,000 of 7,000", () => {
    const pay = 5_000;
    const result = calculateProjection(
      household([annIra, annBrokerage], {
        asOfDate: new Date("2026-01-01"),
        currentAge: 36,
        birthYear: 1990,
        perPersonBirthYears: [1990],
        socialSecurityEntries: [
          {
            personId: 1,
            personName: "Ann",
            birthYear: 1990,
            startAge: 70,
            annualAmount: 0,
          },
        ],
        filingStatus: "Single",
        retirementYear: 2030,
        projectionEndYear: 2031,
        currentSalary: pay,
        // What a one-earner payload sends.
        salaryPersonId: 1,
        irsLimitCaps: {
          filingStatus: "Single",
          limits,
          limitsYear: 2026,
          earlierLimits: [],
          held: [],
          people: [{ id: 1, birthYear: 1990 }],
          accounts: [
            { personId: 1, accountType: "ira", hsaCoverageType: null },
          ],
        },
        contributionSpecs: [row(annIra, "ira", 7_000)],
      }),
    );
    const saved = (year: number) =>
      result.projectionByYear
        .find((r) => r.year === year)!
        .individualAccountBalances.find((a) => a.name === annIra.name)!
        .contribution;
    cents(
      { y2027: saved(2027), y2028: saved(2028) },
      { y2027: 5_000, y2028: 5_000 },
    );
  });
});
