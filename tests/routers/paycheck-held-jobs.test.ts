/**
 * A person's year counts every job they hold in it: the job Paycheck shows, jobs ended in the
 * year, and a job held beside it or starting later in the year. The Roth IRA MAGI, the household
 * tax and income and the withholding so far all read that year. Invented households only; 2026
 * tax data (single phase-out $153,000–$168,000, MFJ $242,000–$252,000, Pub 590-A Worksheet 2-2).
 */
import "./setup-mocks";
import { describe, it, expect, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { createTestCallerFor, seedJob, seedPerson } from "./setup";
import { householdWithheldSoFar } from "@/lib/pure/paycheck/year-schedule";
import { paycheckRouter } from "@/server/routers/paycheck";
import { retirementRouter } from "@/server/routers/retirement";
import { buildRothIraView } from "@/lib/pure/contributions/roth-ira";
import { iraMoney } from "@/lib/pure/contributions/roth-ira-summary";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";

const createTestCaller = createTestCallerFor({
  paycheck: paycheckRouter,
  retirement: retirementRouter,
});

/** As of 2026-03-10: biweekly Fridays from 2026-01-09 pay 26 checks in 2026, 5 by today. */
const NOW = new Date("2026-03-10T12:00:00");
const ANCHOR = "2026-01-09";

type JobSpec = {
  employerName: string;
  annualSalary: string;
  startDate: string;
  endDate?: string;
  anchorPayDate?: string;
};

/** The summary for people each holding `jobs`, filing `status`. */
async function summary(
  status: ReturnFilingStatus,
  people: readonly { name: string; jobs: readonly JobSpec[] }[],
  extra?: (
    db: Awaited<ReturnType<typeof createTestCaller>>["db"],
    ids: number[],
  ) => void,
) {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  const ctx = await createTestCaller();
  try {
    const ids: number[] = [];
    for (const person of people) {
      const id = await seedPerson(ctx.db, person.name, "1985-06-15");
      ids.push(id);
      for (const job of person.jobs)
        seedJob(ctx.db, id, {
          payPeriod: "biweekly",
          anchorPayDate: ANCHOR,
          w4FilingStatus: status === "MFJ" ? "MFJ" : "Single",
          ...job,
        });
    }
    ctx.db
      .update(schema.people)
      .set({ isPrimaryUser: true })
      .where(eq(schema.people.id, ids[0]!))
      .run();
    extra?.(ctx.db, ids);
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: ids[0]!,
      retirementAge: 65,
      endAge: 95,
      returnAfterRetirement: "0.06",
      annualInflation: "0.03",
      filingStatus: status,
    });
    return await ctx.caller.paycheck.computeSummary();
  } finally {
    ctx.cleanup();
    vi.useRealTimers();
  }
}

/** The Roth IRA view with no investment income or IRA money. */
function rothView(s: Awaited<ReturnType<typeof summary>>) {
  return buildRothIraView({
    rothIra: s.rothIra!,
    wageAgi: s.householdTax!.agiBeforeIraDeduction,
    investmentIncome: 0,
    preTaxIraByPerson: [],
    otherIraByPerson: s.people.map((p) => ({
      personId: p.person.id,
      ...iraMoney(p.rawContribs),
    })),
    marginOverride: null,
  });
}

const maxDirect = (s: Awaited<ReturnType<typeof summary>>) =>
  rothView(s).judgement!.people.map((p) => p.maxDirect);

describe("paycheck: a job held beside the one shown", () => {
  it("single, $120,000 and a $40,000 side job: MAGI $160,000, $4,000 into a Roth IRA (was $120,000, $7,500)", async () => {
    const s = await summary("Single", [
      {
        name: "Avery",
        jobs: [
          {
            employerName: "Main Co",
            annualSalary: "120000",
            startDate: "2020-01-01",
          },
          {
            employerName: "Side Co",
            annualSalary: "40000",
            startDate: "2024-01-01",
          },
        ],
      },
    ]);
    expect(s.householdTax!.wageAgi).toBeCloseTo(160_000, 2);
    // Worksheet 2-2: $7,500 − $7,500 × (160,000 − 153,000) ÷ 15,000 = $4,000.
    expect(maxDirect(s)).toEqual([4_000]);
    expect(rothView(s).judgement!.verdict).not.toBe("direct");
    expect(s.rothIra!.people[0]!.compensation).toBeCloseTo(160_000, 2);
  });

  it("adds the side job's withholding so far to the year's", async () => {
    const s = await summary("Single", [
      {
        name: "Avery",
        jobs: [
          {
            employerName: "Main Co",
            annualSalary: "120000",
            startDate: "2020-01-01",
          },
          {
            employerName: "Side Co",
            annualSalary: "40000",
            startDate: "2024-01-01",
          },
        ],
      },
    ]);
    // Five of 26 checks by 2026-03-10, both jobs': 7.65% of the 160,000's share.
    const { fica } = householdWithheldSoFar(s.people);
    expect(fica).toBeCloseTo((5 * 160_000 * 0.0765) / 26, 0);
    expect(s.people[0]!.years!.ytd.checks).toEqual([
      { salary: 120_000, count: 5 },
      { salary: 40_000, count: 5 },
    ]);
    // Both are current jobs: every view counts both. Five of 26 checks so far.
    const views = s.householdIncomeViews!;
    expect(views.projected.gross).toBeCloseTo(160_000, 2);
    expect(views.blended.gross).toBeCloseTo(160_000, 2);
    expect(views.ytd.gross).toBeCloseTo((160_000 * 5) / 26, 1);
  });

  it("MFJ, two earners, one with a side job: MAGI $260,000 is past $252,000, so $0 each (was $230,000, $7,500 each)", async () => {
    const s = await summary("MFJ", [
      {
        name: "Blair",
        jobs: [
          {
            employerName: "North Co",
            annualSalary: "150000",
            startDate: "2020-01-01",
          },
        ],
      },
      {
        name: "Casey",
        jobs: [
          {
            employerName: "South Co",
            annualSalary: "80000",
            startDate: "2020-01-01",
          },
          {
            employerName: "Weekend Co",
            annualSalary: "30000",
            startDate: "2023-01-01",
          },
        ],
      },
    ]);
    expect(s.householdTax!.wageAgi).toBeCloseTo(260_000, 2);
    expect(maxDirect(s)).toEqual([0, 0]);
    expect(rothView(s).judgement!.verdict).toBe("backdoor");
  });

  it("single, under the phase-out with a side job: $7,500 either way", async () => {
    const s = await summary("Single", [
      {
        name: "Drew",
        jobs: [
          {
            employerName: "Main Co",
            annualSalary: "60000",
            startDate: "2020-01-01",
          },
          {
            employerName: "Side Co",
            annualSalary: "20000",
            startDate: "2024-01-01",
          },
        ],
      },
    ]);
    expect(s.householdTax!.wageAgi).toBeCloseTo(80_000, 2);
    expect(maxDirect(s)).toEqual([7_500]);
  });

  it("caps the person's Social Security owed at one wage base across both jobs", async () => {
    const s = await summary("Single", [
      {
        name: "Emery",
        jobs: [
          {
            employerName: "Main Co",
            annualSalary: "170000",
            startDate: "2020-01-01",
          },
          {
            employerName: "Side Co",
            annualSalary: "40000",
            startDate: "2024-01-01",
          },
        ],
      },
    ]);
    const rates = s.people[0]!.ficaRates!;
    expect(s.householdTax!.ficaSS).toBeCloseTo(
      rates.socialSecurityWageBase * rates.socialSecurity,
      2,
    );
  });
});

describe("paycheck: a job starting later in the year", () => {
  it("counts its checks from its start and nothing withheld yet: $150,000 + 13 checks of $26,000 = MAGI $163,000, $2,500", async () => {
    const s = await summary("Single", [
      {
        name: "Finley",
        jobs: [
          {
            employerName: "Main Co",
            annualSalary: "150000",
            startDate: "2020-01-01",
          },
          {
            employerName: "Autumn Co",
            annualSalary: "26000",
            startDate: "2026-07-01",
            anchorPayDate: "2026-07-03",
          },
        ],
      },
    ]);
    // Jul 3 to Dec 25: 13 checks, 26,000 × 13 ÷ 26 = 13,000.
    expect(s.householdTax!.wageAgi).toBeCloseTo(163_000, 2);
    // 7,500 − 7,500 × 10,000 ÷ 15,000 = 2,500.
    expect(maxDirect(s)).toEqual([2_500]);
    expect(s.people[0]!.years!.ytd.checks).toEqual([
      { salary: 150_000, count: 5 },
    ]);
    // Not a job held today: Year-end counts it, Projected doesn't, and nothing is paid yet.
    const views = s.householdIncomeViews!;
    expect(views.projected.gross).toBeCloseTo(150_000, 2);
    expect(views.blended.gross).toBeCloseTo(163_000, 2);
    expect(views.ytd.gross).toBeCloseTo((150_000 * 5) / 26, 1);
  });
});

describe("paycheck: each job counts once", () => {
  it("a job ending later this year and a held job: the shown job, 22 checks of the ending one and the held one", async () => {
    const s = await summary("Single", [
      {
        name: "Gray",
        jobs: [
          {
            employerName: "Main Co",
            annualSalary: "100000",
            startDate: "2020-01-01",
          },
          {
            employerName: "Leaving Co",
            annualSalary: "52000",
            startDate: "2021-01-01",
            endDate: "2026-10-30",
          },
          {
            employerName: "Side Co",
            annualSalary: "26000",
            startDate: "2024-01-01",
          },
        ],
      },
    ]);
    // Jan 9 to Oct 30: 22 checks, 52,000 × 22 ÷ 26 = 44,000.
    expect(s.householdIncome!.salary).toBeCloseTo(170_000, 2);
  });

  it("a held job with no Salary Profile entry is named and its pay not counted", async () => {
    const s = await summary(
      "Single",
      [
        {
          name: "Harper",
          jobs: [
            {
              employerName: "Main Co",
              annualSalary: "90000",
              startDate: "2020-01-01",
            },
          ],
        },
      ],
      (db, [id]) => {
        db.insert(schema.jobs)
          .values({
            personId: id!,
            employerName: "Gig Co",
            startDate: "2025-01-01",
          })
          .run();
      },
    );
    expect(s.householdIncome!.salary).toBeCloseTo(90_000, 2);
    expect(s.unknownTypeNotes).toContain(
      "The job at Gig Co has no salary in the active Salary Profile, so Paycheck and Taxes don't count its pay this year. Add its salary in Profiles → Salary.",
    );
  });
});
