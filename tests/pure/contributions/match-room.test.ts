/**
 * The match available is bounded by the IRS room: a match on more of pay than the employee
 * limit lets in can't be reached. Through the cap pass and buildContribAccounts, as the
 * Paycheck and Contributions pages read it. Invented people and figures.
 */
import "../../helpers/setup-mocks";
import { describe, it, expect } from "vitest";
import {
  capEffectiveContribs,
  capPassWithYearMoney,
} from "@/lib/pure/contributions/cap-pass";
import { buildContribAccounts } from "@/lib/pure/contributions/paycheck-accounts";
import {
  computeGroupedEmployerMatch,
  type GroupableMatchRow,
} from "@/lib/pure/contributions/employer-match";
import type { ContributionRow } from "@/lib/pure/contributions/contribution-rows";

const limits = {
  "401k_employee_limit": 20000,
  "401k_catchup_limit": 7000,
  "401k_super_catchup_limit": 10000,
  // Past any pay here, so neither bounds a match.
  "401k_compensation_limit": 1_000_000,
  "401k_total_additions_limit": 1_000_000,
  hsa_individual_limit: 4000,
  hsa_family_limit: 8000,
  hsa_catchup_limit: 1000,
};
const TAX_YEAR = 2030;

describe("computeGroupedEmployerMatch — deferralRoomShare", () => {
  const row = (over: Partial<GroupableMatchRow>): GroupableMatchRow => ({
    id: 1,
    jobId: 1,
    personId: 1,
    performanceAccountId: null,
    accountType: "401k",
    subType: null,
    parentCategory: "Retirement",
    annual: 15000, // 5% of 300,000
    contributionMethod: "percent_of_salary",
    salary: 300000,
    employerMatchType: "percent_of_contribution",
    employerMatchValue: 100,
    employerMatchRate: null,
    employerMaxMatchPct: 0.1,
    employerMatchTaxTreatment: "pre_tax",
    deferralRoomShare: null,
    ...over,
  });
  const matchOf = (over: Partial<GroupableMatchRow>) =>
    computeGroupedEmployerMatch([row(over)], limits).get(1)!;
  const ROOM = 20000 / 300000;

  it("a cap past the room: the match available stops at the room", () => {
    const m = matchOf({ deferralRoomShare: ROOM });
    expect(m.matchAnnual).toBeCloseTo(15000, 6);
    expect(m.matchAvailableAnnual).toBeCloseTo(20000, 6);
    expect(m.fullMatchShareOfPay).toBeCloseTo(ROOM, 9);
  });

  it("deferring the whole room: the match available is the match", () => {
    const m = matchOf({ annual: 20000, deferralRoomShare: ROOM });
    expect(m.matchAvailableAnnual).toBeCloseTo(m.matchAnnual, 6);
  });

  it("no room left: the match available is the match", () => {
    const m = matchOf({ deferralRoomShare: 0 });
    expect(m.matchAvailableAnnual).toBeCloseTo(15000, 6);
    expect(m.fullMatchShareOfPay).toBe(0);
  });

  it("a cap within the room, or no room given: unchanged", () => {
    for (const deferralRoomShare of [0.2, null]) {
      const m = matchOf({ deferralRoomShare });
      expect(m.matchAvailableAnnual).toBeCloseTo(30000, 6);
      expect(m.fullMatchShareOfPay).toBeCloseTo(0.1, 9);
    }
  });
});

let nextId = 1;
function contrib(
  over: Partial<ContributionRow> & { hsaCoverageType?: string | null },
) {
  return {
    id: nextId++,
    personId: 1,
    jobId: 10,
    performanceAccountId: null,
    accountType: "401k",
    subType: null,
    label: null,
    parentCategory: "Retirement",
    contributionMethod: "percent_of_salary" as const,
    contributionValue: "5",
    taxTreatment: "pre_tax",
    employerMatchType: "percent_of_contribution" as const,
    employerMatchValue: "100",
    employerMaxMatchPct: "0.10",
    employerMatchTaxTreatment: "pre_tax" as const,
    hsaCoverageType: null,
    isPayrollDeducted: true,
    fromBonus: false,
    ownership: "individual" as const,
    ...over,
  } satisfies ContributionRow & Record<string, unknown>;
}

const BIWEEKLY = { periodsPerYear: 26, salaryDivisor: 26, paydays: 26 };

/** The cap pass's context for person 1 at `age`, paid by each of `jobs` (ids 10, 20, …)
 *  for its `share` of the year. */
function passContext({ age = 40, jobs = [{ pay: 300000, share: 1 }] }) {
  const jobSalaries = jobs.map(({ pay, share }, i) => ({
    job: { id: 10 * (i + 1), personId: 1 },
    salary: pay,
    totalComp: pay * share,
    checks: { ...BIWEEKLY, total: BIWEEKLY.paydays * share },
  }));
  return {
    activeJobs: jobSalaries.map(({ job }) => ({
      ...job,
      payPeriod: "biweekly",
    })),
    jobSalaries,
    people: [{ id: 1, birthYear: TAX_YEAR - age }],
    limits,
    filingStatus: "Single",
    taxYear: TAX_YEAR,
  };
}

/** buildContribAccounts on the pass's rows, job by job. */
function accounts(
  rows: ReturnType<typeof contrib>[],
  { age = 40, jobs }: Parameters<typeof passContext>[0] = {},
) {
  const ctx = passContext({ age, jobs });
  const { jobSalaries } = ctx;
  const capped = capEffectiveContribs(rows, ctx);
  return jobSalaries.flatMap(({ job, salary }) =>
    buildContribAccounts(
      // The pass's rows stand in for the services' resolved rows.
      capped.filter((c) => c.jobId === job.id) as never,
      [],
      salary,
      BIWEEKLY,
      { limits, ageAtYearEnd: age },
    ),
  );
}

describe("buildContribAccounts — the match available within the IRS room", () => {
  it("300,000 at 5% with a 10% cap: available at the 20,000 limit, not at 30,000", () => {
    const [a] = accounts([contrib({})]);
    expect(a!.employerMatch).toBeCloseTo(15000, 2);
    expect(a!.employerMatchAvailable).toBeCloseTo(20000, 2);
    expect(a!.fullMatchShareOfPay).toBeCloseTo(20000 / 300000, 6);
  });

  it("age 52: the catch-up adds to the room", () => {
    const [a] = accounts([contrib({})], { age: 52 });
    expect(a!.employerMatchAvailable).toBeCloseTo(27000, 2);
  });

  it("a Roth + Traditional split shares one room", () => {
    const [trad, roth] = accounts([
      contrib({ contributionValue: "3" }),
      contrib({ contributionValue: "2", taxTreatment: "tax_free" }),
    ]);
    expect(
      trad!.employerMatchAvailable! + roth!.employerMatchAvailable!,
    ).toBeCloseTo(20000, 2);
  });

  it("two jobs: job A fills the limit, so job B's available match is its match", () => {
    const out = accounts(
      [
        contrib({
          contributionMethod: "fixed_annual",
          contributionValue: "20000",
        }),
        contrib({
          jobId: 20,
          contributionValue: "0",
          employerMaxMatchPct: "0.06",
        }),
      ],
      {
        jobs: [
          { pay: 100000, share: 1 },
          { pay: 100000, share: 1 },
        ],
      },
    );
    expect(out[1]!.employerMatch).toBe(0);
    expect(out[1]!.employerMatchAvailable).toBe(0);
  });

  it("a mid-year job change: the room left this year, as a rate, at the new job's yearly pay", () => {
    // Job A (Jan–Jun) put in 10,000; job B (Jul–Dec) pays 300,000 a year, 150,000 this year.
    // B's 10,000 of room is 6.67% of this year's pay: 20,000 a year at B's rate.
    const [, b] = accounts(
      [
        contrib({ contributionValue: "10" }),
        contrib({ jobId: 20, contributionValue: "5" }),
      ],
      {
        jobs: [
          { pay: 200000, share: 0.5 },
          { pay: 300000, share: 0.5 },
        ],
      },
    );
    expect(b!.employerMatch).toBeCloseTo(15000, 2);
    expect(b!.employerMatchAvailable).toBeCloseTo(20000, 2);
    expect(b!.fullMatchShareOfPay).toBeCloseTo(10000 / 150000, 6);
  });

  it("an HSA's employer money comes off its limit: available on the room it leaves", () => {
    const [a] = accounts(
      [
        contrib({
          accountType: "hsa",
          parentCategory: "Portfolio",
          taxTreatment: "hsa",
          hsaCoverageType: "self_only",
          contributionMethod: "fixed_annual",
          contributionValue: "1000",
          employerMaxMatchPct: "0.05",
        }),
      ],
      { jobs: [{ pay: 100000, share: 1 }] },
    );
    // 4,000 − the 1,000 match = 3,000 of employee money at most, under the match's 5,000 cap.
    expect(a!.employerMatchAvailable).toBeCloseTo(3000, 0);
  });
});

describe("the pass's year money (the Contributions summary) — the match available within the IRS room", () => {
  const yearMoney = (
    rows: ReturnType<typeof contrib>[],
    options: Parameters<typeof passContext>[0] = {},
  ) => capPassWithYearMoney(rows, passContext(options)).yearMoney();

  it("300,000 at 5% with a 10% cap: available at the 20,000 limit, not at 30,000", () => {
    const row = contrib({});
    const m = yearMoney([row]).get(row.id)!;
    expect(m.match).toBeCloseTo(15000, 2);
    expect(m.matchAvailable).toBeCloseTo(20000, 2);
  });

  it("a mid-year job: the room on this year's checks, so the available match is this year's", () => {
    // Half a year at 300,000: 150,000 paid. A 20% cap is 30,000 of it, past the 20,000 room.
    const row = contrib({ employerMaxMatchPct: "0.20" });
    const m = yearMoney([row], { jobs: [{ pay: 300000, share: 0.5 }] }).get(
      row.id,
    )!;
    expect(m.match).toBeCloseTo(7500, 2);
    expect(m.matchAvailable).toBeCloseTo(20000, 2);
  });
});
