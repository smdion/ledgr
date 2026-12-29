/**
 * Answer key, money over a limit (ENG-10, ENG-12). A contribution stops at its
 * IRS limit: the rest is pay, and nothing of it is saved. Money over the
 * household's own cap on an account is still saved, in brokerage. Pre-tax pay
 * the account doesn't take is wages (IRC § 402(g)(1); § 106(d) for an HSA's),
 * so its tax comes off before the rest is invested. Roth and after-tax pay is
 * taxed already, and an IRA is paid from taxed money.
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
  parent?: "Retirement" | "Portfolio";
}

/** An override from 2026 on that caps the household's saving in each account named. */
const cappedAt = (
  accountCaps: Partial<Record<AccountCategory, number>>,
): Partial<FixtureInput> => ({
  accumulationOverrides: [{ year: 2026, accountCaps }],
});
const CAPPED = cappedAt({ "401k": 10_000 });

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
      const yearOf = run([saving], 100_000);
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
    const yearOf = run(
      [{ annual: 23_500 }, { annual: 23_500, treatment: "tax_free" }],
      100_000,
    );
    cents(saved(yearOf, 2027), {
      sheltered: 23_500,
      invested: 0,
      overflow: 0,
    });
  });
});

describe("answer key: pre-tax pay over an account cap is taxed before it is invested", () => {
  // 20,000 over a cap of 10,000: wages 140,000 with a bracket top at 135,000,
  // so 5,000 at 30% = 1,500 and 5,000 at 10% = 500: 8,000 invested.
  it("limits/OT-2 [ENG-12] the money is the top of the wages: a bracket edge inside it splits the rate", () => {
    cents(saved(run([{ annual: 20_000 }], 135_000, CAPPED), 2027), {
      sheltered: 10_000,
      invested: 8_000,
      overflow: 8_000,
    });
  });

  it("limits/OT-3 [ENG-12] Roth 401(k) money is taxed already: all 10,000 invested", () => {
    const roth = run(
      [{ annual: 20_000, treatment: "tax_free" }],
      100_000,
      CAPPED,
    );
    cents(saved(roth, 2027), {
      sheltered: 10_000,
      invested: 10_000,
      overflow: 10_000,
    });
  });

  // 7,000 − 2,000 = 5,000 over an IRA's cap: paid from taxed money.
  it("limits/OT-4 [ENG-12] an IRA's money over its cap is not taxed twice: all 5,000 invested", () => {
    const ira = run(
      [{ annual: 7_000, category: "ira" }],
      100_000,
      cappedAt({ ira: 2_000 }),
    );
    cents(saved(ira, 2027), {
      sheltered: 2_000,
      invested: 5_000,
      overflow: 5_000,
    });
  });

  // 4,300 − 1,300 = 3,000 over an HSA's cap; wages 148,700: 900 of tax.
  it("limits/OT-5 [ENG-12] an HSA's payroll money over its cap is wages too: 2,100 invested", () => {
    const hsa = run(
      [{ annual: 4_300, category: "hsa", treatment: "hsa" }],
      100_000,
      cappedAt({ hsa: 1_300 }),
    );
    cents(saved(hsa, 2027), {
      sheltered: 1_300,
      invested: 2_100,
      overflow: 2_100,
    });
  });

  it("limits/OT-7 [ENG-12] with no filing status there is no income tax: all 10,000 invested", () => {
    const yearOf = run([{ annual: 20_000 }], 100_000, {
      ...CAPPED,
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
  // One cap of 10,000, filled by Portfolio's 15,000 first: 5,000 of it is over,
  // and all of Retirement's 5,000. 10,000 of tax base at 30%: 3,500 each.
  it("limits/OT-8 [ENG-12] Portfolio's money over the cap pays its own tax into a Portfolio brokerage", () => {
    const yearOf = run(
      [{ annual: 5_000 }, { annual: 15_000, parent: "Portfolio" }],
      50_000,
      CAPPED,
    );
    cents(brokerageByParent(yearOf, 2027), {
      retirement: 3_500,
      portfolio: 3_500,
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

describe("answer key: a part year's money over a limit", () => {
  // Wages stay above a top of 20,000 in every case, so the rate is 30%. The
  // Roth twin's overflow is the same money, already taxed.
  const twin = (overrides: Partial<FixtureInput>, year: number) =>
    (["pre_tax", "tax_free"] as const).map((treatment) => {
      const yearOf = run([{ annual: 20_000, treatment }], 20_000, {
        ...CAPPED,
        ...overrides,
      });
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

  // 40,000 a year from July: 20,000 went in before, so 3,500 is left under the
  // IRS limit, and the other 16,500 is pay.
  it.each(yearZeroPaths)(
    "limits/OT-13 [ENG-12] from July, only the 3,500 left is saved (%s)",
    (_, path) => {
      const yearOf = run([{ annual: 40_000, limit: 23_500 }], 100_000, {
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
      const yearOf = run([{ annual: 36_500, limit: 23_500 }], 100_000, {
        ...path,
        asOfDate: new Date("2026-10-01"),
      });
      cents(saved(yearOf, 2026), { sheltered: 0, invested: 0, overflow: 0 });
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
