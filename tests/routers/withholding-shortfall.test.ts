/**
 * Taxes says when the year's jobs withhold at least $1,000 less income tax than the return owes.
 * Invented households, worked by hand on the 2026 rates (Rev. Proc. 2025-32) and Pub 15-T's
 * percentage method. Every job is paid biweekly, 26 checks in 2026.
 */
import "./setup-mocks";
import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import {
  createTestCallerFor,
  seedAppSetting,
  seedJob,
  seedPerson,
} from "./setup";
import { paycheckRouter } from "@/server/routers/paycheck";
import { retirementRouter } from "@/server/routers/retirement";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";

const createTestCaller = createTestCallerFor({
  paycheck: paycheckRouter,
  retirement: retirementRouter,
});

type JobSpec = {
  annualSalary: string;
  w4FilingStatus?: "MFJ" | "Single" | "HOH";
  w4Box2cChecked?: boolean;
  w4CreditsPerYear?: number;
  bonusOverride?: number;
  startDate?: string;
  endDate?: string;
};

/** The year's withholding, the tax owed and the shortfall note, as of 2026-03-10. */
async function year(
  status: ReturnFilingStatus,
  people: readonly (readonly JobSpec[])[],
  taxYearOverride?: number,
  /** The children typed on Taxes; absent: not entered. */
  childBirthYears?: number[],
) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-10T12:00:00") });
  const ctx = await createTestCaller();
  try {
    if (childBirthYears)
      seedAppSetting(ctx.db, "child_birth_years", childBirthYears);
    const ids: number[] = [];
    for (const [i, jobs] of people.entries()) {
      // A third person is the couple's child of 16.
      const born = i < 2 ? "1985-06-15" : "2010-06-15";
      const id = await seedPerson(ctx.db, `Person ${i + 1}`, born);
      ids.push(id);
      for (const [j, job] of jobs.entries())
        seedJob(ctx.db, id, {
          employerName: `Employer ${j + 1}`,
          payPeriod: "biweekly",
          anchorPayDate: "2026-01-09",
          startDate: "2020-01-01",
          w4FilingStatus: status === "MFJ" ? "MFJ" : "Single",
          ...job,
        });
    }
    ctx.db
      .update(schema.people)
      .set({ isPrimaryUser: true })
      .where(eq(schema.people.id, ids[0]!))
      .run();
    await ctx.caller.retirement.retirementSettings.upsert({
      personId: ids[0]!,
      retirementAge: 65,
      endAge: 95,
      returnAfterRetirement: "0.06",
      annualInflation: "0.03",
      filingStatus: status,
    });
    const s = await ctx.caller.paycheck.computeSummary(
      taxYearOverride === undefined ? undefined : { taxYearOverride },
    );
    return {
      withheld: s.householdIncome!.federalWithheld,
      owed: s.householdTax!.federalTax,
      note:
        s.householdTax!.warnings.find((w) =>
          w.startsWith("Federal withholding"),
        ) ?? null,
    };
  } finally {
    ctx.cleanup();
    vi.useRealTimers();
  }
}

describe("the year's withholding against the tax owed", () => {
  it("two earners filing jointly, step 2(c) not ticked: about $15,060 short", async () => {
    // Each job alone: $120,000 less $32,200 is $87,800, taxed $10,040. Together $207,800: $35,140.
    const job = { annualSalary: "120000" };
    const y = await year("MFJ", [[job], [job]]);
    expect(y.withheld).toBeCloseTo(20_080, -1);
    expect(y.owed).toBe(35_140);
    expect(y.note).toBe(
      "Federal withholding: at today's pay and W-4 settings, your jobs withhold about $20,080 of income tax this year. Before any tax credits, about $35,140 is owed, so you are about $15,060 short. A new Form W-4 raises the withholding on later checks. Add an amount in Step 4(c), or use Step 2 for two jobs or a working spouse.",
    );
  });

  it("the same two with step 2(c) ticked: nothing to say", async () => {
    // The step 2(c) table is half the joint one: $17,570 on each job.
    const job = { annualSalary: "120000", w4Box2cChecked: true };
    const y = await year("MFJ", [[job], [job]]);
    expect(y.withheld).toBeCloseTo(35_140, -1);
    expect(y.note).toBeNull();
  });

  it("one person with two jobs at once: $10,394 short", async () => {
    // $17,570 on $120,000 and $8,770 on $80,000; $183,900 taxable owes $36,734.
    const y = await year("Single", [
      [{ annualSalary: "120000" }, { annualSalary: "80000" }],
    ]);
    expect(y.withheld).toBeCloseTo(26_340, -1);
    expect(y.owed).toBe(36_734);
    expect(y.note).toContain("about $10,394 short");
  });

  it("one job with a bonus withheld at the flat 22%, below the 24% it is taxed at: $1,564 short", async () => {
    // $13,170 on the salary and $22,000 on the bonus, against the same $36,734.
    const y = await year("Single", [
      [{ annualSalary: "100000", bonusOverride: 100_000 }],
    ]);
    expect(y.withheld).toBeCloseTo(35_170, -1);
    expect(y.note).toContain("about $1,564 short");
  });

  it("one job, and a job that ended in the year before the next: both count, nothing to say", async () => {
    const alone = await year("Single", [[{ annualSalary: "130000" }]]);
    expect(alone.note).toBeNull();
    const moved = await year("Single", [
      [
        { annualSalary: "130000", endDate: "2026-02-20" },
        { annualSalary: "130000", startDate: "2026-02-21" },
      ],
    ]);
    expect(moved.withheld).toBeCloseTo(alone.withheld, 0);
    expect(moved.note).toBeNull();
  });

  it("a couple's child with a job isn't on the return: the tax isn't theirs alone, so nothing is said", async () => {
    const job = { annualSalary: "120000" };
    const y = await year("MFJ", [[job], [job], [{ annualSalary: "6000" }]]);
    expect(y.owed - y.withheld).toBeGreaterThan(1_000);
    expect(y.note).toBeNull();
  });

  it("another tax year picked: this year's checks aren't that year's, so nothing is said", async () => {
    const job = { annualSalary: "120000" };
    const y = await year("MFJ", [[job], [job]], 2025);
    expect(y.owed - y.withheld).toBeGreaterThan(1_000);
    expect(y.note).toBeNull();
  });
});

describe("a couple with two children, $95,000 and $70,000", () => {
  // Alone, $62,800 of taxable pay is withheld $7,040 and $37,800 is withheld $4,040: $11,080.
  // Together $132,800 owes $18,640, or $14,240 after 2 × $2,200.
  const people = (first: Partial<JobSpec>, both: Partial<JobSpec> = {}) => [
    [{ annualSalary: "95000", ...both, ...first }],
    [{ annualSalary: "70000", ...both }],
  ];
  const CHILDREN = [2014, 2017];

  it("children not entered: $7,560 short, before any credit", async () => {
    const y = await year("MFJ", people({}));
    expect(y.owed).toBe(18_640);
    expect(y.note).toContain("Before any tax credits");
    expect(y.note).toContain("about $7,560 short");
  });

  it("children entered, Step 3 blank: $3,160 short", async () => {
    const y = await year("MFJ", people({}), undefined, CHILDREN);
    expect(y.withheld).toBeCloseTo(11_080, -1);
    expect(y.owed).toBe(14_240);
    expect(y.note).toContain(
      "After any child tax credit and before other credits, about $14,240 is owed, so you are about $3,160 short.",
    );
  });

  it("the credit claimed in Step 3 as well: withheld $4,400 less, so $7,560 short again", async () => {
    const y = await year(
      "MFJ",
      people({ w4CreditsPerYear: 4_400 }),
      undefined,
      CHILDREN,
    );
    expect(y.withheld).toBeCloseTo(6_680, -1);
    expect(y.note).toContain("about $7,560 short");
  });

  it("Step 2(c) ticked on both and Step 3 on one: the W-4s are right, nothing to say", async () => {
    // Half tables: $12,070 on $95,000 and $6,570 on $70,000, less $4,400.
    const y = await year(
      "MFJ",
      people({ w4CreditsPerYear: 4_400 }, { w4Box2cChecked: true }),
      undefined,
      CHILDREN,
    );
    expect(y.withheld).toBeCloseTo(14_240, -1);
    expect(y.note).toBeNull();
  });

  it("no children typed as none: the same tax, and the note says the credit is counted", async () => {
    const y = await year("MFJ", people({}), undefined, []);
    expect(y.owed).toBe(18_640);
    expect(y.note).toContain("After any child tax credit");
  });
});
