/**
 * Money already put in this year counts against a person's limit: on the Auto Maximize suggestion
 * (the cap pass's room for a row) and in the projection's first year. Invented households only.
 */
import { describe, expect, it } from "vitest";
import {
  capForRequest,
  type CapJob,
  type JobYearPay,
} from "@/lib/pure/contributions/cap-request";
import type { CapPassRow } from "@/lib/pure/contributions/cap-pass";
import { autoMaxView } from "@/lib/pure/contributions/auto-max";
import { capContributions } from "@/lib/pure/contributions/cap-contributions";
import { jobChecksLeft } from "@/lib/pure/paycheck/job-last-check";
import { payCalendarDay } from "@/lib/utils/date";
import {
  BLANK_SALARY_ENTRY,
  type SalaryEntry,
} from "@/lib/db/shapes/salary-entry-defaults";

const YEAR = 2030;
const limits = {
  "401k_employee_limit": 24_500,
  "401k_catchup_limit": 8_000,
  "401k_super_catchup_limit": 11_250,
  "401k_total_additions_limit": 72_000,
  ira_limit: 7_500,
  ira_catchup_limit: 1_100,
  hsa_individual_limit: 4_400,
  hsa_family_limit: 8_750,
  hsa_catchup_limit: 1_000,
};

const job = (
  id: number,
  personId: number,
  startDate: string,
  endDate: string | null = null,
): CapJob & { startDate: string; endDate: string | null } => ({
  id,
  personId,
  payPeriod: "monthly",
  startDate,
  endDate,
  isSpeculative: false,
  anchorPayDate: null,
  bonusMonth: null,
  bonusDayOfMonth: null,
});

type Row = CapPassRow & {
  accountType: "401k" | "ira" | "hsa";
  contributionMethod: NonNullable<CapPassRow["contributionMethod"]>;
  contributionValue: string;
  taxTreatment: string;
  subType: null;
  label: null;
  parentCategory: string;
  employerMatchValue: null;
  employerMaxMatchPct: null;
  fromBonus: boolean;
};
const row = (
  id: number,
  personId: number,
  jobId: number | null,
  accountType: Row["accountType"],
  contributionMethod: Row["contributionMethod"],
  value: number,
  hsaCoverageType: string | null = null,
): Row => ({
  id,
  personId,
  jobId,
  performanceAccountId: null,
  accountType,
  subType: null,
  label: null,
  parentCategory: "Retirement",
  fromBonus: false,
  contributionMethod,
  contributionValue: String(value),
  taxTreatment:
    accountType === "hsa"
      ? "hsa"
      : accountType === "ira"
        ? "tax_free"
        : "pre_tax",
  employerMatchType: null,
  employerMatchValue: null,
  employerMaxMatchPct: null,
  isPayrollDeducted: jobId !== null,
  hsaCoverageType,
  ownership: "individual",
});

const salaryEntry = (salary: number): SalaryEntry => ({
  ...BLANK_SALARY_ENTRY,
  salary,
});

type Household = {
  people: { id: number; birthYear: number }[];
  filingStatus: string;
  asOf: Date;
  jobs: ReturnType<typeof job>[];
  pay: Record<number, number>;
  rows: Row[];
};

/** The Auto Maximize suggestion for `rowId` on the Paycheck card: the cap pass on every row the
 *  household has this year, then the card's view of that row. */
function suggestion(h: Household, rowId: number) {
  const capped = capForRequest(
    h.rows,
    {
      people: h.people,
      limits,
      filingStatus: h.filingStatus,
      taxYear: YEAR,
      asOf: h.asOf,
    },
    h.jobs,
    new Map(
      Object.entries(h.pay).map(([id, s]) => [Number(id), salaryEntry(s)]),
    ),
    new Map(),
  );
  const r = capped.find((c) => c.id === rowId)!;
  const own = h.jobs.find((j) => j.id === r.jobId);
  return autoMaxView({
    row: r,
    salary: own ? h.pay[own.id] : undefined,
    periodsPerYear: own ? 12 : undefined,
  });
}

/** Jordan, 40: an old job's 401(k) took $4,000 a month January to May ($20,000), and a
 *  $120,000 job from July 1 puts in 5%. Six checks of $10,000 are left to it this year. */
const jordan: Household = {
  people: [{ id: 1, birthYear: YEAR - 40 }],
  filingStatus: "Single",
  asOf: new Date(YEAR, 7, 14),
  jobs: [
    job(1, 1, `${YEAR - 5}-03-01`, `${YEAR}-05-31`),
    job(2, 1, `${YEAR}-07-01`),
  ],
  pay: { 1: 96_000, 2: 120_000 },
  rows: [
    row(11, 1, 1, "401k", "fixed_per_period", 4_000),
    row(21, 1, 2, "401k", "percent_of_salary", 5),
  ],
};

describe("the Auto Maximize suggestion counts money already in this year", () => {
  it("two jobs in a row: room $4,500 on $60,000 of pay left is 7%, not 20%", () => {
    expect(suggestion(jordan, 21).target?.target).toBe(7);
  });

  it("the card shows this year's money: 7% puts in $4,200, 5% now puts in $3,000", () => {
    const target = suggestion(jordan, 21).target;
    expect(target?.targetThisYear).toBeCloseTo(4_200, 2);
    expect(target?.currentThisYear).toBeCloseTo(3_000, 2);
  });

  it("at 50 the catch-up adds its room: $12,500 on $60,000 is 20%", () => {
    const older = { ...jordan, people: [{ id: 1, birthYear: YEAR - 52 }] };
    expect(suggestion(older, 21).target?.target).toBe(20);
  });

  it("a new job's pay bounds it (415(c)): one $5,000 December check allows 100%, not 290%", () => {
    // $10,000 already in by May; the new $60,000 job starts Dec 1 and pays $5,000 this year.
    const late: Household = {
      ...jordan,
      asOf: new Date(YEAR, 11, 5),
      jobs: [jordan.jobs[0]!, job(2, 1, `${YEAR}-12-01`)],
      pay: { 1: 96_000, 2: 60_000 },
      rows: [row(11, 1, 1, "401k", "fixed_per_period", 2_000), jordan.rows[1]!],
    };
    expect(suggestion(late, 21).target?.target).toBe(100);
  });

  it("a row set to 0 is sized too", () => {
    const zero = {
      ...jordan,
      rows: [jordan.rows[0]!, row(21, 1, 2, "401k", "percent_of_salary", 0)],
    };
    expect(suggestion(zero, 21).target?.target).toBe(7);
  });

  it("an old job that filled the limit leaves nothing, and says so", () => {
    const full = {
      ...jordan,
      rows: [row(11, 1, 1, "401k", "fixed_per_period", 5_000), jordan.rows[1]!],
    };
    const view = suggestion(full, 21);
    expect(view.target).toBeNull();
    expect(view.limitUsedByOthers).toBe(true);
  });

  /** Riley holds two jobs at once: $100,000 (the card's) and $50,000, each at 10%. */
  const riley: Household = {
    people: [{ id: 1, birthYear: YEAR - 35 }],
    filingStatus: "Single",
    asOf: new Date(YEAR, 2, 1),
    jobs: [job(1, 1, `${YEAR - 8}-01-01`), job(2, 1, `${YEAR - 2}-01-01`)],
    pay: { 1: 100_000, 2: 50_000 },
    rows: [
      row(11, 1, 1, "401k", "percent_of_salary", 10),
      row(21, 1, 2, "401k", "percent_of_salary", 10),
    ],
  };
  it("two jobs at once: each counts the other's $5,000 or $10,000", () => {
    expect(suggestion(riley, 11).target?.target).toBe(19);
    expect(suggestion(riley, 21).target?.target).toBe(29);
  });

  /** Alex earns $90,000; Sam has no job and puts $200 a month into an IRA. */
  const couple: Household = {
    people: [
      { id: 1, birthYear: YEAR - 45 },
      { id: 2, birthYear: YEAR - 43 },
    ],
    filingStatus: "MFJ",
    asOf: new Date(YEAR, 3, 1),
    jobs: [job(1, 1, `${YEAR - 10}-01-01`)],
    pay: { 1: 90_000 },
    rows: [
      row(12, 1, null, "ira", "fixed_annual", 7_500),
      row(22, 2, null, "ira", "fixed_monthly", 200),
    ],
  };
  it("a person with no job and their own IRA keeps a year's room: $625 a month", () => {
    expect(suggestion(couple, 22).target?.target).toBe(625);
  });

  it("a family HSA couple: the spouse's money and an ended job's both count", () => {
    // Family limit $8,750: Alex's job puts in $3,000; Sam's old job put $500 a month January to
    // March ($1,500). Sam's own HSA row has $4,250 left: $354.16 a month.
    const hsa: Household = {
      ...couple,
      jobs: [...couple.jobs, job(2, 2, `${YEAR - 3}-01-01`, `${YEAR}-03-31`)],
      pay: { 1: 90_000, 2: 40_000 },
      rows: [
        row(13, 1, 1, "hsa", "fixed_per_period", 250, "family"),
        row(23, 2, 2, "hsa", "fixed_per_period", 500, "family"),
        row(24, 2, null, "hsa", "fixed_monthly", 100, "family"),
      ],
    };
    expect(suggestion(hsa, 24).target?.target).toBeCloseTo(354.16, 2);
  });
});

/** The projection's first year: capContributions with the jobs the plan follows (one per person)
 *  and the jobs that ended this year, whose money is already in. */
function firstYear(
  h: Household,
  followed: ReturnType<typeof job>[],
  ended: ReturnType<typeof job>[],
) {
  const pay = (j: ReturnType<typeof job>): JobYearPay & { job: CapJob } => ({
    job: j,
    salary: h.pay[j.id]!,
    bonusGross: 0,
    totalComp: h.pay[j.id]!,
  });
  const { activeContribs } = capContributions(
    { limits, limitsYear: YEAR, earlierLimits: [], held: [] },
    0.02,
    h.people.map((p) => ({ id: p.id, spousePersonId: null })),
    new Map(h.people.map((p) => [p.id, p.birthYear])),
    { status: h.filingStatus },
    h.asOf,
    h.rows,
    followed,
    { jobSalaries: followed.map(pay), endedThisYear: ended.map(pay) },
  );
  return activeContribs;
}

describe("the projection's first year counts money already in through an ended job", () => {
  // Sam put $3,200 a month into Job A's 401(k) through May ($16,000). Job B pays $2,000 a month
  // into its 401(k) from June 1: seven checks, $14,000, against the $8,500 left.
  const sam: Household = {
    people: [{ id: 1, birthYear: YEAR - 40 }],
    filingStatus: "Single",
    asOf: new Date(YEAR, 5, 10),
    jobs: [
      job(1, 1, `${YEAR - 4}-01-01`, `${YEAR}-05-31`),
      job(2, 1, `${YEAR}-06-01`),
    ],
    pay: { 1: 80_000, 2: 90_000 },
    rows: [
      row(11, 1, 1, "401k", "fixed_per_period", 3_200),
      row(21, 1, 2, "401k", "fixed_per_period", 2_000),
    ],
  };
  const [jobA, jobB] = sam.jobs as [
    ReturnType<typeof job>,
    ReturnType<typeof job>,
  ];
  const paidAtB = () => {
    const { paid } = jobChecksLeft(jobB, "monthly", payCalendarDay(sam.asOf));
    return paid * 2_000;
  };

  it("Job B's money left this year is the $8,500 room less what it has paid", () => {
    const [b] = firstYear(sam, [jobB], [jobA]);
    expect(b!.id).toBe(21);
    expect(b!.partYear?.[YEAR]?.left).toBeCloseTo(8_500 - paidAtB(), 2);
  });

  it("the ended job's rows don't enter the plan", () => {
    expect(firstYear(sam, [jobB], [jobA]).map((r) => r.id)).toEqual([21]);
  });

  it("at 52 the catch-up's room is left too: $16,500 less what it has paid", () => {
    const older = { ...sam, people: [{ id: 1, birthYear: YEAR - 52 }] };
    const [b] = firstYear(older, [jobB], [jobA]);
    expect(b!.partYear?.[YEAR]?.left).toBeCloseTo(14_000 - paidAtB(), 2);
  });

  it("with no ended job the year is as before", () => {
    const [b] = firstYear(sam, [jobB], []);
    expect(b!.partYear?.[YEAR]?.left).toBeCloseTo(14_000 - paidAtB(), 2);
  });

  it("a second job held now, which the plan doesn't follow, is left out as before", () => {
    // Job C runs beside Job B; the plan follows B only, so C's $12,000 neither enters nor counts.
    const both: Household = {
      ...sam,
      jobs: [...sam.jobs, job(3, 1, `${YEAR - 1}-01-01`)],
      pay: { ...sam.pay, 3: 40_000 },
      rows: [...sam.rows, row(31, 1, 3, "401k", "fixed_per_period", 1_000)],
    };
    const out = firstYear(both, [jobB], [jobA]);
    expect(out.map((r) => r.id)).toEqual([21]);
    expect(out[0]!.partYear?.[YEAR]?.left).toBeCloseTo(8_500 - paidAtB(), 2);
  });

  it("a spouse with no job keeps their own IRA's year", () => {
    // Casey has no job and puts $300 a month into an IRA; Sam's ended job changes nothing there.
    const own: Household = {
      ...sam,
      people: [...sam.people, { id: 2, birthYear: YEAR - 38 }],
      filingStatus: "MFJ",
      rows: [...sam.rows, row(31, 2, null, "ira", "fixed_monthly", 300)],
    };
    const ira = (ended: ReturnType<typeof job>[]) =>
      firstYear(own, [jobB], ended).find((r) => r.id === 31)!;
    expect(ira([jobA]).cap?.cappedAnnual).toBeCloseTo(3_600, 2);
    expect(ira([jobA]).partYear).toEqual(ira([]).partYear);
  });

  it("a family HSA: an ended job's HSA money counts against the couple's limit", () => {
    // Family limit $8,750 for the year (Sam's old job covered January to May, the new one the
    // rest). Old job: $700 a month to May ($3,500, already in). Alex's job asks $3,000 and Sam's
    // new job $3,500 ($500 a month for seven months): $1,250 over the $5,250 left. The pass cuts
    // both spouses' rows by one share, 1,250 / 6,500, so Sam's new job keeps $2,826.92.
    const couple: Household = {
      ...sam,
      people: [
        { id: 1, birthYear: YEAR - 40 },
        { id: 2, birthYear: YEAR - 41 },
      ],
      filingStatus: "MFJ",
      jobs: [...sam.jobs, job(3, 2, `${YEAR - 6}-01-01`)],
      pay: { ...sam.pay, 3: 70_000 },
      rows: [
        row(11, 1, 1, "hsa", "fixed_per_period", 700, "family"),
        row(21, 1, 2, "hsa", "fixed_per_period", 500, "family"),
        row(31, 2, 3, "hsa", "fixed_per_period", 250, "family"),
      ],
    };
    const jobC = couple.jobs[2]!;
    const out = firstYear(couple, [jobB, jobC], [jobA]);
    const b = out.find((r) => r.id === 21)!;
    expect(b.partYear?.[YEAR]?.left).toBeCloseTo(
      3_500 * (1 - 1_250 / 6_500) - paidAtB() / 4,
      2,
    );
    // With no ended job the couple's $6,500 fits: Sam's new job keeps its $3,500.
    const before = firstYear(couple, [jobB, jobC], []).find(
      (r) => r.id === 21,
    )!;
    expect(before.partYear?.[YEAR]?.left).toBeCloseTo(3_500 - paidAtB() / 4, 2);
  });
});
