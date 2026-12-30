/**
 * "Changes by year" to a Contribution Profile counts every contribution in it, each for the part
 * of the year its own job is held. Fictional household, worked by hand.
 */
import "../../../../routers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import {
  createTestCallerFor,
  seedContributionProfile,
  seedFirstProfileWithRaise,
  seedJob,
  seedPerson,
  seedPerformanceAccount,
  seedSalaryProfile,
  seedSnapshot,
} from "../../../../routers/setup";
import { salaryEntry } from "../../../../helpers/salary-entry";
import { seedGrowthRates } from "../../../../helpers/growth-seed";
import * as schema from "@/lib/db/schema-sqlite";
import { calculateProjection } from "@/lib/pure/engine";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { buildDecumulationDefaults } from "@/server/services/projection/projection-run";

const createTestCaller = createTestCallerFor({});
const NOW = new Date("2026-08-14T12:00:00Z");

type Job = {
  startDate: string;
  endDate?: string;
  annualSalary?: string;
  payPeriod?: "monthly" | "biweekly";
  anchorPayDate?: string;
  salaryDivisor?: "paydays";
};
type Account = {
  /** Index in the household's jobs; null: tied to no job. */
  job: number | null;
  value: string;
  method?: "fixed_monthly" | "fixed_annual" | "percent_of_salary";
  type?: "401k" | "ira" | "brokerage";
  match?: { value: string; cap: string };
  /** Auto Maximize on. */
  maximize?: true;
};

// Alex's followed job: $90,000, $500 a month to its 401(k), and $100 a month to an IRA.
const CURRENT: Job = { startDate: "2020-01-01", annualSalary: "90000" };
const BASE: Account[] = [
  { job: 0, value: "500" },
  { job: null, value: "100", type: "ira" },
];

describe("a Contribution Profile switch counts each job's part of the year", () => {
  const contexts: Awaited<ReturnType<typeof createTestCaller>>[] = [];
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterAll(() => {
    contexts.forEach((c) => c.cleanup());
    vi.useRealTimers();
  });

  /** The engine input of a plan that switches to its own profile in `switchYear`. */
  async function planOf(
    jobs: Job[],
    accounts: Account[],
    switchYear = 2030,
    /** The switched Salary Profile's salary for each job, by index. */
    switchedPay?: number[],
    born = "1985-06-15",
  ) {
    const ctx = await createTestCaller();
    contexts.push(ctx);
    const { db } = ctx;
    const personId = await seedPerson(db, "Alex", born);
    db.insert(schema.retirementSettings)
      .values({
        personId,
        returnAfterRetirement: "0.04",
        annualInflation: "0.03",
        filingStatus: "Single",
      })
      .run();
    seedFirstProfileWithRaise(db, null, {
      retirementAge: 65,
      endAge: 95,
      socialSecurityPia: "2000",
      ssStartAge: 67,
    });
    seedGrowthRates(db, [{ age: 0, rate: 0.05 }]);
    const jobIds = jobs.map((job) =>
      seedJob(db, personId, { payPeriod: "monthly", ...job }),
    );
    const performanceAccountId = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personId,
    });
    // The plan's day is its snapshot's.
    seedSnapshot(db, "2026-08-14", [
      { performanceAccountId, amount: "40000", taxType: "preTax" },
    ]);
    const contributionAccounts = Object.fromEntries(
      accounts.map(({ job, value, method, type = "401k", match, maximize }) => {
        const joint = type === "brokerage";
        const { id } = db
          .insert(schema.contributionAccounts)
          .values({
            personId: joint ? null : personId,
            jobId: job === null ? null : jobIds[job]!,
            accountType: type,
            parentCategory: joint ? "Portfolio" : "Retirement",
            taxTreatment: joint ? "after_tax" : "pre_tax",
            employerMatchType: match ? "percent_of_contribution" : "none",
            employerMatchValue: match?.value ?? null,
            employerMaxMatchPct: match?.cap ?? null,
            ownership: joint ? "joint" : "individual",
            autoMaximize: maximize ?? false,
            isActive: true,
          })
          .returning({ id: schema.contributionAccounts.id })
          .get();
        const entry = {
          contributionValue: value,
          contributionMethod: method ?? "fixed_monthly",
          ...(maximize && { autoMaximize: true }),
        };
        return [String(id), entry];
      }),
    );
    const contributionProfileId = seedContributionProfile(db, {
      name: "Monthly amounts",
      contributionActiveFields: { contributionAccounts },
    });
    db.insert(schema.retirementSalaryOverrides)
      .values({
        personId,
        projectionYear: switchYear,
        overrideSalary: "90000",
        contributionProfileId,
        salaryProfileId: switchedPay
          ? seedSalaryProfile(db, {
              name: "Raise",
              salaries: Object.fromEntries(
                switchedPay.map((salary, i) => {
                  // The job's own pay schedule: a switch changes its pay.
                  const { payPeriod, anchorPayDate, salaryDivisor } = jobs[i]!;
                  return [
                    String(jobIds[i]!),
                    salaryEntry({
                      salary,
                      payPeriod: payPeriod ?? "monthly",
                      anchorPayDate: anchorPayDate ?? null,
                      ...(salaryDivisor && { salaryDivisor }),
                    }),
                  ];
                }),
              ),
            })
          : null,
      })
      .run();
    const data = await fetchRetirementData(ctx.rawDb, {
      contributionProfileId,
    });
    const payload = (await buildEnginePayload(ctx.rawDb, data, { asOf: NOW }))!;
    const { settings, fiRate, distributionTaxRates } = payload;
    return {
      ...payload.baseEngineInput,
      decumulationDefaults: buildDecumulationDefaults(
        { ...settings, fiRate },
        { withdrawalTaxPreference: {} },
        distributionTaxRates,
      ),
      accumulationOverrides: [],
      decumulationOverrides: [],
    };
  }

  type Plan = Awaited<ReturnType<typeof planOf>>;
  const inForce = (plan: Plan, year: number) =>
    plan.profileSwitches!.filter((s) => s.year <= year).at(-1)!;
  /** The brokerage row in force in `year`, if any. */
  const brokerageOf = (plan: Plan, year: number) =>
    inForce(plan, year).contributionSpecs.find(
      (s) => s.category === "brokerage",
    );
  /** The profile's yearly contributions in `year`, in today's money. */
  const yearly = (plan: Plan, year: number) =>
    inForce(plan, year).contributionSpecs.reduce((t, s) => t + s.baseAnnual, 0);
  const firstYear = (plan: Plan) =>
    plan.contributionSpecs!.reduce((t, s) => t + s.baseAnnual, 0);

  it("a job that ended before the switch adds nothing", async () => {
    const ended = { startDate: "2015-01-01", endDate: "2019-12-31" };
    const plan = await planOf(
      [CURRENT, ended],
      [
        ...BASE,
        { job: 1, value: "400" },
        { job: 1, value: "1200", method: "fixed_annual" },
      ],
    );
    expect(firstYear(plan)).toBe(7200);
    expect(yearly(plan, 2030)).toBe(7200);
    expect(yearly(plan, 2045)).toBe(7200);
  });

  it("a second current job counts whole years, before the switch and after", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2021-01-01" }],
      [...BASE, { job: 1, value: "300" }],
    );
    expect(firstYear(plan)).toBe(10800);
    expect(yearly(plan, 2030)).toBe(10800);
  });

  it("a second job that ends June 30, 2032 counts 6 of that year's 12 checks, then nothing", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2021-01-01", endDate: "2032-06-30" }],
      [...BASE, { job: 1, value: "300" }],
    );
    expect(yearly(plan, 2031)).toBe(10800);
    expect(yearly(plan, 2032)).toBe(9000);
    expect(yearly(plan, 2033)).toBe(7200);
  });

  it("a job that starts October 1, 2032 counts 3 of that year's checks, then whole years", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2032-10-01" }],
      [...BASE, { job: 1, value: "400" }],
    );
    expect(yearly(plan, 2031)).toBe(7200);
    expect(yearly(plan, 2032)).toBe(8400);
    expect(yearly(plan, 2033)).toBe(12000);
  });

  it("a second job's percent of pay runs on its own salary", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2021-01-01", annualSalary: "20000" }],
      [...BASE, { job: 1, value: "5", method: "percent_of_salary" }],
    );
    const percent = inForce(plan, 2030).contributionSpecs.find(
      (s) => s.method === "percent_of_salary",
    )!;
    expect(percent.baseAnnual).toBe(1000);
    // The engine applies the rate to Alex's pay from both jobs: 20,000 of 110,000.
    expect(percent.salaryFraction * 110000).toBeCloseTo(20000, 6);
  });

  it("a match runs on the part of the year, and its cap with it", async () => {
    // 10% of $60,000, matched 50% on the first 6%: $1,800 a year, $900 for half of one.
    const job = { startDate: "2021-01-01", endDate: "2032-06-30" };
    const plan = await planOf(
      [CURRENT, { ...job, annualSalary: "60000" }],
      [
        ...BASE,
        {
          job: 1,
          value: "10",
          method: "percent_of_salary",
          match: { value: "50", cap: "0.06" },
        },
      ],
    );
    const match = (year: number) =>
      inForce(plan, year).baseYearEmployerMatch["401k"];
    expect(match(2031)).toBeCloseTo(1800, 2);
    expect(match(2032)).toBeCloseTo(900, 2);
    expect(match(2033)).toBe(0);
  });

  it("two jobs held together share one IRS limit; a job after another has its own year of it", async () => {
    const big = (job: number, value = "20000"): Account => ({
      job,
      value,
      method: "fixed_annual",
    });
    // One job far over the limit is cut to it: the two together reach the same.
    const limit = yearly(await planOf([CURRENT], [big(0, "90000")]), 2030);
    expect(limit).toBeLessThan(40000);
    const together = await planOf(
      [CURRENT, { startDate: "2021-01-01" }],
      [big(0), big(1)],
    );
    expect(yearly(together, 2030)).toBeCloseTo(limit, 1);
    const inTurn = await planOf(
      [
        CURRENT,
        { startDate: "2021-01-01", endDate: "2031-12-31" },
        { startDate: "2033-01-01" },
      ],
      [big(1), big(2)],
    );
    expect(yearly(inTurn, 2031)).toBe(20000);
    expect(inForce(inTurn, 2032).contributionSpecs).toEqual([]);
    expect(yearly(inTurn, 2033)).toBe(20000);
  });

  it("a joint account and a person's own count whole years", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2032-10-01" }],
      [...BASE, { job: null, value: "50", type: "brokerage" }],
    );
    expect(firstYear(plan)).toBe(7800);
    for (const year of [2030, 2032, 2033])
      expect(yearly(plan, year)).toBe(7800);
  });

  it("a job that ends in the last working year is gone the year after", async () => {
    // Alex is 65 in 2050, so 2049 is the last working year.
    const plan = await planOf(
      [CURRENT, { startDate: "2021-01-01", endDate: "2049-06-30" }],
      [...BASE, { job: 1, value: "300" }],
    );
    expect(yearly(plan, 2049)).toBe(9000);
    expect(yearly(plan, 2050)).toBe(7200);
  });

  it("a switch this year counts the checks left, as the plan's first year does", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2021-01-01", endDate: "2026-10-31" }],
      [...BASE, { job: 1, value: "300" }],
      2026,
    );
    // August 14: checks left of 12 are Sep-Dec (4) at the followed job, Sep and Oct (2) at the other.
    const shares = inForce(plan, 2026).contributionSpecs.map(
      (s) => s.partYear?.[2026]?.share,
    );
    expect(shares.filter((s) => s !== undefined).sort()).toEqual([
      2 / 12,
      4 / 12,
      4 / 12,
    ]);
    expect(yearly(plan, 2027)).toBe(7200);
  });

  describe("the retirement year, 2050, which the followed job leaves on September 30", () => {
    const leaving = { ...CURRENT, endDate: "2050-09-30" };
    /** Each 401(k) amount's money in 2050: its yearly amount at its part-year entry. */
    const in2050 = (plan: Plan) =>
      inForce(plan, 2050)
        .contributionSpecs.filter((s) => s.category === "401k")
        .map((s) => s.baseAnnual * s.partYear![2050]!.share);

    it("counts the followed job's 9 checks once, alone or after a job that ended the year before", async () => {
      expect(in2050(await planOf([leaving], BASE))).toEqual([4500]);
      const second = { startDate: "2021-01-01", endDate: "2049-06-30" };
      const plan = await planOf(
        [leaving, second],
        [...BASE, { job: 1, value: "300" }],
      );
      expect(in2050(plan)).toEqual([4500]);
    });

    it("counts them once when the switch is in that year", async () => {
      expect(in2050(await planOf([leaving], BASE, 2050))).toEqual([4500]);
    });

    it("counts a first job that starts in that year from its start", async () => {
      // No job until then: February to September is 8 checks of $500.
      const first = { ...leaving, startDate: "2050-02-01" };
      expect(in2050(await planOf([first], BASE))).toEqual([4000]);
    });

    it("brings back the row of a job that starts after it, which the retired years read", async () => {
      const plan = await planOf(
        [CURRENT, { startDate: "2051-01-01" }],
        [...BASE, { job: 1, value: "100" }],
      );
      expect(yearly(plan, 2050)).toBe(7200);
      expect(yearly(plan, 2051)).toBe(8400);
      // With the year split at September 30, that job has no checks in it.
      const split = await planOf(
        [leaving, { startDate: "2051-01-01" }],
        [...BASE, { job: 1, value: "100" }],
      );
      expect(in2050(split)).toEqual([4500]);
    });

    it("counts a second job to its own end, or from its start to the last day at work", async () => {
      const accounts = [...BASE, { job: 1, value: "300" }];
      const ends = { startDate: "2021-01-01", endDate: "2050-03-31" };
      expect(in2050(await planOf([leaving, ends], accounts))).toEqual([
        4500, 900,
      ]);
      const starts = { startDate: "2050-02-01", endDate: "2050-09-30" };
      expect(in2050(await planOf([leaving, starts], accounts))).toEqual([
        4500, 2400,
      ]);
    });

    it("holds two jobs' parts, not their whole years, to their one limit", async () => {
      const perYear = (job: number, value: string): Account => ({
        job,
        value,
        method: "fixed_annual",
      });
      /** Each 401(k) amount's money in 2050: the part its entry holds. */
      const held = (plan: Plan) =>
        inForce(plan, 2050)
          .contributionSpecs.filter((s) => s.category === "401k")
          .map((s) => s.partYear![2050]!.left);
      // The limit, from one job far over it: its 9 checks' $67,500 are cut to it.
      const [limit] = held(await planOf([leaving], [perYear(0, "90000")]));
      expect(limit).toBeGreaterThan(32000);
      expect(limit).toBeLessThan(67500);
      // $32,000 a year each: 9 checks are $24,000 and 3 are $8,000, $32,000 in all.
      const ends = { startDate: "2021-01-01", endDate: "2050-03-31" };
      const plan = await planOf(
        [leaving, ends],
        [perYear(0, "32000"), perYear(1, "32000")],
      );
      expect(held(plan)).toEqual([24000, 8000]);
    });

    it("stops a job's rows after retirement when that job ends in it and isn't followed", async () => {
      // Paid every two weeks from January 7, 2050; the job ends January 3, with no payday.
      const gone = {
        startDate: "2021-01-01",
        endDate: "2050-01-03",
        payPeriod: "biweekly" as const,
        anchorPayDate: "2026-01-09",
      };
      const plan = await planOf(
        [leaving, gone],
        [...BASE, { job: 1, value: "200", type: "brokerage" }],
        2050,
      );
      expect(brokerageOf(plan, 2050)).toBeUndefined();
      expect(brokerageOf(plan, 2051)).toBeUndefined();
      // Ending March 31, it puts in its 3 checks, then stops.
      const ends = { startDate: "2021-01-01", endDate: "2050-03-31" };
      const more = await planOf(
        [leaving, ends],
        [...BASE, { job: 1, value: "200", type: "brokerage" }],
      );
      const in2050 = brokerageOf(more, 2050)!;
      expect(in2050.partYear![2050]!.share).toBe(3 / 12);
      expect(in2050.retirementBehavior).toBe("stops_at_owner_retirement");
      expect(brokerageOf(more, 2051)).toBeUndefined();
    });

    it("keeps the followed job's rows that go on after retirement, though it ends the year before", async () => {
      const plan = await planOf(
        [{ ...CURRENT, endDate: "2049-12-31" }],
        [...BASE, { job: 0, value: "200", type: "brokerage" }],
      );
      expect(brokerageOf(plan, 2051)!.baseAnnual).toBe(2400);
      expect(brokerageOf(plan, 2060)!.baseAnnual).toBe(2400);
    });
  });

  it("counts a job that starts after retirement from its start only", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2055-01-01" }],
      [...BASE, { job: 1, value: "100", type: "brokerage" }],
    );
    for (const year of [2051, 2054])
      expect(brokerageOf(plan, year)).toBe(undefined);
    expect(brokerageOf(plan, 2055)!.baseAnnual).toBe(1200);
  });

  it("past the retirement age, counts a second job by its own dates", async () => {
    // Alex is 68 in 2026 and the second job ends June 30, 2027: withdrawals start in 2027, and
    // the entry holds 6 of its 12 months.
    const plan = await planOf(
      [CURRENT, { startDate: "2021-01-01", endDate: "2027-06-30" }],
      [...BASE, { job: 1, value: "300", type: "brokerage" }],
      2026,
      undefined,
      "1958-03-01",
    );
    const in2027 = brokerageOf(plan, 2027)!;
    expect(in2027.baseAnnual).toBe(3600);
    expect(in2027.partYear![2027]!.share).toBe(6 / 12);
    // It is Alex's last job, so its Portfolio row goes on after retirement, as any last job's does.
    expect(brokerageOf(plan, 2028)!.baseAnnual).toBe(3600);
    expect(brokerageOf(plan, 2040)!.baseAnnual).toBe(3600);
  });

  it("gives an Auto Maximize job from July 1 the whole yearly room beside a 5,000 row", async () => {
    // The 401(k) limit is yearly and one for all of Alex's jobs: maximize-rows.test.ts reads it.
    const plan = await planOf(
      [
        CURRENT,
        { startDate: "2021-01-01", endDate: "2032-06-30" },
        { startDate: "2032-07-01" },
      ],
      [
        { job: null, value: "100", type: "ira" },
        { job: 1, value: "10000", method: "fixed_annual" },
        { job: 2, value: "500", maximize: true },
      ],
    );
    const [a, b] = inForce(plan, 2032).contributionSpecs.filter(
      (s) => s.category === "401k",
    );
    expect(a!.baseAnnual).toBe(5000);
    expect(a!.maximize).toBeUndefined();
    expect(b!.maximize).toEqual({ weight: 3000, part: 1 });
  });

  it("gives an Auto Maximize job from October 1 the whole yearly room", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2032-10-01" }],
      [
        { job: null, value: "100", type: "ira" },
        { job: 1, value: "500", maximize: true },
      ],
    );
    const [late] = inForce(plan, 2032).contributionSpecs.filter(
      (s) => s.category === "401k",
    );
    expect(late!.maximize).toEqual({ weight: 1500, part: 1 });
  });

  it("a switched Salary Profile's pay reaches a second job's percent", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2021-01-01", annualSalary: "20000" }],
      [...BASE, { job: 1, value: "5", method: "percent_of_salary" }],
      2030,
      [90000, 40000],
    );
    expect(yearly(plan, 2030)).toBe(7200 + 2000);
  });

  it("a switched Salary Profile keeps its own Salary ÷ choice", async () => {
    // Paid every two weeks from January 1, 2026: 27 paydays that year, 10 of them after August 14.
    // 10% of $90,000 on "Year's paydays" is $333.33 a check, so $3,333.33 is still to go in.
    const job: Job = {
      ...CURRENT,
      payPeriod: "biweekly",
      anchorPayDate: "2026-01-01",
      salaryDivisor: "paydays",
    };
    const accounts: Account[] = [
      { job: 0, value: "10", method: "percent_of_salary" },
    ];
    const left = async (switchedPay?: number[]) => {
      const plan = await planOf([job], accounts, 2026, switchedPay);
      const [row] = inForce(plan, 2026).contributionSpecs;
      return row!.baseAnnual * row!.partYear![2026]!.share;
    };
    expect(await left()).toBeCloseTo(3333.33, 2);
    // The same pay from a Salary Profile that divides it the same way.
    expect(await left([90000])).toBeCloseTo(3333.33, 2);
  });

  it("a next job's contributions go in from its start", async () => {
    // Alex's current job ends with 2031, the next starts with 2032: no year without pay.
    const plan = await planOf(
      [{ ...CURRENT, endDate: "2031-12-31" }, { startDate: "2032-01-01" }],
      [...BASE, { job: 1, value: "400" }],
    );
    expect(yearly(plan, 2032)).toBe(6000);
    const years = calculateProjection(plan).projectionByYear;
    const paidIn = (year: number) => {
      const y = years.find((x) => x.year === year)!;
      return "totalEmployee" in y ? y.totalEmployee : NaN;
    };
    // Dollar rows grow with pay and limits, so compare the years' ratio: 7,200, then 6,000.
    expect(paidIn(2032) / paidIn(2031)).toBeCloseTo(6000 / 7200, 1);
  });

  it("the projection's own years carry the parts", async () => {
    const plan = await planOf(
      [CURRENT, { startDate: "2021-01-01", endDate: "2032-06-30" }],
      [...BASE, { job: 1, value: "300" }],
    );
    const years = calculateProjection(plan).projectionByYear;
    const paidIn = (year: number) => {
      const y = years.find((x) => x.year === year)!;
      return "totalEmployee" in y ? y.totalEmployee : NaN;
    };
    // Dollar rows grow with pay and limits, so compare the years' ratios: 10,800, 9,000, 7,200.
    expect(paidIn(2032) / paidIn(2031)).toBeCloseTo(9000 / 10800, 1);
    expect(paidIn(2033) / paidIn(2031)).toBeCloseTo(7200 / 10800, 1);
  });
});
