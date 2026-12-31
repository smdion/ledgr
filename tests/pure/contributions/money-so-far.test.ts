/** What Ledgr knows of a contribution's money so far, and whose record counts which part of the
 *  plan. Invented figures only. */
import { describe, expect, it } from "vitest";
import { NOTHING } from "@/lib/pure/contributions/account-money-shares";
import {
  markedSoFar,
  marksOfTotal,
  NOT_RECORDED,
  partsOfRow,
  soFarMarks,
  unlinkedSoFar,
} from "@/lib/pure/contributions/money-so-far";
import type { YearPart } from "@/lib/pure/investments/planned-since";

const money = (contributions: number, employerMatch = 0) => ({
  contributions,
  employerMatch,
});

describe("markedSoFar", () => {
  it("is estimated once a cent of it is the plan's", () => {
    expect(markedSoFar(money(500), NOTHING).known).toBe("recorded");
    expect(markedSoFar(money(500), money(0, 20)).known).toBe("estimated");
  });
});

describe("marksOfTotal", () => {
  const cards = (...marks: ("none" | "part" | "all")[]) =>
    marks.map((notRecorded) => ({
      soFar: { isEstimated: false, notRecorded },
    }));

  it("leaves a part out when any card does, and is not recorded only when all are", () => {
    expect(marksOfTotal(cards("none", "all")).notRecorded).toBe("part");
    expect(marksOfTotal(cards("none", "part")).notRecorded).toBe("part");
    expect(marksOfTotal(cards("part", "all")).notRecorded).toBe("part");
    expect(marksOfTotal(cards("all", "all")).notRecorded).toBe("all");
    expect(marksOfTotal(cards("none", "none")).notRecorded).toBe("none");
  });

  it("over no cards is a true $0", () => {
    expect(marksOfTotal([])).toEqual({
      isEstimated: false,
      notRecorded: "none",
    });
  });

  it("is estimated when any card is", () => {
    const estimated = {
      soFar: { isEstimated: true, notRecorded: "none" as const },
    };
    expect(marksOfTotal([...cards("none"), estimated]).isEstimated).toBe(true);
    expect(marksOfTotal(cards("none")).isEstimated).toBe(false);
  });
});

describe("soFarMarks", () => {
  it("tells a card with no figure from one with a part missing", () => {
    const missing = (...known: Parameters<typeof soFarMarks>[0]) =>
      soFarMarks(known).notRecorded;
    expect(missing("notRecorded", "notRecorded")).toBe("all");
    expect(missing("notRecorded", "recorded")).toBe("part");
    expect(missing("recorded")).toBe("none");
    expect(missing()).toBe("none");
  });

  it("is estimated when any of the card is", () => {
    expect(soFarMarks(["recorded", "estimated"]).isEstimated).toBe(true);
    expect(soFarMarks(["recorded", "notRecorded"]).isEstimated).toBe(false);
  });
});

const part = (contribId: number, personId: number | null): YearPart => ({
  contribId,
  performanceAccountId: 7,
  accountType: "ira",
  personId,
  onceAYear: false,
  hasMatch: false,
  startsOn: null,
  yearly: money(3600),
  remaining: money(0.5),
  planned: money(1),
});

describe("partsOfRow", () => {
  const alex = { id: 1, ownerPersonId: 1 };
  const sam = { id: 2, ownerPersonId: 2 };
  const parts = [part(11, 1), part(12, 2), part(13, 3), part(14, null)];
  const idsOf = (row: typeof alex, rows: (typeof alex)[]) =>
    partsOfRow(row, rows, parts).map((p) => p.contribId);

  it("is every part for an account's only row", () => {
    expect(idsOf(sam, [sam])).toEqual([11, 12, 13, 14]);
  });

  it("is each owner's own, and the first row's for anyone with no row", () => {
    expect(idsOf(alex, [sam, alex])).toEqual([11, 13, 14]);
    expect(idsOf(sam, [sam, alex])).toEqual([12]);
  });
});

describe("unlinkedSoFar", () => {
  // Alex's $300 a month into a Roth IRA with no tracked account: $1,800 by June 30.
  const alexIra = part(11, 1);
  const known = (
    tracked: Parameters<typeof unlinkedSoFar>[2],
    over: Partial<YearPart> = {},
  ) => unlinkedSoFar({ ...alexIra, ...over }, money(1800), tracked).known;
  const account = (accountType: string, ownerPersonId: number | null) => ({
    accountType,
    ownerPersonId,
  });

  it("is its plan so far, estimated, with no tracked account of its type", () => {
    expect(unlinkedSoFar(alexIra, money(1800), [])).toEqual({
      ...money(1800),
      known: "estimated",
    });
    expect(known([account("401k", 1), account("ira", 2)])).toBe("estimated");
  });

  it("isn't recorded beside an account of its type that may hold it", () => {
    expect(known([account("ira", 1)])).toBe("notRecorded");
    expect(known([account("ira", null)])).toBe("notRecorded");
    expect(known([account("ira", 2)], { personId: null })).toBe("notRecorded");
  });

  it("isn't recorded for a once-a-year amount", () => {
    expect(
      unlinkedSoFar({ ...alexIra, onceAYear: true }, money(1000), []),
    ).toEqual(NOT_RECORDED);
  });
});
