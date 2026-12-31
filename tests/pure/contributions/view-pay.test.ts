/** Invented jobs: one at $52,000 a year, paid biweekly from Friday January 2, 2026, with 5 of
 *  its 26 checks paid by March 1 unless a case says so. */
import { describe, expect, it } from "vitest";
import { endedPayByCard, payByView } from "@/lib/pure/contributions/view-pay";
import { payCalendarDayOf } from "@/lib/utils/date";

const job = {
  id: 1,
  personId: 1,
  isSpeculative: false,
  firstCheckEarlyYear: null,
  payPeriod: "biweekly" as const,
  anchorPayDate: "2026-01-02",
  startDate: "2020-01-01",
  endDate: null,
  bonusMonth: null,
  bonusDayOfMonth: null,
};
const pay = {
  job: { id: 1, personId: 1 },
  salary: 52000,
  bonusGross: 0,
  totalComp: 52000,
};
const current = [{ job, pay }];
const MAR_1 = payCalendarDayOf("2026-03-01");

describe("payByView", () => {
  it("adds an ended job's pay to Year to date and Year-end, not to Projected", () => {
    expect(payByView(current, MAR_1, 6000)).toEqual({
      projected: 52000,
      blended: 58000,
      ytd: 16000,
    });
  });

  it("with no check paid yet, reads the ended job's pay alone, or with none $0", () => {
    const jan1 = payCalendarDayOf("2026-01-01");
    expect(payByView(current, jan1, 6000).ytd).toBe(6000);
    // A year that hasn't begun: a January 1 check isn't paid either.
    expect(payByView(current, null, 0).ytd).toBe(0);
    expect(payByView(current, jan1, 0)).toEqual({
      projected: 52000,
      blended: 52000,
      ytd: 0,
    });
  });

  it("with no current job, reads only the ended job's pay", () => {
    expect(payByView([], MAR_1, 6000)).toEqual({
      projected: 0,
      blended: 6000,
      ytd: 6000,
    });
  });

  it("adds up two jobs held at once", () => {
    expect(payByView([...current, ...current], MAR_1, 0)).toEqual({
      projected: 104000,
      blended: 104000,
      ytd: 20000,
    });
  });
});

describe("endedPayByCard", () => {
  const job = (id: number, personId: number, totalComp: number) => ({
    job: { id, personId },
    totalComp,
  });
  const ended = true as const;

  // Job 1 is current. Job 4's money is on no card; job 3's is on both kinds.
  const jobPay = [
    job(1, 1, 52000),
    { ...job(2, 1, 4000), ended },
    { ...job(3, 1, 2000.5), ended },
    { ...job(4, 1, 900), ended },
    { ...job(5, 2, 7000), ended },
  ];
  const pay = endedPayByCard(jobPay, {
    person: new Set([1, 2, 3, null]),
    joint: new Set([3, 5]),
  });

  it("is the person's when a card of theirs holds some of the job's money", () => {
    expect(pay.ofPerson(1)).toBe(6000.5);
    expect(pay.ofPerson(2)).toBe(0);
  });

  it("is the joint cards' when only they hold it, and nobody's on no card", () => {
    expect(pay.ofJointCards).toBe(7000);
  });
});
