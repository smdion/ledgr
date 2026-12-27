/**
 * Answer key, which job counts for a person. Worked by hand from the rule,
 * never read from `src/`. Invented household: Alex (person 1) and Sam
 * (person 2).
 *
 * The rule: a job is current from its first day through its last day, both
 * included. A person's counted job is their current job that started first;
 * on the same first day, the one with the lower id. A Salary Profile's
 * what-if job never counts. A job is worked in a year when it is held on
 * any day of that year.
 *
 * | id | Who  | Job         | First day  | Last day   |
 * | -- | ---- | ----------- | ---------- | ---------- |
 * | 31 | Alex | Harbor Bank | 2021-09-15 | none       |
 * | 34 | Alex | Lake School | 2019-04-01 | none       |
 * | 32 | Alex | Mill Store  | 2014-02-03 | 2019-03-29 |
 * | 30 | Alex | what-if     | 2010-01-01 | none       |
 * | 41 | Sam  | Pine Clinic | 2022-05-02 | 2026-06-30 |
 * | 40 | Sam  | Oak Clinic  | 2026-07-01 | none       |
 */
import { describe, expect, it } from "vitest";
import {
  countedJobs,
  findActiveJob,
  otherCurrentJobs,
  workedInYear,
} from "@/lib/pure/household/profiles";
import { parseLocalDateOnly } from "@/lib/utils/date";

const job = (
  id: number,
  personId: number,
  employerName: string,
  startDate: string,
  endDate: string | null = null,
  isSpeculative = false,
) => ({ id, personId, employerName, startDate, endDate, isSpeculative });

const ALEX = 1;
const SAM = 2;
const JOBS = [
  job(31, ALEX, "Harbor Bank", "2021-09-15"),
  job(34, ALEX, "Lake School", "2019-04-01"),
  job(32, ALEX, "Mill Store", "2014-02-03", "2019-03-29"),
  job(30, ALEX, "What-if", "2010-01-01", null, true),
  job(41, SAM, "Pine Clinic", "2022-05-02", "2026-06-30"),
  job(40, SAM, "Oak Clinic", "2026-07-01"),
];

const countedOn = (personId: number, day: string) =>
  findActiveJob(JOBS, personId, parseLocalDateOnly(day))?.id;

describe("answer key: which job counts", () => {
  it("household/PAY27-first [PAY-27] of two current jobs, the one that started first", () => {
    // June 30, 2026: Harbor Bank (2021) and Lake School (2019) are current,
    // Mill Store ended in 2019 and the what-if job never counts. 2019 is
    // first, though its id is higher and it comes later in the list.
    expect(countedOn(ALEX, "2026-06-30")).toBe(34);
    const lakeSchool = JOBS.find((j) => j.id === 34)!;
    expect(
      otherCurrentJobs(JOBS, lakeSchool, parseLocalDateOnly("2026-06-30")),
    ).toEqual(["Harbor Bank"]);
  });

  it("household/PAY27-days [PAY-27] a job counts on its last day, and the next one from its first", () => {
    expect(countedOn(SAM, "2026-06-30")).toBe(41);
    expect(countedOn(SAM, "2026-07-01")).toBe(40);
    // Between Mill Store's last day and Lake School's first, Alex has none.
    expect(countedOn(ALEX, "2019-03-29")).toBe(32);
    expect(countedOn(ALEX, "2019-03-30")).toBeUndefined();
    expect(countedOn(ALEX, "2019-04-01")).toBe(34);
  });

  it("household/PAY27-tie [PAY-27] two jobs from the same day: the lower id", () => {
    const sameDay = [
      job(52, ALEX, "Second", "2024-01-08"),
      job(51, ALEX, "First", "2024-01-08"),
    ];
    expect(
      findActiveJob(sameDay, ALEX, parseLocalDateOnly("2026-06-30"))?.id,
    ).toBe(51);
  });

  it("household/PAY27-each [PAY-27] a household counts one job a person, the earliest first", () => {
    // Alex's Lake School (2019), then Sam's Pine Clinic (2022) in June and
    // Oak Clinic (2026) in July.
    const ids = (day: string) =>
      countedJobs(JOBS, parseLocalDateOnly(day)).map((j) => j.id);
    expect(ids("2026-06-30")).toEqual([34, 41]);
    expect(ids("2026-07-01")).toEqual([34, 40]);
  });

  it("household/PAY27-year [PAY-27] a year is worked when a job is held on any day of it", () => {
    const night = [job(61, SAM, "Night Shift", "2024-12-31", "2025-01-01")];
    expect(
      [2023, 2024, 2025, 2026].map((y) => workedInYear(night, SAM, y)),
    ).toEqual([false, true, true, false]);
    // The what-if job alone is no work.
    expect(workedInYear(JOBS, ALEX, 2013)).toBe(false);
    expect(workedInYear(JOBS, ALEX, 2014)).toBe(true);
  });
});
