/**
 * Answer key: a stock plan beside a matched 401(k), through a job change. Three rules meet on one
 * person. An employer's money goes to the account that earns it. A stock plan's typed percent d is
 * its discount off the price, worth paid × d ÷ (1 − d). A job pays in, and earns, between its own
 * dates. Worked by hand, never read from `src/`. Invented household only, run through the real
 * payload build on a seeded test database.
 *
 * Ann earns $100,000 and gets a 3% raise a year. She puts 10% of pay in her 401(k), matched 50% on
 * the first 6%, and 10% in her stock plan at a 15% discount. The stock plan's contribution was saved
 * under its account with no sub-type of its own. She also moves $400 a month from her bank to a plain
 * brokerage account, with no employer money. The first check is January 9, 2026: 26 checks in the
 * year.
 *
 * - 2026: 401(k) 6,000 × 50% = 3,000. Stock plan 10,000 × 0.15 ÷ 0.85 = 1,764.71.
 * - 2027: both × 1.03: 3,090 and 1,817.65.
 * - Her job ends June 30, 2026 instead, 13 of its 26 checks in, and the next has no plan: half of
 *   each in 2026 (1,500 and 882.35, on 5,000 paid in), then nothing.
 */
import "../../../../routers/setup-mocks";
import { afterAll, beforeAll, describe, it, vi } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { calculateProjection } from "@/lib/pure/engine";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { buildDecumulationDefaults } from "@/server/services/projection/projection-run";
import { cents } from "../../../../fixtures/answer-key";
import { withCaller } from "../../../../helpers/with-caller";
import { seedGrowthRates } from "../../../../helpers/growth-seed";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedFirstProfileWithRaise,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "../../../../routers/setup";

const createTestCaller = createTestCallerFor({});

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

/** What each of Ann's accounts took in, in 2026 and 2027. `jobEnds`: her job's last day, with
 *  another starting the day after. `plainPaidFrom`: whether her brokerage money is a contribution
 *  of its own or on the stock plan's job, as "+ Add Contribution" first offers. */
const moneyIn = (plainPaidFrom: "bank" | "paycheck", jobEnds?: string) =>
  withCaller(createTestCaller, async ({ db, rawDb }) => {
    const personId = await seedPerson(db, "Ann", "1985-06-15");
    db.insert(schema.retirementSettings)
      .values({
        personId,
        returnAfterRetirement: "0.04",
        annualInflation: "0.03",
        filingStatus: "Single",
      })
      .run();
    seedFirstProfileWithRaise(db, "0.03", {
      retirementAge: 65,
      endAge: 95,
      socialSecurityPia: "2000",
      ssStartAge: 67,
    });
    seedGrowthRates(db, [{ age: 0, rate: 0.05 }]);
    const jobId = seedJob(db, personId, {
      annualSalary: "100000",
      payWeek: "even",
      anchorPayDate: "2026-01-09",
      startDate: "2015-01-01",
      endDate: jobEnds,
    });
    if (jobEnds)
      seedJob(db, personId, {
        annualSalary: "100000",
        payWeek: "even",
        anchorPayDate: "2026-07-10",
        startDate: "2026-07-01",
      });

    const plan = seedPerformanceAccount(db, {
      ownerPersonId: personId,
      accountLabel: "Example 401k",
    });
    const brokerage = {
      accountType: "brokerage",
      parentCategory: "Portfolio",
      ownerPersonId: personId,
    } as const;
    const stock = seedPerformanceAccount(db, {
      ...brokerage,
      subType: "ESPP",
      accountLabel: "Example stock plan",
    });
    const plain = seedPerformanceAccount(db, {
      ...brokerage,
      accountLabel: "Example brokerage",
    });
    seedSnapshot(db, "2026-01-01", [
      {
        performanceAccountId: plan,
        amount: "20000",
        taxType: "preTax",
        ownerPersonId: personId,
      },
      ...[stock, plain].map((performanceAccountId) => ({
        performanceAccountId,
        amount: "10000",
        taxType: "afterTax" as const,
        accountType: "brokerage",
        ownerPersonId: personId,
      })),
    ]);

    const row = { personId, jobId };
    const taxable = {
      ...row,
      accountType: "brokerage",
      parentCategory: "Portfolio",
      taxTreatment: "after_tax",
    } as const;
    const tenPercent = {
      contributionMethod: "percent_of_salary",
      contributionValue: "10",
    } as const;
    const entries = {
      [seedContributionAccount(db, {
        ...row,
        performanceAccountId: plan,
        employerMatchType: "percent_of_contribution",
        employerMatchRate: "0.5",
        employerMaxMatchPct: "0.06",
      })]: tenPercent,
      [seedContributionAccount(db, {
        ...taxable,
        performanceAccountId: stock,
        subType: null,
        employerMatchType: "percent_of_contribution",
        employerMatchRate: "0.15",
      })]: tenPercent,
      [seedContributionAccount(db, {
        ...taxable,
        ...(plainPaidFrom === "bank"
          ? { jobId: null, isPayrollDeducted: false }
          : {}),
        performanceAccountId: plain,
      })]: { contributionMethod: "fixed_monthly", contributionValue: "400" },
    };
    const contributionProfileId = seedContributionProfile(db, {
      contributionActiveFields: {
        contributionAccounts: entries,
        deductions: {},
      },
    });

    const data = await fetchRetirementData(rawDb, { contributionProfileId });
    const payload = (await buildEnginePayload(rawDb, data, {
      asOf: new Date(),
    }))!;
    const { projectionByYear } = calculateProjection({
      ...payload.baseEngineInput,
      decumulationDefaults: buildDecumulationDefaults(
        { ...payload.settings, fiRate: payload.fiRate },
        { withdrawalTaxPreference: {} },
        payload.distributionTaxRates,
      ),
      accumulationOverrides: [],
      decumulationOverrides: [],
    });
    const took = (year: number, account: number) => {
      const y = projectionByYear.find((r) => r.year === year)!;
      if (y.phase !== "accumulation") throw new Error(`${year} isn't working`);
      const parts = y.individualAccountBalances.filter(
        (a) => a.performanceAccountId === account,
      );
      return {
        own: parts.reduce((sum, a) => sum + a.contribution, 0),
        employer: parts.reduce((sum, a) => sum + a.employerMatch, 0),
      };
    };
    return {
      planMatch2026: took(2026, plan).employer,
      stockPaid2026: took(2026, stock).own,
      stockDiscount2026: took(2026, stock).employer,
      plain2026: took(2026, plain).employer,
      planMatch2027: took(2027, plan).employer,
      stockDiscount2027: took(2027, stock).employer,
      plain2027: took(2027, plain).employer,
    };
  });

describe("answer key: a stock plan's discount beside a 401(k) match", () => {
  it.each(["bank", "paycheck"] as const)(
    "each account gets its own employer money, the brokerage none, paid from her %s",
    async (from) => {
      cents(await moneyIn(from), {
        planMatch2026: 3_000,
        stockPaid2026: 10_000,
        stockDiscount2026: 1_764.71,
        plain2026: 0,
        planMatch2027: 3_090,
        stockDiscount2027: 1_817.65,
        plain2027: 0,
      });
    },
  );

  it.each(["bank", "paycheck"] as const)(
    "a job that ends June 30 earns both on its own checks, then neither, brokerage paid from her %s",
    async (from) => {
      cents(await moneyIn(from, "2026-06-30"), {
        planMatch2026: 1_500,
        stockPaid2026: 5_000,
        stockDiscount2026: 882.35,
        plain2026: 0,
        planMatch2027: 0,
        stockDiscount2027: 0,
        plain2027: 0,
      });
    },
  );
});
