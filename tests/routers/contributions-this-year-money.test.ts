/** The Contributions page's Projected view is this tax year's money, as the cap pass counts it: a
 *  job's rows put in its checks this year, with their match, the savings-rate pay and the
 *  per-paycheck divisor on the same checks. Invented household and amounts only. */
import "./setup-mocks";
import { describe, it, expect, vi, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import {
  adminSession,
  createTestCallerFor,
  seedAppSetting,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { contributionRouter } from "@/server/routers/contribution";
import { shownPeople } from "@/components/contributions/shown-people";
import { savingsRateReadingOf } from "@/lib/pure/contributions/savings-rate-reading";
import { roundToCents } from "@/lib/utils/math";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});

const AS_OF = new Date("2026-03-07T12:00:00");

afterEach(() => vi.useRealTimers());

type RowSpec = {
  /** The row's own columns; `jobId: null` is a row with no job of its own. */
  row?: Parameters<typeof seedContributionAccount>[1];
  /** The Contribution Profile's fields for the row. */
  fields: Record<string, unknown>;
  /** This year's contributions so far, on a tracked account of its own. */
  actual?: string;
  /** The columns of the tracked account it is linked to. */
  tracked?: Parameters<typeof seedPerformanceAccount>[1];
};

/** A tracked 401(k) account holding `actual` of this year's contributions. */
function trackedAccount(
  db: Parameters<typeof seedPerformanceAccount>[0],
  ownerPersonId: number,
  actual: string,
) {
  const performanceAccountId = seedPerformanceAccount(db, {
    ownerPersonId,
    institution: "Example Bank",
  });
  db.insert(sqliteSchema.accountPerformance)
    .values({
      year: 2026,
      institution: "Example Bank",
      accountLabel: "Example 401k",
      performanceAccountId,
      beginningBalance: "0",
      totalContributions: actual,
      employerContributions: "0",
      yearlyGainLoss: "0",
      endingBalance: actual,
      parentCategory: "Retirement",
    } as typeof sqliteSchema.accountPerformance.$inferInsert)
    .run();
  return performanceAccountId;
}

/** One person on a monthly $240,000 job (its columns as given) with the given rows (each on the
 *  job unless it says otherwise); the summary's person. */
async function summaryFor(
  job: Parameters<typeof seedJob>[2],
  rows: readonly RowSpec[],
  /** The day to read it on, the profile the active one: its money in so far is then estimated. */
  activeOn?: Date,
) {
  vi.useFakeTimers({ toFake: ["Date"], now: activeOn ?? AS_OF });
  const ctx = await createTestCaller(adminSession);
  try {
    const alex = await seedPerson(ctx.db, "Alex");
    const jobId = seedJob(ctx.db, alex, {
      annualSalary: "240000",
      payPeriod: "monthly",
      ...job,
    });
    const active = Object.fromEntries(
      rows.map((r) => [
        seedContributionAccount(ctx.db, {
          personId: alex,
          jobId,
          ...(r.actual
            ? { performanceAccountId: trackedAccount(ctx.db, alex, r.actual) }
            : {}),
          ...(r.tracked
            ? {
                performanceAccountId: seedPerformanceAccount(ctx.db, {
                  ownerPersonId: alex,
                  ...r.tracked,
                }),
              }
            : {}),
          ...r.row,
        }),
        r.fields,
      ]),
    );
    const contributionProfileId = seedContributionProfile(ctx.db, {
      name: "This year",
      contributionActiveFields: { contributionAccounts: active },
    });
    if (activeOn) {
      ctx.db
        .delete(sqliteSchema.appSettings)
        .where(eq(sqliteSchema.appSettings.key, SK_ACTIVE_CONTRIB_PROFILE_ID))
        .run();
      seedAppSetting(
        ctx.db,
        SK_ACTIVE_CONTRIB_PROFILE_ID,
        contributionProfileId,
      );
    }
    const summary = await ctx.caller.contribution.computeSummary({
      contributionProfileId,
    });
    return Object.assign(summary.people[0]!, {
      jointAccountTypes: summary.jointAccountTypes,
    });
  } finally {
    ctx.cleanup();
  }
}

/** A $3,500-a-check 401(k) row, matched 50% up to 6% of pay. */
const perCheck401k: RowSpec = {
  row: {
    employerMatchType: "percent_of_contribution",
    employerMatchRate: "0.5",
    employerMaxMatchPct: "0.06",
  },
  fields: { contributionMethod: "fixed_per_period", contributionValue: "3500" },
};

const typeOf = (p: Awaited<ReturnType<typeof summaryFor>>, key: string) =>
  p.accountTypes.find((a) => a.categoryKey === key)!;

describe("the Contributions page's Projected view: this tax year's money", () => {
  // $10,000 paid at a discount d buys $10,000 ÷ (1 − d) of stock.
  it.each([
    ["the account's own 15%", {}, 1_764.71],
    ["a profile's 10% in place of it", { employerMatchRate: "0.1" }, 1_111.11],
    ["a profile's 5% in place of it", { employerMatchRate: "0.05" }, 526.32],
  ])("a stock plan's discount follows %s", async (_, override, worth) => {
    const p = await summaryFor({}, [
      {
        row: {
          accountType: "brokerage",
          subType: "ESPP",
          parentCategory: "Portfolio",
          taxTreatment: "after_tax",
          employerMatchType: "percent_of_contribution",
          employerMatchRate: "0.15",
        },
        fields: {
          contributionMethod: "fixed_annual",
          contributionValue: "10000",
          ...override,
        },
      },
    ]);
    const at = typeOf(p, "espp");
    expect(at.employeeContrib).toBeCloseTo(10_000, 2);
    expect(at.employerMatch).toBeCloseTo(worth, 2);
  });

  // As "+ Add Contribution" saves it: linked to the account, with no sub-type of its own.
  it.each([
    ["a stock plan", "ESPP", "espp", 1_764.71],
    ["a plain brokerage", null, "brokerage", 1_500],
  ])(
    "a contribution with no sub-type counts as its account's kind: %s",
    async (_, subType, key, worth) => {
      const p = await summaryFor({}, [
        {
          row: {
            accountType: "brokerage",
            subType: null,
            parentCategory: "Portfolio",
            taxTreatment: "after_tax",
            employerMatchType: "percent_of_contribution",
            employerMatchRate: "0.15",
          },
          tracked: {
            accountType: "brokerage",
            subType,
            parentCategory: "Portfolio",
          },
          fields: {
            contributionMethod: "fixed_annual",
            contributionValue: "10000",
          },
        },
      ]);
      const at = typeOf(p, key);
      expect(at.employerMatch).toBeCloseTo(worth, 2);
      // Nothing is in yet, so the Year-end estimate still expects all of it.
      expect(at.views.blended.employerMatch).toBeCloseTo(worth, 2);
    },
  );

  // The plan's 10,000 ÷ 0.85 − 10,000 = $1,764.71 and nothing on the brokerage's $5,000. Six of
  // twelve checks: half of each.
  it.each([
    ["all year", {}, 10_000, 1_764.71, 5_000],
    ["on a job ending Jun 30", { endDate: "2026-06-30" }, 5_000, 882.35, 2_500],
  ])(
    "a stock plan's discount leaves a brokerage on the same job alone: %s",
    async (_, job, paid, worth, plain) => {
      const brokerage = {
        accountType: "brokerage",
        parentCategory: "Portfolio",
      } as const;
      const taxable = {
        ...brokerage,
        subType: null,
        taxTreatment: "after_tax",
      } as const;
      const perMonth = (amount: string) => ({
        contributionMethod: "fixed_monthly",
        contributionValue: amount,
      });
      const p = await summaryFor(job, [
        {
          row: {
            ...taxable,
            employerMatchType: "percent_of_contribution",
            employerMatchRate: "0.15",
          },
          tracked: { ...brokerage, subType: "ESPP" },
          fields: perMonth("833.333333"),
        },
        {
          row: taxable,
          tracked: { ...brokerage, subType: null },
          fields: perMonth("416.666667"),
        },
      ]);
      expect(typeOf(p, "espp").employeeContrib).toBeCloseTo(paid, 1);
      expect(typeOf(p, "espp").employerMatch).toBeCloseTo(worth, 1);
      expect(typeOf(p, "brokerage").employeeContrib).toBeCloseTo(plain, 1);
      expect(typeOf(p, "brokerage").employerMatch).toBe(0);
      expect(p.totals.views.projected.totalWithMatch).toBeCloseTo(
        paid + plain + worth,
        1,
      );
    },
  );

  it("a job starting Feb 1 puts in its 11 checks' money, held to the limit", async () => {
    const p = await summaryFor({ startDate: "2026-02-01" }, [perCheck401k]);
    const at = p.accountTypes[0]!;
    expect(at.employeeContrib).toBeCloseTo(24_500, 0);
    expect(at.views.projected.employeeContrib).toBeCloseTo(24_500, 0);
    expect(at.views.projected.fundingPct).toBeCloseTo(1, 3);
    expect(at.employerMatch).toBeCloseTo(600 * 11, 0);
    expect(p.checksThisYear).toBe(11);
    expect(p.totalCompensation).toBeCloseTo(220_000, 2);
    expect(p.totals.views.projected.compensation).toBeCloseTo(220_000, 2);
  });

  it("a job ending Jun 30 puts in its 6 checks' money, under the limit", async () => {
    const p = await summaryFor({ endDate: "2026-06-30" }, [perCheck401k]);
    const at = p.accountTypes[0]!;
    expect(at.employeeContrib).toBeCloseTo(21_000, 2);
    expect(at.views.projected.fundingPct).toBeLessThan(1);
    expect(at.views.projected.fundingPct).toBeCloseTo(21_000 / 24_500, 4);
    // The room left, as a share of this year's pay ($120,000), not a full year's.
    expect(at.views.projected.pctOfSalaryToMax).toBeCloseTo(
      (3_500 / 120_000) * 100,
      2,
    );
    expect(at.employerMatch).toBeCloseTo(3_600, 2);
    expect(p.checksThisYear).toBe(6);
    expect(p.totalCompensation).toBeCloseTo(120_000, 2);
    expect(p.totals.views.projected.retirementWithoutMatch).toBeCloseTo(
      21_000,
      2,
    );
  });

  it("a full-year job is unchanged: 12 checks", async () => {
    const p = await summaryFor({}, [perCheck401k]);
    const at = p.accountTypes[0]!;
    expect(at.employeeContrib).toBeCloseTo(24_500, 0);
    expect(at.employerMatch).toBeCloseTo(7_200, 2);
    expect(p.checksThisYear).toBe(12);
    // ($240,000 − $24,500) ÷ 12
    expect(p.checkRoom).toBeCloseTo(17_958.33, 0);
    expect(p.totalCompensation).toBeCloseTo(240_000, 2);
  });

  it("a December bonus on a job ending Jun 30 is not paid: no bonus money, no bonus pay", async () => {
    const p = await summaryFor(
      {
        endDate: "2026-06-30",
        bonusPercent: "0.10",
        bonusMonth: 12,
        bonusDayOfMonth: 15,
      },
      [
        {
          row: {
            employerMatchType: "percent_of_contribution",
            employerMatchRate: "0.5",
            employerMaxMatchPct: "0.06",
          },
          fields: {
            contributionMethod: "percent_of_salary",
            contributionValue: "5",
            fromBonus: true,
          },
        },
      ],
    );
    const at = p.accountTypes[0]!;
    // 5% of six $20,000 checks; the $24,000 bonus check falls after the job ends.
    expect(at.bonusContrib).toBe(0);
    expect(at.employeeContrib).toBeCloseTo(6_000, 2);
    expect(at.employerMatch).toBeCloseTo(3_000, 2);
    expect(at.views.projected.fundingPct).toBeCloseTo(6_000 / 24_500, 4);
    expect(p.totalCompensation).toBeCloseTo(120_000, 2);
  });

  it("a job-linked monthly row on a job ending Jun 30 puts in its six months", async () => {
    const p = await summaryFor({ endDate: "2026-06-30" }, [
      {
        row: { accountType: "brokerage", parentCategory: "Portfolio" },
        fields: {
          contributionMethod: "fixed_monthly",
          contributionValue: "500",
        },
      },
    ]);
    expect(typeOf(p, "brokerage").employeeContrib).toBeCloseTo(3_000, 2);
  });

  it("a per-check row with no job of its own stays a whole year's", async () => {
    const p = await summaryFor({ endDate: "2026-06-30" }, [
      {
        row: { accountType: "ira", jobId: null, isPayrollDeducted: false },
        fields: {
          contributionMethod: "fixed_per_period",
          contributionValue: "500",
        },
      },
    ]);
    expect(typeOf(p, "ira").employeeContrib).toBeCloseTo(6_000, 2);
  });

  it("a flat HSA employer amount stays whole on a job ending Jun 30", async () => {
    const p = await summaryFor({ endDate: "2026-06-30" }, [
      {
        row: {
          accountType: "hsa",
          taxTreatment: "hsa",
          hsaCoverageType: "self_only",
          employerMatchType: "fixed_annual",
          employerMatchValue: "1000",
        },
        fields: {
          contributionMethod: "fixed_per_period",
          contributionValue: "100",
        },
      },
    ]);
    const hsa = typeOf(p, "hsa");
    expect(hsa.employeeContrib).toBeCloseTo(600, 2);
    expect(hsa.employerMatch).toBeCloseTo(1_000, 2);
  });

  it("a row's bonus-check money counts on the limit its other rows share", async () => {
    const p = await summaryFor(
      { bonusPercent: "0.10", bonusMonth: 12, bonusDayOfMonth: 15 },
      [
        {
          fields: {
            contributionMethod: "percent_of_salary",
            contributionValue: "5",
            fromBonus: true,
          },
        },
        {
          row: { accountType: "403b" },
          fields: {
            contributionMethod: "percent_of_salary",
            contributionValue: "2",
          },
        },
      ],
    );
    const [plan, other] = p.perContribData;
    // 5% of $240,000 and of the $24,000 bonus; the 403(b) takes 2% of the salary alone. Its room
    // on the 402(g) limit they share is what $13,200 leaves.
    expect([plan!.annualAmount, plan!.siblingAnnualTotal]).toEqual([
      13_200, 4_800,
    ]);
    expect([other!.annualAmount, other!.siblingAnnualTotal]).toEqual([
      4_800, 13_200,
    ]);
    // The bonus check pays its own $1,200: ($240,000 − $12,000 − $4,800) ÷ 12.
    expect(p.checkRoom).toBe(18_600);
  });

  it("a row the limit cuts cuts its bonus-check money by the same share", async () => {
    const p = await summaryFor(
      { bonusPercent: "0.10", bonusMonth: 12, bonusDayOfMonth: 15 },
      [
        {
          fields: {
            contributionMethod: "percent_of_salary",
            contributionValue: "12",
            fromBonus: true,
          },
        },
      ],
    );
    const at = p.accountTypes[0]!;
    // 12% of $240,000 and of the $24,000 bonus: $31,680, held to $24,500.
    expect(at.employeeContrib).toBeCloseTo(24_500, 0);
    expect(at.bonusContrib).toBeCloseTo((2_880 * 24_500) / 31_680, 0);
  });

  it("the Year-end estimate adds a job's monthly row only through the job's end month", async () => {
    const p = await summaryFor({ endDate: "2026-06-30" }, [
      {
        fields: {
          contributionMethod: "fixed_monthly",
          contributionValue: "500",
        },
        actual: "1000",
      },
    ]);
    const { projected, blended } = p.accountTypes[0]!.views;
    // Six months at $500; $1,000 in by March, $500 a month through June.
    expect(projected.employeeContrib).toBeCloseTo(3_000, 2);
    expect(blended.employeeContrib).toBeCloseTo(3_000, 2);
  });

  it("the Year-end estimate counts a job's end month by the checks it pays in it", async () => {
    // Paid the 1st and 15th, last day Jun 10: June's check on the 1st, not the 15th's.
    const p = await summaryFor(
      { payPeriod: "semimonthly", endDate: "2026-06-10" },
      [
        {
          fields: {
            contributionMethod: "fixed_monthly",
            contributionValue: "500",
          },
          actual: "1000",
        },
      ],
    );
    const { projected, blended } = p.accountTypes[0]!.views;
    // 11 of 24 checks: $2,750. $1,000 in by March, then March through May and half of June.
    expect(projected.employeeContrib).toBeCloseTo(2_750, 2);
    expect(blended.employeeContrib).toBeCloseTo(2_750, 2);
  });

  it("biweekly, the Year-end estimate equals Projected's 12 of 26 checks", async () => {
    // Paid every other Friday from Jan 2, last day Jun 10: the 12th check is Jun 5.
    const p = await summaryFor(
      {
        payPeriod: "biweekly",
        anchorPayDate: "2026-01-02",
        endDate: "2026-06-10",
      },
      [
        {
          fields: {
            contributionMethod: "fixed_monthly",
            contributionValue: "500",
          },
          actual: "1000",
        },
      ],
    );
    const { projected, blended } = p.accountTypes[0]!.views;
    expect(projected.employeeContrib).toBeCloseTo((6_000 * 12) / 26, 2);
    expect(blended.employeeContrib).toBeCloseTo((6_000 * 12) / 26, 2);
  });

  it("the Year-end estimate keeps a per-check row with no job of its own a whole year's", async () => {
    const p = await summaryFor({ endDate: "2026-06-30" }, [
      {
        row: { jobId: null, isPayrollDeducted: false },
        fields: {
          contributionMethod: "fixed_per_period",
          contributionValue: "500",
        },
        actual: "1000",
      },
    ]);
    const { projected, blended } = p.accountTypes[0]!.views;
    // $500 on each of a year's 12 paydays; $1,000 in by March, 10 paydays left by month.
    expect(projected.employeeContrib).toBeCloseTo(6_000, 2);
    expect(blended.employeeContrib).toBeCloseTo(6_000, 2);
  });

  it("a household joint row stays a whole year's next to a part-year job", async () => {
    const p = await summaryFor({ endDate: "2026-06-30" }, [
      perCheck401k,
      {
        row: {
          accountType: "brokerage",
          parentCategory: "Portfolio",
          personId: null,
          jobId: null,
          ownership: "joint",
          isPayrollDeducted: false,
        },
        fields: {
          contributionMethod: "fixed_monthly",
          contributionValue: "200",
        },
      },
    ]);
    expect(p.jointAccountTypes[0]!.employeeContrib).toBeCloseTo(2_400, 2);
  });
});

describe("the Per paycheck view in a year of 27 paydays (January 1 to December 31)", () => {
  /** 10% of a $3,000 check to a payroll brokerage, matched 15%. */
  const brokerage: RowSpec = {
    row: {
      accountType: "brokerage",
      parentCategory: "Portfolio",
      taxTreatment: "after_tax",
      employerMatchType: "percent_of_contribution",
      employerMatchRate: "0.15",
      employerMaxMatchPct: "0.10",
    },
    fields: {
      contributionMethod: "percent_of_salary",
      contributionValue: "10",
    },
  };
  const k401: RowSpec = { fields: brokerage.fields };
  const biweekly = {
    annualSalary: "78000",
    payPeriod: "biweekly" as const,
    anchorPayDate: "2026-01-01",
  };

  /** Each figure per paycheck, as the page's cards and household totals divide it. */
  async function perPaycheck(
    job: Parameters<typeof seedJob>[2],
    rows: readonly RowSpec[],
    viewMode: "projected" | "blended" | "ytd" = "projected",
  ) {
    const p = await summaryFor({ ...biweekly, ...job }, rows);
    const shown = shownPeople([p], viewMode);
    const { withMatch, withoutMatch } = savingsRateReadingOf(
      { people: [p], jointAccountTypes: [], unknownTypeNotes: [] },
      {
        match: "include",
        includePortfolio: true,
        highIncomeLine: 500_000,
        bars: null,
      },
      { viewMode },
    );
    const [own] = shown.people;
    const cardOf = (key: string) => {
      const card = own!.accountTypes.find((a) => a.categoryKey === key);
      return card?.views[viewMode];
    };
    const totals = own!.totals.views[viewMode];
    const each = (annual: number | undefined) =>
      Math.round(((annual ?? 0) / own!.checksThisYear) * 100) / 100;
    return {
      k401: each(cardOf("401k")?.employeeContrib),
      brokerage: each(cardOf("brokerage")?.employeeContrib),
      match: each(cardOf("brokerage")?.employerMatch),
      total: each(totals.totalWithoutMatch),
      totalWithMatch: each(totals.totalWithMatch),
      household: each(withoutMatch.counted.total),
      householdWithMatch: each(withMatch.counted.total),
    };
  }

  // $300 from each check to each account, and 15% of the brokerage's: $45.
  const both = {
    k401: 300,
    brokerage: 300,
    match: 45,
    total: 600,
    totalWithMatch: 645,
    household: 600,
    householdWithMatch: 645,
  };
  const alone = {
    ...both,
    k401: 0,
    total: 300,
    totalWithMatch: 345,
    household: 300,
    householdWithMatch: 345,
  };

  it("one check's money on each row and in the totals, with a limit or without", async () => {
    expect(await perPaycheck({}, [k401, brokerage])).toEqual(both);
  });

  it("a Year-end estimate on plan reads the same", async () => {
    // Five checks are in by March 7.
    const rows = [
      { ...k401, actual: "1500" },
      { ...brokerage, actual: "1500" },
    ];
    const yearEnd = await perPaycheck({}, rows, "blended");
    expect(yearEnd.brokerage).toBe(300);
    expect(yearEnd.total).toBe(600);
    expect(yearEnd.household).toBe(600);
    // Money so far is divided as it is: 1,500 ÷ 27.
    const soFar = await perPaycheck({}, rows, "ytd");
    expect(soFar.brokerage).toBe(55.56);
  });

  it("a job started February 1", async () => {
    expect(await perPaycheck({ startDate: "2026-02-01" }, [brokerage])).toEqual(
      alone,
    );
  });

  it("a salary over the year's 27 paydays", async () => {
    const paydays = {
      annualSalary: "81000",
      salaryDivisor: "paydays" as const,
    };
    expect(await perPaycheck(paydays, [brokerage])).toEqual(alone);
  });

  it("a flat employer amount is the year's, over its 27 checks", async () => {
    const flat = {
      ...brokerage,
      row: {
        ...brokerage.row,
        employerMatchType: "fixed_annual" as const,
        employerMatchRate: null,
        employerMatchValue: "2600",
      },
    };
    // 2,600 ÷ 27.
    const each = await perPaycheck({}, [flat]);
    expect([each.brokerage, each.match]).toEqual([300, 96.3]);
  });

  // $288 a check to an HSA nothing records, and a flat $950 a year from the employer.
  // By Mar 7, 5 of 27 checks: 1,440 and 950 x 5/27. On Dec 31, all 27: 7,776 and 950.
  it.each([
    ["March 7", AS_OF, [1_440, 175.93]],
    ["December 31", new Date("2026-12-31T12:00:00"), [7_776, 950]],
  ])(
    "a flat employer amount's money in so far on %s, and its year",
    async (_, asOf, soFar) => {
      const p = await summaryFor(
        { ...biweekly, annualSalary: "140000" },
        [
          {
            row: {
              accountType: "hsa",
              parentCategory: "Retirement",
              taxTreatment: "hsa",
              hsaCoverageType: "family",
              employerMatchType: "fixed_annual",
              employerMatchValue: "950",
            },
            fields: {
              contributionMethod: "fixed_per_period",
              contributionValue: "288",
            },
          },
        ],
        asOf,
      );
      const { projected, ytd, blended } = typeOf(p, "hsa").views;
      const moneyOf = (v: typeof ytd) =>
        [v.employeeContrib, v.employerMatch].map(roundToCents);
      expect([ytd, projected, blended].map(moneyOf)).toEqual([
        soFar,
        [7_776, 950],
        [7_776, 950],
      ]);
    },
  );

  it("a monthly row alone, its match held at 3% of pay: one check's $90", async () => {
    const monthly = {
      row: {
        ...brokerage.row,
        employerMatchRate: "1",
        employerMaxMatchPct: "0.03",
      },
      fields: {
        contributionMethod: "fixed_monthly" as const,
        contributionValue: "500",
      },
    };
    // $6,000 a year ÷ 27.
    const each = await perPaycheck({}, [monthly]);
    expect([each.brokerage, each.match]).toEqual([222.22, 90]);
  });
});
