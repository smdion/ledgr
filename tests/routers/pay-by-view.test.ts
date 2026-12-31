/** A person's year in the header's three views, from what is typed to the figures the Dashboard,
 *  Paycheck and What-If show. Worked by hand from the 2026 Single figures: a $16,100 standard
 *  deduction (Rev. Proc. 2025-32), 10% to $12,400, 12% to $50,400, 22% to $105,700, and FICA at
 *  7.65%. November 1, 2026: 21 of 24 semimonthly checks are paid. */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as s from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import {
  atFullYearPay,
  buildMilestoneInput,
  householdLimits,
  limitRoomLeft,
} from "@/lib/pure/advice/milestones/input";
import { householdWithheldSoFar } from "@/lib/pure/paycheck/year-schedule";
import { sumBy } from "@/lib/utils/math";
import { contributionRouter } from "@/server/routers/contribution";
import { milestonesRouter } from "@/server/routers/milestones";
import { paycheckRouter } from "@/server/routers/paycheck";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  milestones: milestonesRouter,
  paycheck: paycheckRouter,
});
type T = Awaited<ReturnType<typeof createTestCaller>>;
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups.splice(0)) c();
  vi.useRealTimers();
});

const setting = (t: T, key: string, value: unknown) =>
  t.db
    .insert(s.appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: s.appSettings.key, set: { value } })
    .run();

/** The accounts' active percents of pay, by row id. */
const activate = (t: T, percents: [number, string][]) =>
  setting(
    t,
    SK_ACTIVE_CONTRIB_PROFILE_ID,
    seedContributionProfile(t.db, {
      contributionActiveFields: {
        contributionAccounts: Object.fromEntries(
          percents.map(([id, contributionValue]) => [
            String(id),
            { contributionValue, contributionMethod: "percent_of_salary" },
          ]),
        ),
      },
    } as never),
  );

async function openSingle() {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 1, 12) });
  const t = await createTestCaller();
  cleanups.push(t.cleanup);
  setting(t, "tax_filing_status", "Single");
  return t;
}

const summaryOf = async (t: T, picked?: number) => {
  const summary = await t.caller.paycheck.computeSummary(
    picked === undefined ? undefined : { taxYearOverride: picked },
  );
  return { summary, years: summary.people[0]!.years! };
};

/** The first person's own contributions in each view, to the dollar, and the limit on them. */
async function contributionsOf(t: T, picked?: number) {
  const { people } = await t.caller.contribution.computeSummary(
    picked === undefined ? undefined : { taxYearOverride: picked },
  );
  const cards = people[0]!.accountTypes;
  const total = (read: (card: (typeof cards)[number]) => number) =>
    Math.round(sumBy(cards, read));
  return {
    projected: total((c) => c.employeeContrib),
    yearEnd: total((c) => c.views.blended.employeeContrib),
    soFar: total((c) => c.views.ytd.employeeContrib),
    limit: Math.max(...cards.map((c) => c.limit)),
  };
}

/** What the Dashboard's Budget & Spending card reads: a full year at today's rate. */
async function fullYearOf(t: T) {
  const input = { isFullYear: true };
  const pay = await t.caller.paycheck.computeSummary(input);
  const { people } = await t.caller.contribution.computeSummary(input);
  return {
    gross: pay.householdIncome!.gross,
    net: pay.householdIncome!.netRegular + pay.householdIncome!.netBonus,
    federalTax: Math.round(pay.householdTax!.federalTax),
    contributions: Math.round(
      sumBy(people[0]!.accountTypes, (card) => card.employeeContrib),
    ),
  };
}

/** The Dashboard's Retirement card's room, and what Milestones says is left. */
const roomOf = async (t: T) =>
  limitRoomLeft(householdLimits(await t.caller.contribution.computeSummary()));

describe("Cara: $120,000, her 401(k) raised from 5% to 20% on November 1", () => {
  const cara = async (picked?: number) => summaryOf(await openCara(), picked);

  async function openCara() {
    const t = await openSingle();
    const personId = await seedPerson(t.db, "Cara", "1989-05-05");
    const jobId = seedJob(t.db, personId, {
      annualSalary: "120000",
      payPeriod: "semimonthly",
      w4FilingStatus: "Single",
    });
    const account = {
      institution: "Example Bank",
      accountLabel: "Cara 401k",
      ownerPersonId: personId,
    };
    const performanceAccountId = seedPerformanceAccount(t.db, {
      ...account,
      accountType: "401k",
    });
    // 21 checks at 5% of $5,000.
    t.db
      .insert(s.accountPerformance)
      .values({
        ...account,
        year: 2026,
        beginningBalance: "0",
        totalContributions: "5250.00",
        figuresThrough: "2026-11-01",
        yearlyGainLoss: "0",
        endingBalance: "5250.00",
        parentCategory: "Retirement",
        performanceAccountId,
      })
      .run();
    const id = seedContributionAccount(t.db, {
      personId,
      jobId,
      performanceAccountId,
      accountType: "401k",
    });
    activate(t, [[id, "20"]]);
    return t;
  }

  it("a full year at today's rate is Projected's year; the limit's room counts the money in", async () => {
    const t = await openCara();
    expect(await fullYearOf(t)).toEqual({
      gross: 120_000,
      net: 74_530.08,
      federalTax: 12_290,
      contributions: 24_000,
    });
    // $24,500 less the $5,250 in and three checks of $1,000.
    expect(await roomOf(t)).toBeCloseTo(16_250, 2);
  });

  it("2027 picked: Projected and Year-end are 20% on all 24 checks", async () => {
    const { summary, years } = await cara(2027);
    // Taxable $79,400 (a $16,600 deduction): $5,987 + 22% of $27,375 = $12,009.50, $500.40 a
    // check. $5,000 - $1,000 - $500.40 - $382.50 = $3,117.10.
    for (const year of [years.projected, years.blended])
      expect(year).toMatchObject({
        gross: 120_000,
        preTax: 24_000,
        net: 74_810.4,
        checks: [{ salary: 120_000, count: 24 }],
      });
    expect(summary.householdTax!.federalTax).toBeCloseTo(12_009.5, 2);
  });

  it("Projected: 20% on all 24 checks", async () => {
    const { summary, years } = await cara();
    // $5,000 - $1,000 - $512.08 federal - $382.50 FICA = $3,105.42 a check.
    expect(years.projected).toMatchObject({
      gross: 120_000,
      preTax: 24_000,
      net: 74_530.08,
      checks: [{ salary: 120_000, count: 24 }],
    });
    // Taxable $79,900: $1,240 + $4,560 + 22% of $29,500.
    expect(summary.projectedTax!.federalTax).toBeCloseTo(12_290, 2);
    expect(
      summary.projectedTax!.ficaSS + summary.projectedTax!.ficaMedicare,
    ).toBeCloseTo(9_180, 2);
    expect(summary.householdIncomeViews!.projected.net).toBe(74_530.08);
  });

  it("Year-end: the $5,250 in, and three checks at 20%", async () => {
    const { summary, years } = await cara();
    expect(years.blended).toMatchObject({ preTax: 8_250, net: 86_814.96 });
    // Taxable $95,650: $1,240 + $4,560 + 22% of $45,250.
    expect(summary.householdTax!.federalTax).toBeCloseTo(15_755, 2);
  });

  it("Year to date: what 21 checks at 5% paid and withheld", async () => {
    const { summary, years } = await cara();
    // $5,000 - $250 - $677.08 federal - $382.50 FICA = $3,690.42 a check.
    expect(years.ytd).toMatchObject({
      gross: 105_000,
      preTax: 5_250,
      federal: 14_218.68,
      fica: 8_032.5,
      net: 77_498.82,
      checks: [{ salary: 120_000, count: 21 }],
    });
    expect(householdWithheldSoFar(summary.people)).toEqual({
      federal: 14_218.68,
      fica: 8_032.5,
    });
  });
});

describe("Sam: an $80,000 job to June 30, a $100,000 one from July 1, 10% into each 401(k)", () => {
  const sam = async (picked?: number) => summaryOf(await openSam(), picked);

  /** `recorded2025`: what First Co's 401(k) took in 2025, closed in Performance. */
  async function openSam({ recorded2025 }: { recorded2025?: string } = {}) {
    const t = await openSingle();
    const personId = await seedPerson(t.db, "Sam", "1989-05-05");
    const at = (
      employerName: string,
      annualSalary: string,
      dates: { startDate: string; endDate?: string },
      performanceAccountId?: number,
    ) => {
      const jobId = seedJob(t.db, personId, {
        employerName,
        annualSalary,
        payPeriod: "semimonthly",
        w4FilingStatus: "Single",
        ...dates,
      });
      return seedContributionAccount(t.db, {
        personId,
        jobId,
        accountType: "401k",
        ...(performanceAccountId !== undefined && { performanceAccountId }),
      });
    };
    const account = {
      institution: "Example Bank",
      accountLabel: "First Co 401k",
      ownerPersonId: personId,
    };
    const firstAccount =
      recorded2025 === undefined
        ? undefined
        : seedPerformanceAccount(t.db, { ...account, accountType: "401k" });
    if (recorded2025 !== undefined && firstAccount !== undefined)
      t.db
        .insert(s.accountPerformance)
        .values({
          ...account,
          year: 2025,
          beginningBalance: "0",
          totalContributions: recorded2025,
          figuresThrough: "2025-12-31",
          isFinalized: true,
          yearlyGainLoss: "0",
          endingBalance: recorded2025,
          parentCategory: "Retirement",
          performanceAccountId: firstAccount,
        })
        .run();
    const first = at(
      "First Co",
      "80000",
      { startDate: "2020-01-01", endDate: "2026-06-30" },
      firstAccount,
    );
    const second = at("Second Co", "100000", { startDate: "2026-07-01" });
    activate(t, [
      [first, "10"],
      [second, "10"],
    ]);
    return t;
  }

  it("2027 picked: the current job's 24 checks, none paid, and nothing of the first job", async () => {
    const { summary, years } = await sam(2027);
    // Taxable $73,400 (a $16,600 deduction): $5,987 + 22% of $21,375 = $10,689.50, $445.40 a
    // check. $4,166.67 - $416.67 - $445.40 - $318.75 = $2,985.85.
    for (const year of [years.projected, years.blended])
      expect(year).toMatchObject({
        gross: 100_000.08,
        preTax: 10_000.08,
        net: 71_660.4,
        checks: [{ salary: 100_000, count: 24 }],
      });
    expect(summary.householdTax!.federalTax).toBeCloseTo(10_689.5, 0);
    expect(summary.people[0]!.job!.employerName).toBe("Second Co");
    // The first 2027 check: paid on January 1, and still to come.
    expect(summary.people[0]!.paycheck!.nextPayDate).toBe("2027-01-01");
    expect(years.ytd).toMatchObject({ gross: 0, net: 0 });
  });

  it("a full year at today's rate: 24 checks of the current job", async () => {
    // $2,974.17 a check, as in Projected. Taxable $73,900: $1,240 + $4,560 + 22% of $23,500.
    expect(await fullYearOf(await openSam())).toEqual({
      gross: 100_000,
      net: 71_380.08,
      federalTax: 10_970,
      contributions: 10_000,
    });
  });

  it("the limit's room counts what the first job's 401(k) took", async () => {
    // $24,500 less 10% of 12 checks of $80,000 a year and of 12 of $100,000.
    expect(await roomOf(await openSam())).toBeCloseTo(15_500, 0);
  });

  it("2025 picked: the job held then, all 24 of its checks paid", async () => {
    const { summary, years } = await sam(2025);
    expect(summary.people[0]!.job!.employerName).toBe("First Co");
    for (const year of [years.projected, years.blended, years.ytd])
      expect(year).toMatchObject({
        gross: 79_999.92,
        checks: [{ salary: 80_000, count: 24 }],
      });
  });

  it("the contributions beside the pay are the picked year's", async () => {
    const t = await openSam();
    // 10% of 12 checks of $100,000 a year, and of the first job's 12 of $80,000.
    expect(await contributionsOf(t)).toEqual({
      projected: 5_000,
      yearEnd: 9_000,
      soFar: 7_750,
      limit: 24_500,
    });
    expect(await contributionsOf(t, 2027)).toEqual({
      projected: 10_000,
      yearEnd: 10_000,
      soFar: 0,
      limit: 25_500,
    });
  });

  it("2025 picked: the money recorded in Performance, not the plan's $8,000", async () => {
    const t = await openSam({ recorded2025: "6400.00" });
    expect(await contributionsOf(t, 2025)).toMatchObject({
      projected: 8_000,
      yearEnd: 6_400,
      soFar: 6_400,
      limit: 23_500,
    });
    const { years } = await summaryOf(t, 2025);
    // $266.67 on each of 24 checks.
    expect(years.ytd.preTax).toBe(6_400.08);
  });

  it("Projected: the current job's pay, and the tax on that pay", async () => {
    const { summary, years } = await sam();
    // 12 checks of $4,166.67 - $416.67 - $457.08 - $318.75 = $2,974.17.
    expect(years.projected).toMatchObject({
      gross: 50_000.04,
      preTax: 5_000.04,
      net: 35_690.04,
      checks: [{ salary: 100_000, count: 12 }],
    });
    // Taxable $28,900: $1,240 + 12% of $16,500.
    expect(summary.projectedTax!.federalTax).toBeCloseTo(3_220, 0);
    expect(
      summary.projectedTax!.ficaSS + summary.projectedTax!.ficaMedicare,
    ).toBeCloseTo(3_825, 0);
  });

  it("Year-end: both jobs' checks, and the year's real tax", async () => {
    const { summary, years } = await sam();
    // The first job: 12 checks of $3,333.33 - $333.33 - $292.08 - $255.00 = $2,452.92.
    expect(years.blended).toMatchObject({
      gross: 90_000,
      preTax: 9_000,
      federal: 8_989.92,
      fica: 6_885,
      net: 65_125.08,
      checks: [
        { salary: 100_000, count: 12 },
        { salary: 80_000, count: 12 },
      ],
    });
    // Taxable $64,900: $1,240 + $4,560 + 22% of $14,500.
    expect(summary.householdTax!.federalTax).toBeCloseTo(8_990, 0);
  });

  it("Year to date: 12 checks of the first job and 9 of the second", async () => {
    const { summary, years } = await sam();
    expect(years.ytd).toMatchObject({ gross: 77_499.99, net: 56_202.57 });
    const withheld = householdWithheldSoFar(summary.people);
    expect(withheld.federal + withheld.fica).toBeCloseTo(13_547.43, 2);
  });
});

it("a first job started July 1: 12 checks this year, all 24 with 2027 picked", async () => {
  const t = await openSingle();
  const personId = await seedPerson(t.db, "Noa", "1999-05-05");
  seedJob(t.db, personId, {
    annualSalary: "72000",
    payPeriod: "semimonthly",
    w4FilingStatus: "Single",
    startDate: "2026-07-01",
  });
  const thisYear = await summaryOf(t);
  expect(thisYear.years.blended).toMatchObject({
    gross: 36_000,
    checks: [{ salary: 72_000, count: 12 }],
  });
  const { summary, years } = await summaryOf(t, 2027);
  // Taxable $55,400: $5,987 + 22% of $3,375 = $6,729.50, $280.40 a check.
  // $3,000 - $280.40 - $229.50 = $2,490.10.
  expect(years.blended).toMatchObject({
    gross: 72_000,
    net: 59_762.4,
    checks: [{ salary: 72_000, count: 24 }],
  });
  expect(summary.householdTax!.federalTax).toBeCloseTo(6_729.5, 2);
});

it("Milestones judge a job started July 1, and $7,000 a year into an IRA, on a full year's pay", async () => {
  const t = await openSingle();
  const personId = await seedPerson(t.db, "Noa", "1999-05-05");
  seedJob(t.db, personId, {
    annualSalary: "72000",
    payPeriod: "semimonthly",
    w4FilingStatus: "Single",
    startDate: "2026-07-01",
  });
  const ira = seedContributionAccount(t.db, { personId, accountType: "ira" });
  seedSnapshot(t.db, "2026-10-31");
  setting(
    t,
    SK_ACTIVE_CONTRIB_PROFILE_ID,
    seedContributionProfile(t.db, {
      contributionActiveFields: {
        contributionAccounts: {
          [String(ira)]: {
            contributionValue: "7000",
            contributionMethod: "fixed_annual",
          },
        },
      },
    } as never),
  );
  const [inputs, contributions, fullYear] = await Promise.all([
    t.caller.milestones.computeInputs({}),
    t.caller.contribution.computeSummary(),
    t.caller.contribution.computeSummary({ isFullYear: true }),
  ]);
  const { savings, years } = buildMilestoneInput({
    inputs,
    contributions,
    fullYear,
    highIncomeThreshold: 200_000,
    efund: null,
    mortgage: null,
    projection: null,
    holdings: null,
  });
  // $7,000 of $72,000, not of the $36,000 the job pays this year.
  expect(savings).toMatchObject({ compensation: 72_000, saved: 7_000 });
  expect(savings!.rate).toBeCloseTo(0.0972, 4);
  // The year on record pays half of it; the rules on pay read the full year.
  expect(inputs.years.at(-1)!.grossIncome).toBe(36_000);
  expect(years.at(-1)!.grossIncome).toBe(72_000);
});

it("Milestones judge two jobs held today on both, not on the first one alone", async () => {
  const t = await openSingle();
  const personId = await seedPerson(t.db, "Mia", "1989-05-05");
  const semimonthly = {
    payPeriod: "semimonthly",
    w4FilingStatus: "Single",
  } as const;
  seedJob(t.db, personId, { annualSalary: "60000", ...semimonthly });
  seedJob(t.db, personId, {
    annualSalary: "20000",
    startDate: "2025-01-01",
    ...semimonthly,
  });
  seedSnapshot(t.db, "2026-10-31");
  const [inputs, fullYear] = await Promise.all([
    t.caller.milestones.computeInputs({}),
    t.caller.contribution.computeSummary({ isFullYear: true }),
  ]);
  expect(inputs.years.at(-1)!.grossIncome).toBe(80_000);
  expect(atFullYearPay(inputs, fullYear).at(-1)!.grossIncome).toBe(80_000);
});

it("someone between jobs has no Projected tax, and the real year's stays", async () => {
  const t = await openSingle();
  const personId = await seedPerson(t.db, "Lee", "1989-05-05");
  seedJob(t.db, personId, {
    annualSalary: "80000",
    payPeriod: "semimonthly",
    w4FilingStatus: "Single",
    endDate: "2026-06-30",
  });
  const { summary, years } = await summaryOf(t);
  expect(summary.projectedTax).toBeNull();
  // $40,000 less $16,100: $1,240 + 12% of $11,500.
  expect(summary.householdTax!.federalTax).toBeCloseTo(2_620, 0);
  expect(years.projected.net).toBe(0);
  expect(years.blended.gross).toBeCloseTo(40_000, 0);
  // Nothing to measure a yearly budget against: no job is held today.
  const fullYear = await t.caller.paycheck.computeSummary({ isFullYear: true });
  expect(fullYear.householdIncome).toBeNull();
});
