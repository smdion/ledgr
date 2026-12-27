/**
 * Answer key, the income tax on payroll money over a limit (ENG-10, ENG-12).
 * Pre-tax pay a plan can't take is wages (IRC § 402(g)(1): an excess deferral
 * is in gross income; § 106(d) and § 223(b) for an HSA's), so its tax comes
 * off before the rest is invested. Roth and after-tax pay is taxed already,
 * and an IRA is paid from taxed money.
 *
 * One invented person, born 1990, Single, earning 150,000 to 2031, 0%
 * returns, inflation and limit growth. Limits: 23,500 to a 401(k), 7,000 to
 * an IRA, 4,300 to an HSA. Brackets are 10% to a top, then 30%, with no
 * deduction, so each tax reads by hand.
 */
import { assert, describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { calculateProjection } from "@/lib/pure/engine";
import { overflowByParent } from "@/lib/pure/engine/overflow-by-parent";
import { overflowAfterTax } from "@/lib/pure/engine/projection-year-handlers/over-limit-tax";
import {
  buildCategoryRecord,
  isOverflowTarget,
  isRetirementMoney,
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
  parent?: "Retirement" | "Portfolio";
}

/** An override from 2026 on that caps the household's 401(k) saving at 10,000. */
const CAPPED: Partial<FixtureInput> = {
  accumulationOverrides: [{ year: 2026, accountCaps: { "401k": 10_000 } }],
};

/** The household saving each of `savings`, with 10% tax to `top` and 30% above. */
function run(
  savings: Saving[],
  top: number,
  overrides: Partial<FixtureInput> = {},
) {
  const rows = savings.map(
    (
      {
        annual,
        limit = annual,
        category = "401k",
        treatment = "pre_tax",
        parent = "Retirement",
      },
      i,
    ) => {
      const account = withAccountId({
        ...acct(`Account ${i + 1}`, category, 0, 1, TAX_TYPE[treatment]),
        parentCategory: parent,
      });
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
        parentCategory: parent,
      };
      return { account, spec };
    },
  );
  const base = household([]).decumulationDefaults.distributionTaxRates;
  const input = household(
    rows.map((r) => r.account),
    {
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
      retirementYear: 2032,
      projectionEndYear: 2032,
      currentSalary: 150_000,
      salaryByPerson: { 1: 150_000 },
      contributionSpecs: rows.map((r) => r.spec),
      ...overrides,
    },
    {
      distributionTaxRates: {
        ...base,
        taxBrackets: [
          { threshold: 0, baseWithholding: 0, rate: 0.1 },
          { threshold: top, baseWithholding: top / 10, rate: 0.3 },
        ],
        standardDeduction: undefined,
      },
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

/** The brokerage money a year's account parts got, by parent. */
function brokerageByParent(yearOf: ReturnType<typeof run>, year: number) {
  const slices = yearOf(year).sliceTotals.filter((s) =>
    isOverflowTarget(s.category),
  );
  const of = (retirement: boolean) =>
    roundToCents(
      sumBy(
        slices.filter(
          (s) => isRetirementMoney(s.parentCategory) === retirement,
        ),
        (s) => s.overflowContribution ?? 0,
      ),
    );
  return { retirement: of(true), portfolio: of(false) };
}

describe("answer key: pre-tax pay over a limit is taxed before it is invested", () => {
  // 33,500 − 23,500 = 10,000 over. Wages are 150,000 − 23,500 = 126,500, all of
  // the 10,000 above 100,000: 30% × 10,000 = 3,000, so 7,000 is invested.
  // 23,500 + 7,000 + 3,000 = the 33,500 set aside.
  it.each([2026, 2027, 2031])(
    "limits/OT-1 [ENG-12] %i: 10,000 over, 3,000 of tax, 7,000 invested",
    (year) => {
      cents(saved(run([{ annual: 33_500 }], 100_000), year), {
        sheltered: 23_500,
        invested: 7_000,
        overflow: 7_000,
      });
    },
  );

  // Wages 126,500 with a bracket top at 121,500: 5,000 at 30% = 1,500 and
  // 5,000 at 10% = 500, so 2,000 of tax and 8,000 invested.
  it("limits/OT-2 [ENG-12] the money is the top of the wages: a bracket edge inside it splits the rate", () => {
    cents(saved(run([{ annual: 33_500 }], 121_500), 2027), {
      sheltered: 23_500,
      invested: 8_000,
      overflow: 8_000,
    });
  });

  it("limits/OT-3 [ENG-12] Roth 401(k) money is taxed already: all 10,000 invested", () => {
    cents(
      saved(run([{ annual: 33_500, treatment: "tax_free" }], 100_000), 2027),
      { sheltered: 23_500, invested: 10_000, overflow: 10_000 },
    );
  });

  // 17,000 − 7,000 = 10,000 over an IRA's limit: paid from taxed money.
  it("limits/OT-4 [ENG-12] an IRA's money over its limit is not taxed twice: all 10,000 invested", () => {
    cents(saved(run([{ annual: 17_000, category: "ira" }], 100_000), 2027), {
      sheltered: 7_000,
      invested: 10_000,
      overflow: 10_000,
    });
  });

  // 14,300 − 4,300 = 10,000 over an HSA's limit; wages 145,700: 3,000 of tax.
  it("limits/OT-5 [ENG-12] an HSA's payroll money over its limit is wages too: 7,000 invested", () => {
    cents(
      saved(
        run([{ annual: 14_300, category: "hsa", treatment: "hsa" }], 100_000),
        2027,
      ),
      { sheltered: 4_300, invested: 7_000, overflow: 7_000 },
    );
  });

  // A Traditional and a Roth row of 23,500 share one limit, so half of each is
  // over: 11,750 of Roth whole, and 11,750 less 30% = 8,225. Together 19,975.
  it("limits/OT-6 [ENG-12] only the Traditional row's money over the shared limit is taxed", () => {
    const yearOf = run(
      [{ annual: 23_500 }, { annual: 23_500, treatment: "tax_free" }],
      100_000,
    );
    expect(saved(yearOf, 2027).invested).toBe(19_975);
  });

  it("limits/OT-7 [ENG-12] with no filing status there is no income tax: all 10,000 invested", () => {
    const yearOf = run([{ annual: 33_500 }], 100_000, {
      filingStatus: undefined,
    });
    expect(saved(yearOf, 2027).invested).toBe(10_000);
  });
});

describe("overflowAfterTax", () => {
  it("leaves the year's money as it was when none of it is untaxed, or no filing status is set", () => {
    const over = overflowByParent(() => 5_000);
    const none = overflowByParent(() => 0);
    const slot = { category: "brokerage", employeeContrib: 10_000 };
    const after = (filingStatus: string | null, untaxed: typeof over) =>
      overflowAfterTax(
        { input: { filingStatus } } as never,
        {} as never,
        {} as never,
        { slots: [slot] } as never,
        over,
        untaxed,
      );
    expect([after("Single", none), after(null, over)]).toEqual([over, over]);
    expect(slot.employeeContrib).toBe(10_000);
  });
});

describe("answer key: the tax keeps each parent's money its own", () => {
  // Each parent's 401(k) row is 33,500; the limit is shared, so each keeps
  // 11,750 and 21,750 is over: 43,500 of tax base at 30%, 15,225 each.
  it("limits/OT-8 [ENG-12] Portfolio's over-limit money pays its own tax into a Portfolio brokerage", () => {
    const yearOf = run(
      [{ annual: 33_500 }, { annual: 33_500, parent: "Portfolio" }],
      50_000,
    );
    cents(brokerageByParent(yearOf, 2027), {
      retirement: 15_225,
      portfolio: 15_225,
    });
  });

  // An account cap of 10,000 on Traditional 20,000: 10,000 over, at 30%.
  it("limits/OT-9 [ENG-10] money over the household's own account cap is taxed the same way", () => {
    const yearOf = run([{ annual: 20_000 }], 100_000, CAPPED);
    cents(saved(yearOf, 2027), {
      sheltered: 10_000,
      invested: 7_000,
      overflow: 7_000,
    });
  });

  // The same cap over Roth 10,000 and Traditional 10,000: each gives up half,
  // so 5,000 is taxed at 30% and 5,000 is not: 3,500 + 5,000.
  it("limits/OT-10 [ENG-10] an account cap over both tax parts taxes the Traditional half only", () => {
    const yearOf = run(
      [{ annual: 10_000 }, { annual: 10_000, treatment: "tax_free" }],
      100_000,
      CAPPED,
    );
    expect(saved(yearOf, 2027).invested).toBe(8_500);
  });
});

describe("answer key: a part year's over-limit money is taxed on the whole year's wages", () => {
  // Wages stay above a top of 20,000 in every case, so the rate is 30%. The
  // Roth twin's overflow is the same money, already taxed.
  const twin = (overrides: Partial<FixtureInput>, year: number) =>
    (["pre_tax", "tax_free"] as const).map((treatment) => {
      const yearOf = run([{ annual: 60_000, treatment }], 20_000, overrides);
      return roundToCents(
        sumBy(
          yearOf(year).sliceTotals.filter((s) => isOverflowTarget(s.category)),
          (s) => s.overflowContribution ?? 0,
        ),
      );
    });

  it("limits/OT-11 [ENG-12] a year 0 from July invests 70% of what Roth money would", () => {
    const [preTax, roth] = twin({ asOfDate: new Date("2026-07-01") }, 2026);
    expect(roth).toBeGreaterThan(1_000);
    expect(preTax).toBeCloseTo(roth! * 0.7, 1);
  });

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

  // 40,000 a year from July: 20,000 went in before, so 3,500 is left and
  // 16,500 is over. The year's wages are 126,500, the 16,500 all above
  // 100,000: 4,950 of tax, 11,550 invested.
  it.each(yearZeroPaths)(
    "limits/OT-13 [ENG-12] from July, 16,500 over is priced once, not twice (%s)",
    (_, path) => {
      const yearOf = run([{ annual: 40_000, limit: 23_500 }], 100_000, {
        ...path,
        asOfDate: new Date("2026-07-01"),
      });
      cents(saved(yearOf, 2026), {
        sheltered: 3_500,
        invested: 11_550,
        overflow: 11_550,
      });
    },
  );

  // 36,500 a year on 110,000 of pay, from October: 27,375 went in before, so
  // the limit is used and all 9,125 is over. The year's wages are 110,000 −
  // 23,500 = 86,500, under 100,000: 10% is 912.50, so 8,212.50 is invested.
  it.each(yearZeroPaths)(
    "limits/OT-14 [ENG-12] from October, with the limit used, wages still leave out the year's 23,500 (%s)",
    (_, path) => {
      const yearOf = run([{ annual: 36_500, limit: 23_500 }], 100_000, {
        ...path,
        asOfDate: new Date("2026-10-01"),
        currentSalary: 110_000,
        salaryByPerson: { 1: 110_000 },
      });
      cents(saved(yearOf, 2026), {
        sheltered: 0,
        invested: 8_212.5,
        overflow: 8_212.5,
      });
    },
  );

  it("limits/OT-12 [ENG-12] a retirement year's nine work months invest 70% of what Roth money would", () => {
    const [preTax, roth] = twin(
      { retirementYear: 2028, retirementYearWorkMonths: { 1: 9 } },
      2028,
    );
    expect(roth).toBeGreaterThan(1_000);
    expect(preTax).toBeCloseTo(roth! * 0.7, 1);
  });
});
