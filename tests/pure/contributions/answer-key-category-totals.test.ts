/**
 * Answer key, LIM-21: contributions and employer match by category.
 * Worked by hand, never read from `src/`. Invented household only.
 *
 * The rules, and where they come from:
 * - A contribution set as a percent of salary is that percent of the job's
 *   salary a year.
 * - An employer match is figured once per account: the Roth and Traditional
 *   rows of one account are one, combined before the match's cap applies
 *   (DESIGN § One source for each shared figure; a match group is
 *   job/person + account type + parent).
 * - Retirement answers read retirement money only: a Portfolio-parented
 *   contribution counts in the household's totals, never in the retirement
 *   totals (DESIGN § Retirement money and Portfolio money).
 */
import { describe, expect, it } from "vitest";
import { aggregateContributionsByCategory } from "@/lib/pure/contributions/category-totals";
import { cents } from "../../fixtures/answer-key";
import {
  makeContribRow,
  makeJob,
  makeJobSalary,
} from "../../fixtures/contribution-rows";
import { shippedLimits } from "../../helpers/tax-data";

// One job paying 120,000. A 401(k): 2% Traditional (2,400) with a match of
// 100% up to 4% of pay, and 4% Roth (4,800). Combined, 6% of pay passes the
// 4% cap: the match is 120,000 × 4% = 4,800 (Traditional alone would draw
// 2,400). The Roth share is 4,800 ÷ 7,200 = 2/3. A Portfolio brokerage
// takes 5%: 6,000, in the household's totals and not the retirement ones.
describe("answer key: contributions by category (LIM-21)", () => {
  it("contrib/LIM21-totals [LIM-21] one 401(k)'s two rows share one match; Portfolio money stays out of the retirement totals", () => {
    const rows = [
      makeContribRow({
        id: 1,
        contributionValue: "2",
        taxTreatment: "pre_tax",
        employerMatchType: "percent_of_contribution",
        employerMatchValue: "100",
        employerMaxMatchPct: "0.04",
      }),
      makeContribRow({
        id: 2,
        contributionValue: "4",
        taxTreatment: "tax_free",
      }),
      makeContribRow({
        id: 3,
        accountType: "brokerage",
        parentCategory: "Portfolio",
        contributionValue: "5",
        taxTreatment: "after_tax",
      }),
    ];
    const totals = aggregateContributionsByCategory(
      rows,
      [makeJob()],
      [makeJobSalary()],
      shippedLimits(),
    );
    const k = totals.contribByCategory["401k"];
    cents(
      {
        annual: k.annual,
        traditional: k.tradAnnual,
        roth: k.rothAnnual,
        match: totals.employerMatchByCategory["401k"],
        brokerage: totals.contribByCategory.brokerage.annual,
        retirementAnnual:
          totals.retirementOnly.contribByCategory["401k"].annual,
        retirementMatch: totals.retirementOnly.employerMatchByCategory["401k"],
        retirementBrokerage:
          totals.retirementOnly.contribByCategory.brokerage.annual,
      },
      {
        annual: 7_200,
        traditional: 2_400,
        roth: 4_800,
        match: 4_800,
        brokerage: 6_000,
        retirementAnnual: 7_200,
        retirementMatch: 4_800,
        retirementBrokerage: 0,
      },
    );
    expect(k.rothFraction).toBeCloseTo(2 / 3, 10);
  });
});
