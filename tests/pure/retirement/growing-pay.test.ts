/** Whose pay the projection grows: pay in a year after this one, below the cap, at a stored raise. */
import { describe, expect, it } from "vitest";
import { growingPay } from "@/lib/pure/retirement/growing-pay";
import { planJobs } from "../fixtures/plan-jobs";

type Input = Parameters<typeof growingPay>[0];

const PEOPLE = [
  { personId: 1, name: "Ann", salaryAnnualIncrease: "0.04" },
  { personId: 2, name: "Bo", salaryAnnualIncrease: "0.02" },
];
const PAY = { 1: 90_000, 2: 70_000 };
const ANN = { name: "Ann", rate: 0.04 };
const BO = { name: "Bo", rate: 0.02 };

/** Two earners in 2026 whose plan retires in 2046. */
const input = (changes: Partial<Input> = {}): Input => ({
  asOfDate: new Date("2026-06-01T12:00:00"),
  withdrawalsStartYear: 2046,
  salaryByPerson: PAY,
  salaryCap: null,
  ...changes,
});

describe("growingPay", () => {
  it("is each person's own raise, named, when they have pay", () => {
    expect(growingPay(input(), PAY, PEOPLE)).toEqual([ANN, BO]);
  });

  it("leaves out a person with no pay, and still names the one left", () => {
    const pay = { 2: 70_000 };
    expect(growingPay(input({ salaryByPerson: pay }), pay, PEOPLE)).toEqual([
      BO,
    ]);
  });

  it("names nobody in a household of one", () => {
    const pay = { 1: 90_000 };
    expect(
      growingPay(input({ salaryByPerson: pay }), pay, PEOPLE.slice(0, 1)),
    ).toEqual([{ name: null, rate: 0.04 }]);
  });

  it("leaves out pay at the salary cap, and a person with no stored rate", () => {
    const pay = { 1: 90_000, 2: 89_999, 3: 50_000 };
    expect(
      growingPay(input({ salaryByPerson: pay, salaryCap: 90_000 }), pay, [
        ...PEOPLE,
        { personId: 3, name: "Cy", salaryAnnualIncrease: null },
      ]),
    ).toEqual([BO]);
  });

  it("leaves everyone out when the plan retires this year or next", () => {
    for (const withdrawalsStartYear of [2026, 2027])
      expect(growingPay(input({ withdrawalsStartYear }), PAY, PEOPLE)).toEqual(
        [],
      );
    expect(
      growingPay(input({ withdrawalsStartYear: 2028 }), PAY, PEOPLE),
    ).toEqual([ANN, BO]);
  });

  it("leaves out a person whose job ends this year, and keeps one ending next year", () => {
    const ending = (end: number) =>
      growingPay(
        input({ jobs: planJobs({ 1: { pay: 90_000, end } }) }),
        PAY,
        PEOPLE,
      );
    expect(ending(2026)).toEqual([BO]);
    expect(ending(2027)).toEqual([ANN, BO]);
  });

  it("leaves out a spouse who retires next year while the plan retires later", () => {
    expect(
      growingPay(
        input({ retirementYearByPerson: { 1: 2046, 2: 2027 } }),
        PAY,
        PEOPLE,
      ),
    ).toEqual([ANN]);
  });

  it("keeps a person whose next job starts later, unless the plan retires first", () => {
    const startingIn2029 = (withdrawalsStartYear: number) =>
      growingPay(
        input({
          withdrawalsStartYear,
          jobs: planJobs({ 2: { pay: 70_000, start: 2029 } }),
        }),
        PAY,
        PEOPLE,
      );
    expect(startingIn2029(2046)).toEqual([ANN, BO]);
    expect(startingIn2029(2028)).toEqual([ANN]);
  });

  it("keeps a job that ends in the retirement year: its months are paid", () => {
    expect(
      growingPay(
        input({
          withdrawalsStartYear: 2027,
          retirementYearWorkMonths: { 1: 6 },
          jobs: planJobs({ 1: { pay: 90_000, end: "2027-06-30" } }),
        }),
        PAY,
        PEOPLE,
      ),
    ).toEqual([ANN]);
  });
});
