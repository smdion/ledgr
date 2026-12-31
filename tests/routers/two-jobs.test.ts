/** One person holding two jobs at once: Contributions, the savings rate and the limits count both.
 *  Worked by hand. November 1, 2026: 21 of 24 semimonthly checks are paid. */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as s from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import {
  householdLimits,
  limitRoomLeft,
} from "@/lib/pure/advice/milestones/input";
import {
  countedPeople,
  householdSavings,
} from "@/lib/pure/contributions/savings-rate";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { contributionRouter } from "@/server/routers/contribution";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerson,
} from "./setup";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups.splice(0)) c();
  vi.useRealTimers();
});

const MATCH_TO_6 = {
  employerMatchType: "percent_of_contribution",
  employerMatchValue: "100",
  employerMaxMatchPct: "0.06",
} as const;

/** Mia: $60,000 since 2020 and $20,000 since 2025, a 401(k) at each job at the percents given
 *  (null: none). */
async function mia({
  first,
  second,
  match = false,
  secondEnds,
}: {
  first: string | null;
  second: string | null;
  match?: boolean;
  secondEnds?: string;
}) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 1, 12) });
  const t = await createTestCaller();
  cleanups.push(t.cleanup);
  const setting = (key: string, value: unknown) =>
    t.db
      .insert(s.appSettings)
      .values({ key, value })
      .onConflictDoUpdate({ target: s.appSettings.key, set: { value } })
      .run();
  setting("tax_filing_status", "Single");
  const personId = await seedPerson(t.db, "Mia", "1989-05-05");
  const active: Record<string, unknown> = {};
  const hold = (
    job: { annualSalary: string; startDate: string; endDate?: string },
    contributionValue: string | null,
    employer: object = {},
  ) => {
    const jobId = seedJob(t.db, personId, {
      payPeriod: "semimonthly",
      w4FilingStatus: "Single",
      ...job,
    });
    if (contributionValue === null) return;
    const id = seedContributionAccount(t.db, {
      personId,
      jobId,
      accountType: "401k",
      ...employer,
    });
    active[String(id)] = {
      contributionValue,
      contributionMethod: "percent_of_salary",
    };
  };
  hold({ annualSalary: "60000", startDate: "2020-01-01" }, first);
  hold(
    {
      annualSalary: "20000",
      startDate: "2025-01-01",
      ...(secondEnds !== undefined && { endDate: secondEnds }),
    },
    second,
    match ? MATCH_TO_6 : {},
  );
  setting(
    SK_ACTIVE_CONTRIB_PROFILE_ID,
    seedContributionProfile(t.db, {
      contributionActiveFields: { contributionAccounts: active },
    } as never),
  );
  const summary = await t.caller.contribution.computeSummary();
  const rateIn = (view: ViewMode) => {
    const { compensation, total, rate } = householdSavings(
      countedPeople(summary.people),
      summary.jointAccountTypes,
      view,
      { excludeMatch: false },
    );
    return [
      roundToCents(compensation),
      roundToCents(total),
      Math.round(rate * 1000) / 10,
    ];
  };
  return {
    summary,
    me: summary.people[0]!,
    rates: {
      projected: rateIn("projected"),
      yearEnd: rateIn("blended"),
      soFar: rateIn("ytd"),
    },
  };
}

describe("Mia holds a $60,000 and a $20,000 job", () => {
  it("only the first job saves 10%: $6,000 of $80,000, not of $60,000", async () => {
    const { me, rates } = await mia({ first: "10", second: null });
    expect(rates).toEqual({
      projected: [80_000, 6_000, 7.5],
      yearEnd: [80_000, 6_000, 7.5],
      soFar: [70_000, 5_250, 7.5],
    });
    // Her first job's checks have the room: ($60,000 − $6,000) ÷ 24.
    expect(me).toMatchObject({
      salary: 80_000,
      totalCompensation: 80_000,
      checkRoom: 2_250,
    });
  });

  it("both save 10%: one 401(k) card with both jobs' money", async () => {
    const { me, rates } = await mia({ first: "10", second: "10" });
    expect(rates).toEqual({
      projected: [80_000, 8_000, 10],
      yearEnd: [80_000, 8_000, 10],
      soFar: [70_000, 7_000, 10],
    });
    // The second job's $2,000 comes out of its own checks.
    expect(me.checkRoom).toBe(2_250);
    expect(me.accountTypes).toHaveLength(1);
    // Two jobs' percents of pay are of two pays, so the card has no one percent.
    expect(me.accountTypes[0]).toMatchObject({
      employeeContrib: 8_000,
      currentPctOfSalary: null,
    });
    expect(me.perContribData.map((row) => row.annualAmount)).toEqual([
      6_000, 2_000,
    ]);
  });

  it("only the second job saves, with a match: its card reads its own job's pay", async () => {
    const { me, rates } = await mia({
      first: null,
      second: "10",
      match: true,
    });
    // $2,000, and 6% of $20,000 from the employer.
    expect(rates.projected).toEqual([80_000, 3_200, 4]);
    const [card] = me.accountTypes;
    expect(card).toMatchObject({
      employeeContrib: 2_000,
      employerMatch: 1_200,
      currentPctOfSalary: 10,
      fullMatchPctOfSalary: 6,
    });
    // $22,500 of room under the $24,500 limit, of the $20,000 the job pays.
    expect(card!.views.projected.pctOfSalaryToMax).toBeCloseTo(112.5, 5);
  });

  it("one $24,500 limit holds both jobs' 401(k)s together", async () => {
    // 40% of $60,000 and 20% of $20,000: $28,000 asked for.
    const { summary, me, rates } = await mia({ first: "40", second: "20" });
    expect(rates.projected[1]).toBeCloseTo(24_500, 0);
    expect(me.accountTypes[0]!.limit).toBe(24_500);
    expect(sumBy(me.perContribData, (row) => row.annualAmount)).toBeCloseTo(
      24_500,
      0,
    );
    expect(limitRoomLeft(householdLimits(summary))).toBeCloseTo(0, 0);
  });

  it("the second job ended June 30: Projected is the first job's, Year-end has both", async () => {
    const { rates } = await mia({
      first: "10",
      second: "10",
      secondEnds: "2026-06-30",
    });
    // The second job: 12 checks of $833.33, 10% of each.
    expect(rates).toEqual({
      projected: [60_000, 6_000, 10],
      yearEnd: [70_000, 7_000, 10],
      soFar: [62_500, 6_250, 10],
    });
  });
});
