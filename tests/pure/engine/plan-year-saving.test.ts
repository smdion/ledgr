/**
 * What the plan's first year saves over its whole year (planYearSaving),
 * hand-worked on two earners: Ann (90,000) and Bo (60,000). Ann saves 5,000
 * a year and Bo 3,000; the match is 6,000, 25% of it on Ann's row and 75% on
 * Bo's. The whole year is 5,000 + 3,000 + 6,000 = 14,000.
 */
import { describe, expect, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { planYearSaving } from "@/lib/pure/engine/plan-year-saving";
import type {
  ContributionSpec,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import { BO_401K, twoEarners } from "../fixtures/two-earners";
import { planJobs } from "../fixtures/plan-jobs";

const row = (
  personId: number,
  baseAnnual: number,
  employerShare: number,
  more: Partial<ContributionSpec> = {},
): Partial<ContributionSpec> => ({
  category: "401k",
  name: personId === 1 ? "Ann" : "Bo",
  method: "fixed_annual",
  value: baseAnnual,
  salaryFraction: 0,
  baseAnnual,
  personId,
  employerShare,
  contributionAccountId: personId,
  account: BO_401K,
  ...more,
});

const ROWS = [row(1, 5_000, 0.25), row(2, 3_000, 0.75)];

const none = { "403b": 0, hsa: 0, ira: 0, brokerage: 0 };

function household(
  overrides: Partial<ProjectionInput> = {},
  rows: Partial<ContributionSpec>[] = ROWS,
) {
  const input = twoEarners(
    {
      baseYearContributions: { "401k": 8_000, ...none },
      ...overrides,
    },
    rows,
  );
  const { contributionSpecs, baseYearEmployerMatch } = input;
  if (!contributionSpecs || !baseYearEmployerMatch)
    throw new Error("the household has no contribution rows");
  return { ...input, contributionSpecs, baseYearEmployerMatch };
}

const on = (month: number, day: number) => new Date(2026, month - 1, day);

/** A plan whose balances are today's. */
const saving = (input: ReturnType<typeof household>) =>
  planYearSaving(input, input.asOfDate);

/** One job of Bo's. */
const bo = (job: { start?: string; end?: string; pay?: number }) =>
  planJobs({ 2: { pay: 60_000, ...job } });
/** Bo retired in 2025; Ann, and so the plan, retires later. */
const BO_RETIRED = { 2: 2025 };
const RETIRED_BO = household({ retirementYearByPerson: BO_RETIRED });

describe("planYearSaving", () => {
  // UD-01 leaves year 0 one month on December 15 and none from December 16.
  it.each([
    [1, 1],
    [12, 12],
    [12, 15],
    [12, 16],
    [12, 26],
    [12, 31],
  ])("as of %i/%i it is the whole year's 14,000", (month, day) => {
    const input = household({ asOfDate: on(month, day) });
    expect(saving(input)).toEqual({ yearly: 14_000, until: 1 });
    const [first] = calculateProjection(input).projectionByYear;
    expect(first!.annualizedReturnRate).toBe(0.06);
  });

  it("is what the engine's year 0 saves when the whole year is ahead", () => {
    const input = household({ asOfDate: on(1, 1) });
    const [first] = calculateProjection(input).projectionByYear;
    if (first?.phase !== "accumulation") throw new Error("year 0 is retired");
    expect(first.totalEmployee + first.totalEmployer).toBe(14_000);
  });

  it("a limit already used up this year takes nothing off the whole year", () => {
    const used = {
      partYear: { 2026: { share: 1 / 26, paid: 25 / 26, left: 0 } },
    };
    const input = household({ asOfDate: on(12, 12) }, [
      row(1, 5_000, 0.25, used),
      row(2, 3_000, 0.75),
    ]);
    expect(saving(input)?.yearly).toBe(14_000);
  });

  // Ann sets 30,000 and her limit keeps 23,500: the plan saves the other
  // 6,500 in a brokerage account. 30,000 + 3,000 + 6,000 = 39,000. The
  // Projection takes the 20% income tax on the 6,500 first: 1,300 less.
  it("counts money over a limit, before its income tax", () => {
    const over = { configured: { value: 30_000, baseAnnual: 30_000 } };
    const input = household(
      {
        asOfDate: on(1, 1),
        baseYearContributions: { "401k": 26_500, ...none },
      },
      [row(1, 23_500, 0.25, over), row(2, 3_000, 0.75)],
    );
    expect(saving(input)?.yearly).toBe(39_000);
    const [first] = calculateProjection(input).projectionByYear;
    if (first?.phase !== "accumulation") throw new Error("year 0 is retired");
    expect(first.totalEmployee + first.totalEmployer).toBe(37_700);
  });

  // Without Bo: 5,000 + 25% of 6,000 = 6,500.
  it("leaves out someone who retired before this year, or whose job starts later", () => {
    const later = (start: string) => household({ jobs: bo({ start }) });
    for (const input of [later("2026-07-01"), later("2027-01-01"), RETIRED_BO])
      expect(saving(input)).toEqual({ yearly: 6_500, until: 1 });
  });

  it("counts someone who holds a job today and starts another later", () => {
    const jobs = [
      ...bo({ end: "2026-07-31" }),
      ...bo({ start: "2026-08-01", pay: 80_000 }),
    ];
    expect(saving(household({ jobs }))).toEqual({ yearly: 14_000, until: 1 });
  });

  // The pace line counts to June 1, when Bo is still at work: all of it is due.
  it("counts a job held today whole, though it ends later this year", () => {
    const input = household({
      asOfDate: on(6, 1),
      jobs: bo({ end: "2026-09-30" }),
    });
    expect(saving(input)).toEqual({ yearly: 14_000, until: 1 });
  });

  // A flat employer amount with no contribution has no row: here Bo's 75%.
  it("with someone away, leaves out employer money no row holds", () => {
    const input = household({}, [row(1, 5_000, 0.25)]);
    const away = { ...input, retirementYearByPerson: BO_RETIRED };
    expect(saving(away)?.yearly).toBe(6_500);
    expect(saving(input)?.yearly).toBe(11_000);
  });

  it("keeps a joint row while anyone works, and saves none when nobody does", () => {
    const joint = row(1, 1_200, 0, {
      personId: null,
      contributionAccountId: 3,
    });
    const rows = [...ROWS, joint];
    expect(
      saving(household({ retirementYearByPerson: BO_RETIRED }, rows))?.yearly,
    ).toBe(7_700);
    const jobs = planJobs({
      1: { pay: 90_000, start: 2027 },
      2: { pay: 60_000, start: 2027 },
    });
    expect(saving(household({ jobs }, rows))).toEqual({ yearly: 0, until: 1 });
  });

  it("saves none in a gap year that stops saving", () => {
    const input = household({
      retirementYearByPerson: BO_RETIRED,
      gapYearStopSaving: true,
    });
    expect(saving(input)?.yearly).toBe(0);
  });

  describe("the retirement year", () => {
    const retiring = (asOfDate: Date, months?: Record<number, number>) =>
      saving(
        household({
          asOfDate,
          retirementYear: 2026,
          retirementYearWorkMonths: months,
        }),
      );

    // June 30 leaves July to December. Both stop on September 30: 9 of 12.
    it("runs until the last one stops", () => {
      expect(retiring(on(6, 30), { 1: 3, 2: 3 })).toEqual({
        yearly: 14_000,
        until: 0.75,
      });
      expect(retiring(on(6, 30), { 1: 1, 2: 3 })?.until).toBe(0.75);
    });

    // A job that ends December 31 has 0 months left from December 16.
    it("still runs all year for a December 31 end, once no months are left", () => {
      expect(retiring(on(12, 15), { 1: 1, 2: 1 })?.until).toBe(1);
      expect(retiring(on(12, 20), { 1: 0, 2: 0 })?.until).toBe(1);
    });

    it("is null once retired", () => {
      expect(retiring(on(12, 20))).toBeNull();
    });
  });
});
