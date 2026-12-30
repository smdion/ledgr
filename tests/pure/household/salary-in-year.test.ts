/** What a Salary Profile pays one person in a year. Invented jobs. */
import { describe, it, expect } from "vitest";
import { personSalaryInYear } from "@/lib/pure/household/salary-in-year";
import { salaryEntry } from "../../helpers/salary-entry";

const job = (
  id: number,
  personId: number,
  startDate: string,
  endDate: string | null = null,
) => ({ id, personId, startDate, endDate, isSpeculative: false });
const jobs = [
  job(10, 1, "2020-01-01", "2028-06-30"),
  job(11, 1, "2028-07-01"),
  job(12, 2, "2020-01-01"),
];
const salaries = {
  "10": salaryEntry({ salary: 80000 }),
  "11": salaryEntry({ salary: 95000 }),
  "12": salaryEntry({ salary: 60000 }),
};

describe("personSalaryInYear", () => {
  it("counts only the person's own jobs held that year", () => {
    expect(personSalaryInYear(salaries, jobs, 1, 2027)).toBe(80000);
    expect(personSalaryInYear(salaries, jobs, 1, 2030)).toBe(95000);
    expect(personSalaryInYear(salaries, jobs, 2, 2030)).toBe(60000);
  });

  it("weighs two jobs held in turn by their months, and adds two held together", () => {
    // 80,000 to June 30, then 95,000: six months of each.
    expect(personSalaryInYear(salaries, jobs, 1, 2028)).toBe(87500);
    const together = [job(10, 1, "2020-01-01"), job(11, 1, "2020-01-01")];
    expect(personSalaryInYear(salaries, together, 1, 2028)).toBe(175000);
  });

  it("is 0 when the profile has no pay for the person's job", () => {
    expect(personSalaryInYear({ "12": salaries["12"] }, jobs, 1, 2030)).toBe(0);
  });
});
