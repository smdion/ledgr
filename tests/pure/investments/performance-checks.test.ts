/** Performance reconciliation checks — what fails to fit, per account (part). */
import { describe, it, expect } from "vitest";
import {
  gainsBehind,
  keepsEnteredGain,
  openChecks,
  ownerKey,
  performanceChecks,
  rowDifference,
  withGainsBehind,
  type CheckRow,
  type YearEndSnapshot,
} from "@/lib/pure/investments/performance-checks";

let nextId = 1;
const row = (o: Partial<CheckRow>): CheckRow => ({
  id: nextId++,
  year: 2030,
  performanceAccountId: 1,
  ownerPersonId: null,
  beginningBalance: 0,
  totalContributions: 0,
  yearlyGainLoss: 0,
  endingBalance: 0,
  distributions: 0,
  fees: 0,
  rollovers: 0,
  ...o,
});
const kinds = (m: Map<number, { kind: string }[]>, r: CheckRow) =>
  (m.get(r.id) ?? []).map((c) => c.kind);

describe("openChecks, rowDifference and keepsEnteredGain", () => {
  const difference = {
    kind: "unbalanced",
    amount: 10,
    gain: 40,
    endingOn: null,
    accepted: false,
  } as const;
  const transfers = { kind: "transfers", amount: 5, accepted: false } as const;

  it("a row's own difference is stated, not a check to look at", () => {
    expect(openChecks([difference, transfers])).toEqual([transfers]);
    expect(rowDifference([transfers, difference])).toEqual(difference);
  });

  it("the gain stays as entered while an accepted difference remains, at any size", () => {
    const acceptedChecks = { unbalanced: { amount: 99 } };
    expect(keepsEnteredGain({ checks: [difference] })).toBe(false);
    expect(keepsEnteredGain({ checks: [difference], acceptedChecks })).toBe(
      true,
    );
    expect(keepsEnteredGain({ checks: [transfers], acceptedChecks })).toBe(
      false,
    );
    expect(keepsEnteredGain({})).toBe(false);
  });

  it("accepted, it is neither stated nor to look at", () => {
    const accepted = { ...difference, accepted: true };
    expect(openChecks([accepted, { ...transfers, accepted: true }])).toEqual(
      [],
    );
    expect(rowDifference([accepted])).toBeUndefined();
  });

  it("a snapshot later than the last update explains a difference; nothing else does", () => {
    const updated = "2030-10-24";
    const dated = { ...difference, endingOn: "2030-12-12" };
    expect(gainsBehind([dated], updated)).toEqual({
      gainsOn: "2030-10-24",
      balancesOn: "2030-12-12",
    });
    // Updated on or after the snapshot, never updated, an ending no snapshot gave.
    expect(gainsBehind([dated], "2030-12-12")).toBeNull();
    expect(gainsBehind([dated], "2030-12-13")).toBeNull();
    expect(gainsBehind([dated], null)).toBeNull();
    expect(gainsBehind([difference], updated)).toBeNull();
    // An accepted difference, another check, or none.
    const accepted = { ...dated, accepted: true };
    expect(gainsBehind([accepted, transfers], updated)).toBeNull();
    expect(gainsBehind([], updated)).toBeNull();
  });

  it("only a row of a year in progress says so: not closed, and current or not over", () => {
    const checks = [{ ...difference, endingOn: "2030-12-12" }];
    const behind = (
      currentYear: number | null,
      today: string,
      isFinalized = false,
    ) =>
      withGainsBehind(
        {
          accountRows: [{ year: 2030, checks }],
          annualRows: [{ year: 2030, isFinalized }],
          currentYear,
          performanceLastUpdated: "2030-10-24T18:00:00.000Z",
        },
        today,
      )[0]!.gainsBehind;
    // Before any year was ever closed, its last day included.
    expect(behind(null, "2030-12-31")).not.toBeNull();
    expect(behind(null, "2031-01-01")).toBeNull();
    // Still open after its last day.
    expect(behind(2030, "2031-01-09")).not.toBeNull();
    // Closed before it is over.
    expect(behind(2030, "2030-12-28", true)).toBeNull();
  });

  it("a difference names the snapshot its ending is from, per person where an account has two rows", () => {
    const snap: YearEndSnapshot = {
      year: 2030,
      date: "2030-12-12",
      byAccount: new Map([
        [1, 300],
        [2, 300],
      ]),
      byAccountOwner: new Map([
        [ownerKey(2, 7), 100],
        [ownerKey(2, 8), 200],
      ]),
    };
    const endingOn = (o: Partial<CheckRow>, ...others: CheckRow[]) => {
      const r = row({ yearlyGainLoss: 1, ...o });
      const found = performanceChecks([r, ...others], [snap]).get(r.id);
      return rowDifference(found)?.endingOn;
    };
    expect(endingOn({ endingBalance: 300 })).toBe("2030-12-12");
    // Edited since, not in the snapshot, another year.
    expect(endingOn({ endingBalance: 310 })).toBeNull();
    expect(
      endingOn({ endingBalance: 300, performanceAccountId: 3 }),
    ).toBeNull();
    expect(endingOn({ endingBalance: 300, year: 2029 })).toBeNull();
    const hers = { performanceAccountId: 2, ownerPersonId: 7 };
    const his = row({ performanceAccountId: 2, ownerPersonId: 8 });
    expect(endingOn({ ...hers, endingBalance: 100 }, his)).toBe("2030-12-12");
    expect(endingOn({ ...hers, endingBalance: 150 }, his)).toBeNull();
  });

  it("a row with no checks has neither", () => {
    expect(openChecks()).toEqual([]);
    expect(rowDifference()).toBeUndefined();
  });
});

describe("unbalanced", () => {
  it("flags what the row's figures leave unexplained; cents rounding is not a gap", () => {
    const off = row({
      beginningBalance: 100,
      totalContributions: 50,
      endingBalance: 200,
      yearlyGainLoss: 40,
    });
    const fine = row({
      beginningBalance: 100,
      endingBalance: 110.004,
      yearlyGainLoss: 10,
    });
    const m = performanceChecks([off, fine], []);
    expect(m.get(off.id)).toEqual([
      {
        kind: "unbalanced",
        amount: 10,
        gain: 40,
        endingOn: null,
        accepted: false,
      },
    ]);
    expect(m.get(fine.id)).toBeUndefined();
  });

  it("an accepted gap stays quiet only while it's the gap accepted", () => {
    const base = {
      beginningBalance: 100,
      endingBalance: 200,
      yearlyGainLoss: 90,
    };
    const same = row({ ...base, accepted: { unbalanced: 10 } });
    const moved = row({
      ...base,
      yearlyGainLoss: 80,
      accepted: { unbalanced: 10 },
    });
    const m = performanceChecks([same, moved], []);
    expect(m.get(same.id)![0]!.accepted).toBe(true);
    expect(m.get(moved.id)![0]).toMatchObject({ amount: 20, accepted: false });
  });
});

describe("chain", () => {
  it("a year that doesn't start where the last ended", () => {
    const y1 = row({ year: 2029, endingBalance: 500, beginningBalance: 500 });
    const y2 = row({ year: 2030, beginningBalance: 575, endingBalance: 575 });
    expect(performanceChecks([y1, y2], []).get(y2.id)).toEqual([
      {
        kind: "chain",
        amount: 75,
        previousYear: 2029,
        previousEnding: 500,
        accepted: false,
      },
    ]);
  });

  it("held in parts: each person against their own part; a change of shape isn't compared", () => {
    const a1 = row({
      year: 2029,
      ownerPersonId: 1,
      endingBalance: 100,
      beginningBalance: 100,
    });
    const b1 = row({
      year: 2029,
      ownerPersonId: 2,
      endingBalance: 300,
      beginningBalance: 300,
    });
    const a2 = row({
      year: 2030,
      ownerPersonId: 1,
      beginningBalance: 100,
      endingBalance: 100,
    });
    const b2 = row({
      year: 2030,
      ownerPersonId: 2,
      beginningBalance: 250,
      endingBalance: 250,
    });
    const m = performanceChecks([a1, b1, a2, b2], []);
    expect(m.get(a2.id)).toBeUndefined();
    expect(kinds(m, b2)).toEqual(["chain"]);

    const pooled = row({
      year: 2031,
      beginningBalance: 999,
      endingBalance: 999,
    });
    expect(
      performanceChecks([a2, b2, pooled], []).get(pooled.id),
    ).toBeUndefined();
  });
});

describe("transfers", () => {
  it("both sides entered → nothing; one side missing → every open row flags the net", () => {
    const out = row({
      performanceAccountId: 1,
      rollovers: -400,
      endingBalance: 0,
      beginningBalance: 400,
    });
    const into = row({
      performanceAccountId: 2,
      rollovers: 400,
      endingBalance: 400,
    });
    expect(performanceChecks([out, into], []).size).toBe(0);

    const lone = row({
      performanceAccountId: 3,
      rollovers: 250,
      endingBalance: 250,
    });
    const m = performanceChecks([out, into, lone], []);
    for (const r of [out, into, lone])
      expect(m.get(r.id)).toEqual([
        { kind: "transfers", amount: 250, accepted: false },
      ]);
  });

  it("a rollover accepted as one-sided (its own amount) drops out of the net", () => {
    const lone = row({
      performanceAccountId: 3,
      rollovers: 250,
      endingBalance: 250,
      accepted: { transfers: 250 },
    });
    const other = row({
      performanceAccountId: 4,
      rollovers: -100,
      beginningBalance: 100,
    });
    const m = performanceChecks([lone, other], []);
    expect(m.get(lone.id)).toEqual([
      { kind: "transfers", amount: 250, accepted: true },
    ]);
    expect(m.get(other.id)).toEqual([
      { kind: "transfers", amount: -100, accepted: false },
    ]);
  });
});

describe("snapshot", () => {
  const snap = (
    byAccount: [number, number][],
    byOwner: [string, number][] = [],
  ): YearEndSnapshot => ({
    year: 2030,
    date: "2030-12-31",
    byAccount: new Map(byAccount),
    byAccountOwner: new Map(byOwner),
  });

  it("ending vs the year's last snapshot; an account missing from it isn't compared", () => {
    const r = row({
      performanceAccountId: 1,
      beginningBalance: 4400,
      endingBalance: 4400,
    });
    const absent = row({
      performanceAccountId: 9,
      beginningBalance: 10,
      endingBalance: 10,
    });
    const m = performanceChecks([r, absent], [snap([[1, 4325]])]);
    expect(m.get(r.id)).toEqual([
      {
        kind: "snapshot",
        amount: 75,
        snapshotDate: "2030-12-31",
        snapshotBalance: 4325,
        accepted: false,
      },
    ]);
    expect(m.get(absent.id)).toBeUndefined();
  });

  it("held in parts: each part against that person's snapshot balance", () => {
    const a = row({
      ownerPersonId: 1,
      beginningBalance: 100,
      endingBalance: 100,
    });
    const b = row({
      ownerPersonId: 2,
      beginningBalance: 300,
      endingBalance: 300,
    });
    const m = performanceChecks(
      [a, b],
      [
        snap(
          [[1, 400]],
          [
            [ownerKey(1, 1), 100],
            [ownerKey(1, 2), 290],
          ],
        ),
      ],
    );
    expect(m.get(a.id)).toBeUndefined();
    expect(m.get(b.id)![0]).toMatchObject({ kind: "snapshot", amount: 10 });
  });

  it("two rows for the same account and person: nothing to compare", () => {
    const d1 = row({ beginningBalance: 100, endingBalance: 100 });
    const d2 = row({ beginningBalance: 100, endingBalance: 100 });
    expect(performanceChecks([d1, d2], [snap([[1, 999]])]).size).toBe(0);
  });
});

describe("calibration", () => {
  it("a one-cent gap is rounding; two cents is a gap", () => {
    const cent = row({
      beginningBalance: 100,
      endingBalance: 110,
      yearlyGainLoss: 10.01,
    });
    const two = row({
      beginningBalance: 100,
      endingBalance: 110,
      yearlyGainLoss: 10.02,
    });
    const m = performanceChecks([cent, two], []);
    expect(m.get(cent.id)).toBeUndefined();
    expect(m.get(two.id)![0]).toMatchObject({
      kind: "unbalanced",
      amount: -0.02,
    });
  });

  it("a past year's snapshot counts only near Dec 31; the latest year's always does", () => {
    const snap = (
      year: number,
      date: string,
      bal: number,
    ): YearEndSnapshot => ({
      year,
      date,
      byAccount: new Map([[1, bal]]),
      byAccountOwner: new Map(),
    });
    const early = row({
      year: 2028,
      beginningBalance: 500,
      endingBalance: 500,
    });
    const late = row({
      year: 2029,
      performanceAccountId: 2,
      beginningBalance: 500,
      endingBalance: 500,
    });
    const current = row({
      year: 2030,
      performanceAccountId: 3,
      beginningBalance: 500,
      endingBalance: 500,
    });
    const m = performanceChecks(
      [early, late, current],
      [
        snap(2028, "2028-11-18", 400),
        { ...snap(2029, "2029-12-27", 0), byAccount: new Map([[2, 400]]) },
        { ...snap(2030, "2030-06-30", 0), byAccount: new Map([[3, 400]]) },
      ],
    );
    expect(m.get(early.id)).toBeUndefined();
    expect(kinds(m, late)).toEqual(["snapshot"]);
    expect(kinds(m, current)).toEqual(["snapshot"]);
  });
});
