/**
 * After-tax room by employer (afterTaxPlans), on made-up jobs: 2026's 24,500
 * deferral and 72,000 total-additions limits. The room's own cases are
 * limits/C35 to C48 (answer-key-limits.test.ts).
 */
import { describe, expect, it } from "vitest";
import {
  afterTaxPlans,
  afterTaxRoom,
} from "@/lib/pure/contributions/after-tax-room";
import type { CapPassRow } from "@/lib/pure/contributions/cap-pass";

const LIMITS = {
  "401k_employee_limit": 24_500,
  "401k_total_additions_limit": 72_000,
};

const job = (id: number, employerName: string, entered: string | null) => ({
  id,
  personId: 1,
  payPeriod: "biweekly",
  employerName,
  afterTaxContributionAmount: entered,
  afterTaxContributionYear: entered === null ? null : 2026,
});

const row = (
  id: number,
  jobId: number | null,
  more: Partial<CapPassRow> = {},
): CapPassRow & { contributionMethod: "fixed_annual" } => ({
  id,
  personId: 1,
  jobId,
  performanceAccountId: null,
  accountType: "401k",
  contributionValue: "0",
  taxTreatment: "pre_tax",
  employerMatchType: "none",
  employerMatchValue: null,
  employerMaxMatchPct: null,
  ownership: "individual",
  ...more,
  contributionMethod: "fixed_annual",
});

/** Rows as [row, deferrals, employer money], and each job's pay by id. */
const plansOf = (
  rows: [ReturnType<typeof row>, number, number][],
  jobs: ReturnType<typeof job>[],
  pay: Record<number, number>,
) =>
  afterTaxPlans(
    {
      rows: rows.map(([r]) => r),
      jobPay: Object.entries(pay).map(([id, salary]) => ({
        job: job(Number(id), "", null),
        salary,
        bonusGross: 0,
      })),
    },
    new Map(
      rows.map(([r, employee, match]) => [
        r.id,
        { employee, match, bonus: 0, matchOnBonus: 0, matchAvailable: match },
      ]),
    ),
    jobs,
    LIMITS,
    2026,
  );

describe("afterTaxPlans", () => {
  // 415(c) is per unrelated employer: Acme min(72,000, 200,000) − 14,500 −
  // 10,000 − 20,000 = 27,500; Birch min(72,000, 40,000) − 10,000 − 2,000 = 28,000.
  it("gives each employer's plan its own limit, pay and after-tax money", () => {
    expect(
      plansOf(
        [
          [row(1, 1), 10_000, 10_000],
          [row(2, 1, { taxTreatment: "tax_free" }), 4_500, 0],
          [row(3, 2), 10_000, 2_000],
          [row(4, null, { accountType: "ira" }), 7_500, 0],
        ],
        [job(1, "Acme", "20000.00"), job(2, "Birch", null)],
        { 1: 200_000, 2: 40_000 },
      ),
    ).toEqual([
      {
        personId: 1,
        jobId: 1,
        employer: "Acme",
        afterTax: 20_000,
        room: 27_500,
        over: 0,
        limit: 72_000,
      },
      {
        personId: 1,
        jobId: 2,
        employer: "Birch",
        afterTax: null,
        room: 28_000,
        over: 0,
        limit: 40_000,
      },
    ]);
  });

  it("reads another year's amount as not entered, and an entered 0 as 0", () => {
    const one = (entered: ReturnType<typeof job>) =>
      plansOf([[row(1, 1), 24_500, 0]], [entered], { 1: 100_000 })[0];
    expect(
      one({ ...job(1, "Acme", "9000.00"), afterTaxContributionYear: 2025 }),
    ).toMatchObject({ afterTax: null, room: 47_500 });
    expect(one(job(1, "Acme", "0.00"))).toMatchObject({
      afterTax: 0,
      room: 47_500,
    });
  });

  it("counts a row with no job at its person's job, and leaves out a job not held", () => {
    const plans = plansOf(
      [
        [row(1, null), 20_000, 0],
        [row(2, 9), 5_000, 0],
      ],
      [job(1, "Acme", null)],
      { 1: 100_000, 9: 50_000 },
    );
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ jobId: 1, room: 52_000 });
  });

  // One employer, one limit: 72,000 − 15,000 − 5,000 − 4,000 = 48,000.
  it("counts a 401(k) and a 403(b) at one job as one plan", () => {
    const plans = plansOf(
      [
        [row(1, 1), 15_000, 4_000],
        [row(2, 1, { accountType: "403b" }), 5_000, 0],
      ],
      [job(1, "Acme", null)],
      { 1: 200_000 },
    );
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ room: 48_000 });
  });

  it("puts a joint row tied to a job at that job, and leaves out the household's own", () => {
    const joint = { ownership: "joint", personId: null } as const;
    const plans = plansOf(
      [
        [row(1, 1, joint), 10_000, 0],
        [row(2, null, joint), 5_000, 0],
      ],
      [job(1, "Acme", null)],
      { 1: 200_000 },
    );
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ personId: 1, room: 62_000 });
  });

  // At 52 the 8,000 at Birch is below Birch's own base, so it all counts there:
  // 72,000 − 24,500 = 47,500 and 72,000 − 8,000 = 64,000.
  it("counts each employer's deferrals up to the base on their own", () => {
    expect(
      plansOf(
        [
          [row(1, 1), 24_500, 0],
          [row(2, 2), 8_000, 0],
        ],
        [job(1, "Acme", null), job(2, "Birch", null)],
        { 1: 200_000, 2: 100_000 },
      ).map((p) => p.room),
    ).toEqual([47_500, 64_000]);
  });

  it("a plan with no job at all has no employer and an unknown room", () => {
    expect(plansOf([[row(1, null), 20_000, 0]], [], {})).toEqual([
      {
        personId: 1,
        jobId: null,
        employer: null,
        afterTax: null,
        room: null,
        over: null,
        limit: null,
      },
    ]);
  });
});

describe("afterTaxRoom", () => {
  // Without the pay or a limit row the room can't be told: never the full limit.
  it("is unknown with no pay or no limit row", () => {
    const plan = {
      accountType: "401k",
      pay: 150_000,
      deferrals: 20_000,
      employer: 0,
      afterTax: 1_000,
    };
    const unknown = { room: null, over: null, limit: null };
    for (const pay of [null, 0])
      expect(afterTaxRoom({ ...plan, pay }, LIMITS)).toEqual(unknown);
    expect(afterTaxRoom(plan, {})).toEqual(unknown);
    expect(
      afterTaxRoom(plan, { "401k_total_additions_limit": 72_000 }),
    ).toEqual(unknown);
  });
});
