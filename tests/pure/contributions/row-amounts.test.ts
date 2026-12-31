import { describe, expect, it } from "vitest";
import type { ContributionMethod } from "@/lib/config/enum-values";
import {
  contributionRowAmounts,
  jointRowAmounts,
  jointRows,
  rowAnnualContribution,
} from "@/lib/pure/contributions/row-amounts";
import { rowCard, rowPaySchedule } from "@/lib/pure/contributions/row-pay";
import { filterActiveJobs, findActiveJob } from "@/lib/pure/household/profiles";

const job = (id: number, personId: number, payPeriod: string) => ({
  id,
  personId,
  payPeriod,
  startDate: "2020-01-01",
  endDate: null,
  isSpeculative: false,
});
const row = (
  id: number,
  contributionMethod: ContributionMethod,
  contributionValue: number,
  extra: { jobId?: number; isActive?: boolean } = {},
) => ({
  id,
  personId: null,
  jobId: extra.jobId ?? null,
  ownership: "joint" as const,
  employerMatchType: "none" as const,
  contributionMethod,
  contributionValue,
  fromBonus: undefined,
  isActive: extra.isActive ?? true,
});
const asOf = new Date(2026, 2, 7);
const biweekly = [job(1, 1, "biweekly"), job(2, 2, "biweekly")];

describe("rowCard: whose cards show a row", () => {
  const ended = { ...job(3, 1, "biweekly"), endDate: "2026-03-06" };
  const lastDay = { ...job(4, 1, "biweekly"), endDate: "2026-03-07" };
  const later = { ...job(5, 1, "biweekly"), startDate: "2026-04-01" };
  const noPay = { ...job(6, 9, "biweekly"), payPeriod: undefined };
  const endedOnly = { ...ended, id: 7, personId: 8 };
  const secondNoPay = {
    ...job(10, 1, "biweekly"),
    startDate: "2026-02-01",
    payPeriod: undefined,
  };
  const jobs = [
    ...biweekly,
    ended,
    lastDay,
    later,
    noPay,
    endedOnly,
    secondNoPay,
  ];
  const own = (jobId: number | null, personId = 1) => ({
    jobId,
    personId,
    ownership: "individual" as const,
  });
  it.each([
    ["their current job's", own(1), { card: "person", personId: 1 }],
    ["their own with no job", own(null), { card: "person", personId: 1 }],
    [
      "a joint one their job pays",
      { ...own(1), personId: null, ownership: "joint" as const },
      { card: "person", personId: 1 },
    ],
    [
      "a joint one with no job",
      { ...own(null), personId: null, ownership: "joint" as const },
      { card: "joint", personId: null },
    ],
    ["an ended job's", own(3), { card: null, personId: 1 }],
    ["a second current job's", own(4), { card: "person", personId: 1 }],
    [
      "a second current job's with no pay entry",
      own(10),
      { card: null, personId: null },
    ],
    ["a job not started", own(5), { card: null, personId: null }],
    [
      "a person whose current job has no pay entry",
      own(null, 9),
      { card: null, personId: null },
    ],
    [
      "their own, with no job at all",
      own(null, 7),
      { card: "person", personId: 7 },
    ],
    [
      "their own, once their job ended",
      own(null, 8),
      { card: "person", personId: 8 },
    ],
  ])("%s", (_, contribution, card) => {
    expect(rowCard(contribution, jobs, asOf)).toEqual(card);
  });
});

describe("jointRows: the household's joint rows with their yearly and monthly money", () => {
  it("reads each method through the one per-row amount, the monthly in cents", () => {
    const rows = [
      row(1, "fixed_annual", 6500),
      row(2, "fixed_monthly", 300.1),
      row(3, "fixed_per_period", 100),
    ];
    const amounts = jointRowAmounts(rows, biweekly, asOf);
    expect(amounts.map((r) => [r.annual, r.periodsPerYear])).toEqual([
      [6500, 26],
      [300.1 * 12, 26],
      [2600, 26],
    ]);
    expect(
      jointRows(rows, biweekly, asOf).map((r) => [r.monthly, r.incomplete]),
    ).toEqual([
      [541.67, false],
      [300.1, false],
      [216.67, false],
    ]);
  });

  it("a per-check amount with no one schedule, or a percent, is $0 and incomplete", () => {
    const rows = jointRows(
      [row(1, "fixed_per_period", 100), row(2, "percent_of_salary", 6)],
      [job(1, 1, "biweekly"), job(2, 2, "monthly")],
      asOf,
    );
    expect(rows.map((r) => [r.monthly, r.incomplete])).toEqual([
      [0, true],
      [0, true],
    ]);
  });

  it("leaves out a joint row tied to a job and a row switched off", () => {
    const rows = jointRows(
      [
        row(1, "fixed_monthly", 100, { jobId: 1 }),
        row(2, "fixed_monthly", 100, { isActive: false }),
        row(3, "fixed_monthly", 100),
      ],
      biweekly,
      asOf,
    );
    expect(rows.map((r) => r.id)).toEqual([3]);
  });
});

describe("contributionRowAmounts beside a job held this year but not now (ownRowsOnly)", () => {
  // Job 1 is over, paid every other week; job 2 is the household's one current job, paid monthly.
  const jobs = [job(2, 2, "monthly"), job(1, 1, "biweekly")];
  const pays = [
    { job: jobs[0]!, salary: 60_000 },
    { job: jobs[1]!, salary: 90_000, ownRowsOnly: true as const },
  ];
  const own = {
    ...row(1, "fixed_per_period", 100),
    personId: 1,
    ownership: "individual" as const,
  };
  it.each([
    ["the job's own row: its 26 checks", { ...own, jobId: 1 }, 2600],
    ["its person's row with no job: no check", own, 0],
    [
      "a joint row: the current job's 12",
      row(1, "fixed_per_period", 100),
      1200,
    ],
  ])("%s", (_, contribution, yearly) => {
    const { annualById } = contributionRowAmounts(
      [
        {
          ...contribution,
          accountType: "brokerage",
          parentCategory: "Portfolio",
          taxTreatment: "after_tax",
          performanceAccountId: null,
          subType: null,
          label: null,
          employerMatchValue: null,
          employerMaxMatchPct: null,
        },
      ],
      jobs,
      pays,
    );
    expect(annualById.get(1)).toBe(yearly);
  });
});

describe("one person's job: the job Paycheck shows (findActiveJob)", () => {
  // Two current jobs, rows arriving with the later-started first: Paycheck
  // shows the one started first (findActiveJob), so a row with no job of
  // its own reads that one's schedule and pay, not the first row's.
  const later = { ...job(1, 1, "monthly"), startDate: "2024-06-01" };
  const earlier = { ...job(2, 1, "biweekly"), startDate: "2021-03-01" };
  const jobs = filterActiveJobs([later, earlier], asOf);
  const personRow = {
    ...row(9, "percent_of_salary", 10),
    personId: 1,
    ownership: "individual" as const,
  };
  const jobSalaries = jobs.map((j) => ({
    job: j,
    salary: j.id === 2 ? 100_000 : 40_000,
  }));

  it("the person's job is findActiveJob's for the schedule and the pay", () => {
    expect(findActiveJob([later, earlier], 1, asOf)?.id).toBe(2);
    const amount = rowAnnualContribution(personRow, jobs, jobSalaries);
    expect([amount.periodsPerYear, amount.salary, amount.annual]).toEqual([
      26, 100_000, 10_000,
    ]);
    expect(rowPaySchedule(personRow, jobs).job?.id).toBe(2);
  });

  it("the same whatever order the rows arrive in", () => {
    const flipped = filterActiveJobs([earlier, later], asOf);
    expect(flipped.map((j) => j.id)).toEqual(jobs.map((j) => j.id));
  });
});
