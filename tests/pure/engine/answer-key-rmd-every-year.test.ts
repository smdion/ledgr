/**
 * Answer key, an RMD every year from each owner's RMD age, before
 * withdrawals start (RET-03, RET-05; decision D5). Worked by hand from
 * the regulations first, never read from `src/`. Invented households only.
 *
 * Citations: IRC 401(a)(9)(C)(v) as amended by SECURE 2.0 § 107 (the
 * required beginning age is 73 for anyone born 1951-1959); IRC 408(a)(6)
 * (IRAs follow 401(a)(9)); Treas. Reg. § 1.401(a)(9)-2(b) (the
 * still-working exception is the employer's own plan, never an IRA);
 * Treas. Reg. § 1.401(a)(9)-5(b), (c) (each year's RMD is the prior
 * Dec 31 balance over the divisor for the owner's age that year);
 * Treas. Reg. § 1.401(a)(9)-9(c), Pub 590-B (2025) Table III (Uniform
 * Lifetime: 73 → 26.5, 74 → 25.5, 75 → 24.6). Every household here is
 * 0% return, plan start 2026-01-01, so the opening balance is the
 * Dec 31, 2025 balance.
 */
import { describe, it } from "vitest";
import { cents, runOneYear } from "../../fixtures/answer-key";
import {
  engineHousehold,
  type KeyHousehold,
} from "../../fixtures/answer-key-household";

function iraEnd(h: KeyHousehold, year: number, name: string): number {
  const r = runOneYear(engineHousehold(h), year);
  const ira = r.individualAccountBalances.find((a) => a.name === name);
  if (!ira) throw new Error(`no ${name} in ${year}`);
  return ira.balance;
}

// Single, born 1953, works on at $100,000 to 2030 (a working year, no
// draw: spending $30,000 is well inside pay). A $265,000 Traditional IRA.
// The RMD age for 1953 is 73, reached in 2026; an IRA has no
// still-working exception.
// 2026: 265,000 / 26.5 = 10,000.00 → the IRA ends 255,000.00.
// 2027: 255,000 / 25.5 = 10,000.00 → 245,000.00.
const working: KeyHousehold = {
  status: "Single",
  people: [{ birthYear: 1953, job: { salary: 100_000, lastYear: 2030 } }],
  traditionalIra: 265_000,
  spending: 30_000,
  endYear: 2032,
};

// The same worker also holds a $255,000 Traditional 401(k) at the job
// they still work (its linked job active, 0% contributions). The 401(k)
// waits under the still-working exception; the IRA doesn't, and its RMD
// is on its own balance: an IRA's RMD can't be met from a 401(k), and an
// employer plan's RMD is figured plan by plan (Treas. Reg. § 1.408-8,
// Q&A-9 aggregates IRAs only).
// 2026: IRA 265,000 / 26.5 = 10,000.00 → 255,000.00; 401(k) 255,000.00.
// 2027: IRA 255,000 / 25.5 = 10,000.00 → 245,000.00; 401(k) 255,000.00.
const stillWorking: KeyHousehold = {
  ...working,
  employer401k: 255_000,
};

// MFJ. Person 1, born 1951, retired (a $0 job that ended in 2020), owns
// a $246,000 Traditional IRA; person 2, born 1960, works on at $100,000
// to 2030 and owns a $100,000 Traditional IRA. Spending $30,000, inside
// pay: a gap year with no draw. Each owner's RMD is their own: person 1
// is 75 (246,000 / 24.6 = 10,000.00 → 236,000.00); person 2 is 66, short
// of 73, so owes none (100,000.00 stays).
const gap: KeyHousehold = {
  status: "MFJ",
  people: [
    { birthYear: 1951, job: { salary: 0, lastYear: 2020 } },
    { birthYear: 1960, job: { salary: 100_000, lastYear: 2030 } },
  ],
  traditionalIra: 246_000,
  spouseTraditionalIra: 100_000,
  spending: 30_000,
  endYear: 2032,
};

// Single, born 1951 (75 in 2026), retired, a $369,000 Traditional IRA. A
// one-person household's RMD is its owner's own, as a two-person
// household's is (IRC 401(a)(9) applies per employee and IRA owner):
// 369,000 / 24.6 = 15,000.00 on a divisor of 24.6.
const retiree: KeyHousehold = {
  status: "Single",
  people: [{ birthYear: 1951 }],
  traditionalIra: 369_000,
  spending: 10_000,
  endYear: 2032,
};

describe("answer key: one owner's RMD in retirement", () => {
  it("ret/RR10-S1 [RET-03] a one-person household's RMD is its owner's own", () => {
    const r = runOneYear(engineHousehold(retiree), 2026);
    const owner = "rmdByPerson" in r ? r.rmdByPerson?.[0] : undefined;
    cents(
      { amount: owner?.amount ?? 0, divisor: owner?.divisor ?? 0 },
      { amount: 15_000, divisor: 24.6 },
    );
  });
});

describe("answer key: RMDs before withdrawals start", () => {
  it("ret/RR10-W1 [RET-03] a working year takes the IRA's RMD every year", () => {
    cents(
      {
        y2026: iraEnd(working, 2026, "A IRA"),
        y2027: iraEnd(working, 2027, "A IRA"),
      },
      { y2026: 255_000, y2027: 245_000 },
      1,
    );
  });
  it("ret/RR10-W2 [RET-05] the employer plan of the job still worked waits; the IRA doesn't", () => {
    cents(
      {
        ira2026: iraEnd(stillWorking, 2026, "A IRA"),
        plan2026: iraEnd(stillWorking, 2026, "A 401(k)"),
        ira2027: iraEnd(stillWorking, 2027, "A IRA"),
        plan2027: iraEnd(stillWorking, 2027, "A 401(k)"),
      },
      {
        ira2026: 255_000,
        plan2026: 255_000,
        ira2027: 245_000,
        plan2027: 255_000,
      },
      1,
    );
  });
  it("ret/RR10-G1 [RET-05] a gap year takes each owner's own RMD", () => {
    cents(
      {
        owner1: iraEnd(gap, 2026, "A IRA"),
        owner2: iraEnd(gap, 2026, "B IRA"),
      },
      { owner1: 236_000, owner2: 100_000 },
      1,
    );
  });
});
