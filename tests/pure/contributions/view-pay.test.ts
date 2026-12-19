/** Invented jobs: one at $52,000 a year with 5 of its 26 checks paid unless a case says so. */
import { describe, expect, it } from "vitest";
import { endedPayByCard, payByView } from "@/lib/pure/contributions/view-pay";

const current = { yearPay: 52000, checksPaid: 5, checks: 26 };

describe("payByView", () => {
  it("adds an ended job's pay to Year to date and Year-end, not to Projected", () => {
    expect(payByView(current, 6000, true)).toEqual({
      projected: 52000,
      blended: 58000,
      ytd: 16000,
    });
  });

  it("with no check paid yet, reads the ended job's pay alone, or with none $0", () => {
    const unpaid = { ...current, checksPaid: 0 };
    expect(payByView(unpaid, 6000, true).ytd).toBe(6000);
    expect(payByView(unpaid, 0, true)).toEqual({
      projected: 52000,
      blended: 52000,
      ytd: 0,
    });
  });

  it("where Year to date shows the planned year, reads the Year-end pay", () => {
    expect(payByView(current, 0, false).ytd).toBe(52000);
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
