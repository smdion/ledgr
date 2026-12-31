/** The year's money as a limit counts it: what is in, and what each plan still brings. Worked by
 *  hand on one invented person, paid every two weeks from January 9: 13 of 26 checks by July 1. */
import { describe, expect, it } from "vitest";
import {
  type KnownYear,
  yearSoFar,
} from "@/lib/pure/contributions/year-so-far";
import { payCalendarDayOf } from "@/lib/utils/date";

const JOB = {
  id: 1,
  personId: 7,
  payPeriod: "biweekly" as const,
  anchorPayDate: "2026-01-09",
  startDate: "2020-01-01",
  endDate: null,
  isSpeculative: false,
  firstCheckEarlyYear: null,
  bonusMonth: null,
  bonusDayOfMonth: null,
};
const PAY = [{ job: JOB, salary: 104_000, bonusGross: 0, totalComp: 104_000 }];

type Row = Parameters<typeof yearSoFar>[0][number];
const row = (
  id: number,
  accountType: string,
  jobId: number | null,
  accountId: number | null,
  more: Partial<Row> = {},
): Row => ({
  id,
  accountType,
  jobId,
  personId: 7,
  ownership: "individual",
  performanceAccountId: accountId,
  contributionMethod: "percent_of_salary",
  contributionValue: 10,
  taxTreatment: "pre_tax",
  employerMatchType: "none",
  employerMatchValue: null,
  employerMaxMatchPct: null,
  ...more,
});
const ira = (more: Partial<Row> = {}) =>
  row(2, "ira", null, 20, {
    contributionMethod: "fixed_annual",
    contributionValue: 6_000,
    ...more,
  });

const recorded = (contributions: number, employerMatch = 0) => ({
  money: { contributions, employerMatch },
  estimated: { contributions: 0, employerMatch: 0 },
});
const plan = (employee: number, match = 0) => ({
  employee,
  bonus: 0,
  match,
  matchOnBonus: 0,
  matchAvailable: match,
});

/** The year so far on `day` (July 1) for `rows`, with these accounts holding money. */
function soFarOn(
  rows: Row[],
  accounts: KnownYear["accounts"],
  {
    everyRow = rows,
    job = JOB,
    day = "2026-07-01",
    hasEnded = false,
  }: {
    everyRow?: KnownYear["everyRow"];
    job?: typeof JOB;
    day?: string;
    hasEnded?: boolean;
  } = {},
) {
  return yearSoFar(
    rows,
    [job],
    { jobs: [job], jobPay: PAY },
    payCalendarDayOf(day),
    {
      accounts,
      hasEnded,
      unlinked: new Map(),
      contributedThrough: new Map(),
      everyRow,
      leftOut: [],
    },
    new Map([
      [1, plan(10_400, 4_160)],
      [2, plan(6_000)],
      [4, plan(3_000, 1_200)],
    ]),
  );
}

describe("yearSoFar", () => {
  it("a 401(k): its recorded money is in, and half the year's checks are to come", () => {
    const { byRow } = soFarOn(
      [row(1, "401k", 1, 10)],
      new Map([[10, recorded(9_000, 2_000)]]),
    );
    expect(byRow.get(1)).toMatchObject({
      moneyIn: { contributions: 9_000, employerMatch: 2_000 },
      left: { contributions: 0.5, employerMatch: 0.5 },
      onceAYear: false,
    });
  });

  it("after-tax money entered on the job for this year isn't under the employee limit", () => {
    const job = {
      ...JOB,
      afterTaxContributionAmount: "1000",
      afterTaxContributionYear: 2026,
    };
    const { byRow } = soFarOn(
      [row(1, "401k", 1, 10)],
      new Map([[10, recorded(9_000)]]),
      { job },
    );
    expect(byRow.get(1)!.moneyIn.contributions).toBe(8_000);
  });

  it("a once-a-year IRA still brings what isn't in, and last year's money isn't this year's", () => {
    // $1,500 went in, $500 of it for 2025: $1,000 of the $6,000 is in and $5,000 is to come.
    const { byRow } = soFarOn(
      [ira({ priorYearContribAmount: "500", priorYearContribYear: 2025 })],
      new Map([[20, recorded(1_500)]]),
    );
    const { moneyIn, left, onceAYear } = byRow.get(2)!;
    expect(moneyIn.contributions).toBe(1_000);
    expect(left.contributions).toBeCloseTo(5_000 / 6_000, 10);
    expect(onceAYear).toBe(true);
  });

  it("a once-a-year IRA still brings the rest on December 31, and nothing once the year has ended", () => {
    const leftOn = (day: string, hasEnded: boolean) =>
      soFarOn([ira()], new Map([[20, recorded(5_000)]]), {
        day,
        hasEnded,
      }).byRow.get(2)!.left.contributions;
    expect(leftOn("2026-12-30", false)).toBeCloseTo(1_000 / 6_000, 10);
    expect(leftOn("2026-12-31", false)).toBeCloseTo(1_000 / 6_000, 10);
    expect(leftOn("2026-12-31", true)).toBe(0);
  });

  it("a once-a-year HSA keeps its amount after the year when only the employer's estimate is in", () => {
    // The employer's $1,200 a year is estimated from the checks. Nobody recorded the person's $3,000.
    const hsa = row(4, "hsa", 1, 40, {
      contributionMethod: "fixed_annual",
      contributionValue: 3_000,
    });
    const employer = { contributions: 0, employerMatch: 1_200 };
    const onlyEstimated = new Map([
      [40, { money: employer, estimated: employer }],
    ]);
    const yearEnd = { day: "2026-12-31", hasEnded: true };
    expect(soFarOn([hsa], onlyEstimated, yearEnd).byRow.get(4)).toMatchObject({
      moneyIn: { contributions: 0 },
      left: { contributions: 1 },
    });
    // With $2,000 of theirs recorded, the year is $2,000.
    const typed = new Map([
      [
        40,
        {
          money: { contributions: 2_000, employerMatch: 1_200 },
          estimated: { contributions: 0, employerMatch: 1_200 },
        },
      ],
    ]);
    expect(soFarOn([hsa], typed, yearEnd).byRow.get(4)).toMatchObject({
      moneyIn: { contributions: 2_000 },
      left: { contributions: 0 },
    });
  });

  it("a recorded $0 is none in, and the checks left are still to come", () => {
    const { byRow } = soFarOn(
      [row(1, "401k", 1, 10)],
      new Map([[10, recorded(0)]]),
    );
    expect(byRow.get(1)).toMatchObject({
      moneyIn: { contributions: 0 },
      left: { contributions: 0.5 },
    });
  });

  it("says nothing of a contribution whose money isn't known: no record, or a once-a-year amount not in yet", () => {
    expect(soFarOn([ira()], new Map()).byRow.size).toBe(0);
    expect(soFarOn([ira()], new Map([[20, recorded(0)]])).byRow.size).toBe(0);
  });

  it("counts the money in an account whose contribution is off", () => {
    const off = row(3, "401k", 1, 30);
    const { switchedOff } = soFarOn([ira()], new Map([[30, recorded(2_000)]]), {
      everyRow: [ira(), off],
    });
    expect(switchedOff).toMatchObject([
      { id: 3, personId: 7, moneyIn: { contributions: 2_000 } },
    ]);
  });
});
