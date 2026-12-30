/**
 * Answer key, money over a limit (ENG-10, ENG-12, LIM-04). A contribution stops
 * at its IRS limit: the rest is pay, and nothing of it is saved. So the 60-63
 * catch-up's room (IRC § 414(v)(2)(E)) goes back to pay at 64.
 *
 * One invented person, born 1990, Single, earning 150,000 to 2031, 0%
 * returns, inflation and limit growth. Limits: 23,500 to a 401(k), 7,000 to
 * an IRA, 4,300 to an HSA.
 */
import { assert, describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { calculateProjection } from "@/lib/pure/engine";
import {
  buildCategoryRecord,
  isOverflowTarget,
} from "@/lib/config/account-types";
import type { AccountCategory } from "@/lib/config/account-types";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import { roundToCents, sumBy } from "@/lib/utils/math";
import {
  makeAccumulationDefaults,
  paysInto,
} from "../fixtures/engine-fixtures";
import { acct, household } from "../fixtures/two-person-household";
import { withAccountId, type FixtureInput } from "../fixtures/engine-input";
import { noteTexts } from "../../helpers/note-texts";

type TaxTreatment = ContributionSpec["taxTreatment"];

const TAX_TYPE = {
  pre_tax: "preTax",
  tax_free: "taxFree",
  hsa: "hsa",
  after_tax: "afterTax",
} as const satisfies Record<TaxTreatment, string>;

interface Saving {
  annual: number;
  /** The year's limit on it, when it asks more: year 0's months then stop at the limit. */
  limit?: number;
  category?: AccountCategory;
  treatment?: TaxTreatment;
}

/** The household saving each of `savings`. */
function run(
  savings: Saving[],
  overrides: Partial<FixtureInput> = {},
  birthYear = 1990,
) {
  const rows = savings.map(
    (
      { annual, limit = annual, category = "401k", treatment = "pre_tax" },
      i,
    ) => {
      const account = withAccountId(
        acct(`Account ${i + 1}`, category, 0, 1, TAX_TYPE[treatment]),
      );
      const spec: ContributionSpec = {
        category,
        name: account.name,
        method: "fixed_annual",
        value: limit,
        salaryFraction: 1,
        baseAnnual: limit,
        ...(limit < annual && {
          configured: { value: annual, baseAnnual: annual },
        }),
        taxTreatment: treatment,
        personId: 1,
        allocationPriority: i,
        contributionScaling: "fixed_amount",
        contributionAccountId: i + 1,
        account: paysInto(account),
      };
      return { account, spec };
    },
  );
  const input = household(
    rows.map((r) => r.account),
    {
      asOfDate: new Date("2026-01-01"),
      currentAge: 2026 - birthYear,
      birthYear,
      perPersonBirthYears: [birthYear],
      socialSecurityEntries: [
        {
          personId: 1,
          personName: "Ann",
          birthYear,
          startAge: 70,
          annualAmount: 0,
        },
      ],
      filingStatus: "Single",
      retirementYear: 2032,
      projectionEndYear: 2032,
      currentSalary: 150_000,
      salaryByPerson: { 1: 150_000 },
      contributionSpecs: rows.map((r) => r.spec),
      ...overrides,
    },
  );
  const result = calculateProjection(input);
  return (year: number) => {
    const row = result.projectionByYear.find((r) => r.year === year);
    assert(row, `no ${year} row`);
    return row;
  };
}

/** A working year's saving by account type, its brokerage money and overflow. */
function saved(yearOf: ReturnType<typeof run>, year: number) {
  const row = yearOf(year);
  assert(row.phase === "accumulation", `${year} is a working year`);
  const inTarget = (target: boolean) =>
    roundToCents(
      sumBy(
        row.slots.filter((s) => isOverflowTarget(s.category) === target),
        (s) => s.employeeContrib,
      ),
    );
  return {
    sheltered: inTarget(false),
    invested: inTarget(true),
    overflow: row.overflowToBrokerage,
  };
}

describe("answer key: a contribution stops at its IRS limit, and the rest is pay", () => {
  // 33,500 wanted, 23,500 allowed; 17,000 and 7,000 to an IRA; 14,300 and
  // 4,300 to an HSA. Nothing over goes anywhere.
  const over: [string, Saving, number][] = [
    ["a 401(k)", { annual: 33_500 }, 23_500],
    ["a Roth 401(k)", { annual: 33_500, treatment: "tax_free" }, 23_500],
    ["an IRA", { annual: 17_000, category: "ira" }, 7_000],
    ["an HSA", { annual: 14_300, category: "hsa", treatment: "hsa" }, 4_300],
  ];
  it.each(over)(
    "limits/OT-1 [ENG-12] %s in year 0 and later",
    (_, saving, limit) => {
      const yearOf = run([saving]);
      for (const year of [2026, 2027, 2031])
        cents(saved(yearOf, year), {
          sheltered: limit,
          invested: 0,
          overflow: 0,
        });
    },
  );

  // A Traditional and a Roth row of 23,500 share one limit: 11,750 each.
  it("limits/OT-6 [ENG-12] two rows over the limit they share", () => {
    const yearOf = run([
      { annual: 23_500 },
      { annual: 23_500, treatment: "tax_free" },
    ]);
    cents(saved(yearOf, 2027), {
      sheltered: 23_500,
      invested: 0,
      overflow: 0,
    });
  });
});

describe("answer key: a part year's money over a limit", () => {
  /** Year 0 sized from the rows, or from the paycheck's own amounts (both Traditional). */
  const yearZeroPaths: [string, Partial<FixtureInput>][] = [
    ["the rows", {}],
    [
      "the paycheck",
      {
        baseYearContributions: buildCategoryRecord((c) =>
          c === "401k" ? 23_500 : 0,
        ),
        baseYearEmployerMatch: buildCategoryRecord(() => 0),
        accumulationDefaults: makeAccumulationDefaults({
          contributionRate: 0,
          taxSplits: { "401k": 0, ira: 0 },
        }),
      },
    ],
  ];

  // 40,000 a year from July: 20,000 went in before, so 3,500 is left under the
  // IRS limit, and the other 16,500 is pay.
  it.each(yearZeroPaths)(
    "limits/OT-13 [ENG-12] from July, only the 3,500 left is saved (%s)",
    (_, path) => {
      const yearOf = run([{ annual: 40_000, limit: 23_500 }], {
        ...path,
        asOfDate: new Date("2026-07-01"),
      });
      cents(saved(yearOf, 2026), {
        sheltered: 3_500,
        invested: 0,
        overflow: 0,
      });
      expect(noteTexts(yearOf(2026).warnings)).toEqual([
        "401K contributions over the IRS limit (joint) — they stop at the limit, so $16,500 isn't saved",
      ]);
    },
  );

  // 36,500 a year from October: 27,375 went in before, so the limit is used.
  it.each(yearZeroPaths)(
    "limits/OT-14 [ENG-12] from October, with the limit used, nothing is saved (%s)",
    (_, path) => {
      const yearOf = run([{ annual: 36_500, limit: 23_500 }], {
        ...path,
        asOfDate: new Date("2026-10-01"),
      });
      cents(saved(yearOf, 2026), { sheltered: 0, invested: 0, overflow: 0 });
    },
  );
});

describe("answer key through the engine: the 60-63 catch-up", () => {
  // Born 1966 (60 in 2026), a fixed 34,750 a year. The catch-up is 7,500, or
  // 11,250 at 60-63 in its place. Ages 60-63 (2026-2029): 23,500 + 11,250 =
  // 34,750, so all of it fits. At 64 (2030) the limit is 23,500 + 7,500 =
  // 31,000, and the other 3,750 stays in the pay.
  it("limits/LIM04-ENG [LIM-04] 60-63 holds 34,750 in the 401(k); at 64 it stops at 31,000", () => {
    const yearOf = run([{ annual: 34_750 }], {}, 1966);
    const stops = (sheltered: number) => ({
      sheltered,
      invested: 0,
      overflow: 0,
    });
    cents(saved(yearOf, 2026), stops(34_750));
    cents(saved(yearOf, 2029), stops(34_750));
    cents(saved(yearOf, 2030), stops(31_000));
    cents(saved(yearOf, 2031), stops(31_000));
  });
});
