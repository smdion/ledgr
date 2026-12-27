/**
 * Answer key: a year's return by date, and when the page says so
 * (docs/CALCULATIONS.md HH-79).
 *
 * Every figure is worked by hand, never read from `src/`:
 * - By date is Modified Dietz: gain ÷ (start + each flow × the share of the
 *   period left after its day). A flow on the last day counts for nothing, one
 *   on January 1 of a 365-day year for 364/365 (Wikipedia, "Modified Dietz
 *   method").
 * - Today's return is the same with every flow at a half (HH-07).
 *
 * Inputs are invented.
 */
import { describe, expect, it } from "vitest";
import { categoryShift, datedShift } from "@/lib/pure/investments/dated-flows";
import {
  addShifts,
  returnPeriod,
  returnTiming,
  yearInProgress,
} from "@/lib/pure/investments/return-timing";
import type { FillRow } from "@/lib/pure/investments/fill-suggestions";

let nextId = 1;
const tx = (
  posted: string,
  amount: number,
  over: Partial<FillRow> = {},
): FillRow => ({
  id: nextId++,
  simplefinAccountId: 1,
  posted,
  amount,
  kind: amount < 0 ? "withdrawal" : "contribution",
  transfer: null,
  pending: false,
  voided: false,
  uncertain: false,
  recordedMoveFrom: null,
  ...over,
});

const row = (
  beginningBalance: number,
  totalContributions: number,
  yearlyGainLoss: number,
  over: Partial<Record<"distributions" | "fees" | "rollovers", number>> = {},
) => {
  const flows = { distributions: 0, fees: 0, rollovers: 0, ...over };
  const capital =
    beginningBalance +
    (totalContributions + flows.rollovers - flows.distributions - flows.fees) /
      2;
  return {
    beginningBalance,
    totalContributions,
    yearlyGainLoss,
    ...flows,
    annualReturnPct: capital === 0 ? null : yearlyGainLoss / capital,
  };
};

/** The period on July 15, 2026, with this year's row and last update. */
const periodOf = (
  year: number,
  currentYear: number | null,
  updatedOn: string | null,
  today = "2026-07-15",
  closed: ReadonlySet<number> = new Set(),
) =>
  returnPeriod(
    year,
    yearInProgress(year, { closed, currentYear, today }),
    updatedOn,
  );
const closed = (year = 2025) => periodOf(year, null, null)!;
const soFar = periodOf(2026, 2026, "2026-06-30")!;

const timing = (
  r: ReturnType<typeof row>,
  feed: FillRow[],
  period = closed(),
) => returnTiming(r, datedShift(r, feed, period), period);

const byDateOf = (t: ReturnType<typeof returnTiming>) =>
  t?.kind === "matters" ? t.byDate : null;

describe("the return by date", () => {
  it("household/RT1 [HH-79] late money: $100,000 start, $100,000 on Oct 1, $10,000 gain: 6.7% is 8.0%", () => {
    // 91 days of 365 are left after Oct 1 (30 + 30 + 31).
    // 10,000 / (100,000 + 100,000 × 91/365) = 10,000 / 124,931.51 = 8.004%.
    const r = row(100_000, 100_000, 10_000);
    expect(r.annualReturnPct).toBeCloseTo(0.0667, 4);
    const t = timing(r, [tx("2025-10-01", 100_000)]);
    expect(t).toMatchObject({ kind: "matters", through: null });
    expect(byDateOf(t)).toBeCloseTo(0.080044, 6);
  });

  it("household/RT2 [HH-79] early money on the first day: $10,000 start, $10,000 on Jan 1, $2,000 gain: 13.3% is 10.0%", () => {
    // 2,000 / (10,000 + 10,000 × 364/365) = 2,000 / 19,972.60 = 10.014%.
    const t = timing(row(10_000, 10_000, 2_000), [tx("2025-01-01", 10_000)]);
    expect(byDateOf(t)).toBeCloseTo(0.100137, 6);
  });

  it("household/RT3 [HH-79] the year in progress runs to the last update, never a whole year: 6.0% is 7.8%", () => {
    // June 1 has 29 of the 181 days to June 30 left after it.
    // 9,000 / (100,000 + 100,000 × 29/181) = 9,000 / 116,022.10 = 7.757%.
    const t = timing(
      row(100_000, 100_000, 9_000),
      [tx("2026-06-01", 100_000), tx("2026-07-05", 4_000)],
      soFar,
    );
    expect(t).toMatchObject({ kind: "matters", through: "2026-06-30" });
    expect(byDateOf(t)).toBeCloseTo(0.077571, 6);
  });

  it("household/RT4 [HH-79] a flow on the last day counts for nothing: $40,000 start, $40,000 on Dec 31, $6,000: 15.0%", () => {
    const t = timing(row(40_000, 40_000, 6_000), [tx("2025-12-31", 40_000)]);
    expect(byDateOf(t)).toBeCloseTo(0.15, 10);
  });

  it("household/RT5 [HH-79] a start of $0 with the money in on Jan 10: 20.0% is 10.3%", () => {
    // 355 days left: 1,000 / (10,000 × 355/365) = 1,000 / 9,726.03 = 10.282%.
    const t = timing(row(0, 10_000, 1_000), [tx("2025-01-10", 10_000)]);
    expect(byDateOf(t)).toBeCloseTo(0.102817, 6);
  });

  it("household/RT6 [HH-79] a leap year has 366 days: $10,000 on Feb 29, 2024", () => {
    // Feb 29 is day 60, so 306 of 366 are left.
    // 3,000 / (10,000 + 10,000 × 306/366) = 3,000 / 18,360.66 = 16.339%.
    const t = timing(
      row(10_000, 10_000, 3_000),
      [tx("2024-02-29", 10_000)],
      closed(2024),
    );
    expect(byDateOf(t)).toBeCloseTo(0.163393, 6);
  });

  it("household/RT7 [HH-79] money taken out counts as a negative flow from its day", () => {
    // $50,000 out on Mar 1 (day 60; 305 left), $5,000 gain on $100,000.
    // Today: 5,000 / 75,000 = 6.667%. By date: 5,000 / (100,000 − 50,000 ×
    // 305/365) = 5,000 / 58,219.18 = 8.588%.
    const t = timing(row(100_000, 0, 5_000, { distributions: 50_000 }), [
      tx("2025-03-01", -50_000),
    ]);
    expect(byDateOf(t)).toBeCloseTo(0.085882, 6);
  });
});

describe("rule 1: the dated amounts match the recorded ones", () => {
  const r = row(100_000, 100_000, 10_000);

  it("a remainder within 1% counts at mid-period", () => {
    // 99,000 dated on Oct 1 and 1,000 undated: 100,000 + 99,000 × 91/365 +
    // 500 = 125,182.19; 10,000 over it is 7.988%.
    const t = timing(r, [tx("2025-10-01", 99_000)]);
    expect(byDateOf(t)).toBeCloseTo(0.079884, 6);
  });

  it("a remainder over 1% and $1 leaves the row with no dates", () => {
    expect(datedShift(r, [tx("2025-10-01", 98_999)], closed())).toBeNull();
    // On $50 recorded the $1 floor is the wider one.
    const small = row(1_000, 50, 10);
    expect(datedShift(small, [tx("2025-10-01", 49)], closed())).not.toBeNull();
    expect(datedShift(small, [tx("2025-10-01", 48.9)], closed())).toBeNull();
  });

  it("each of the three figures has to match, not their net", () => {
    // Recorded: 20,000 in and 10,000 out. Dated: 10,000 in, nothing out.
    const both = row(50_000, 20_000, 5_000, { distributions: 10_000 });
    expect(datedShift(both, [tx("2025-05-01", 10_000)], closed())).toBeNull();
  });

  it("pending, voided, other years' and in-account rows date nothing", () => {
    for (const other of [
      tx("2025-10-01", 100_000, { pending: true }),
      tx("2025-10-01", 100_000, { voided: true }),
      tx("2024-12-31", 100_000),
      tx("2026-01-01", 100_000),
      tx("2025-10-01", 100_000, { kind: "dividend" }),
    ])
      expect(datedShift(r, [other], closed())).toBeNull();
  });

  it("fees that match count from their day, undated ones at mid-period", () => {
    // 100,000 on Oct 1 shifts by 100,000 × (91/365 − 1/2) = −25,068.49.
    // A $400 fee on Dec 31 shifts by −400 × (0 − 1/2) = +200.
    const withFee = row(100_000, 100_000, 10_000, { fees: 400 });
    const money = tx("2025-10-01", 100_000);
    const fee = tx("2025-12-31", -400, { kind: "fee" });
    expect(datedShift(withFee, [money], closed())).toBeCloseTo(-25_068.49, 2);
    expect(datedShift(withFee, [money, fee], closed())).toBeCloseTo(
      -24_868.49,
      2,
    );
  });

  it("a deposit that can be a recorded move fills contributions, then rollovers", () => {
    // Recorded: 6,000 put in and 30,000 rolled in. Every deposit is marked as
    // a possible move, so the feed alone can't say which is which.
    const mixed = row(10_000, 6_000, 2_000, { rollovers: 30_000 });
    const move = { recordedMoveFrom: "Old plan" };
    const feed = [
      tx("2025-02-01", 6_000, move),
      tx("2025-11-01", 30_000, move),
    ];
    // 6,000 × (333/365 − 1/2) + 30,000 × (60/365 − 1/2) = 2,473.97 −
    // 10,068.49.
    expect(datedShift(mixed, feed, closed())).toBeCloseTo(-7_594.52, 2);
    expect(datedShift(mixed, feed.slice(1), closed())).toBeNull();
  });
});

describe("no dates: the two ends", () => {
  const ends = (
    r: ReturnType<typeof row>,
    period: ReturnType<typeof closed> = closed(),
  ) => returnTiming(r, null, period);

  it("household/RT8 [HH-79] $40,000 start, $40,000 in, $6,000: 10.0%, or 7.5% on Jan 1 and 15.0% on Dec 31", () => {
    // 6,000 / (40,000 + 40,000 × 364/365) = 7.510%; 6,000 / 40,000 = 15%.
    const t = ends(row(40_000, 40_000, 6_000));
    if (t?.kind !== "unknown") throw new Error("expected no dates");
    expect(t.firstDay).toBeCloseTo(0.075103, 6);
    expect(t.lastDay).toBeCloseTo(0.15, 10);
  });

  it("one end 1 point away is enough", () => {
    // 140,000 + 40,000, 16,000: 10.0%. Jan 1: 16,000 / 179,890.41 = 8.894%;
    // Dec 31: 16,000 / 140,000 = 11.429%.
    expect(ends(row(140_000, 40_000, 16_000))).not.toBeNull();
    // 1,000,000 + 100,000, 105,000: 10.0%; 9.55% and 10.5% are both nearer.
    expect(ends(row(1_000_000, 100_000, 105_000))).toBeNull();
    // 190,000 + 40,000, 21,000: 10.0%. Jan 1: 21,000 / 229,890.41 = 9.135%
    // (nearer); Dec 31: 21,000 / 190,000 = 11.053%.
    expect(ends(row(190_000, 40_000, 21_000))).not.toBeNull();
  });

  it("an end with no average invested money has no return", () => {
    // Start $0: on Dec 31 nothing was invested.
    const t = ends(row(0, 10_000, 1_000));
    expect(t).toMatchObject({ kind: "unknown", lastDay: null });
    // $10,000 start, $15,000 out: on Jan 1 less than nothing stays.
    expect(
      ends(row(10_000, 0, 5_000, { distributions: 15_000 })),
    ).toMatchObject({ kind: "unknown", firstDay: null, lastDay: 0.5 });
  });

  it("the year in progress ends on the update day", () => {
    expect(ends(row(40_000, 40_000, 6_000), soFar)).toMatchObject({
      kind: "unknown",
      through: "2026-06-30",
    });
  });
});

describe("rules 3 and 4: when no line shows", () => {
  it("shows at a change of 1 point, not under it", () => {
    // Today's return is 10% on a capital of 100,000 (50,000 + half of
    // 100,000). A shift to 10,000 / 0.11 gives 11.0%, to 10,000 / 0.1099
    // gives 10.99%.
    const r = row(50_000, 100_000, 10_000);
    expect(returnTiming(r, 10_000 / 0.11 - 100_000, closed())).toMatchObject({
      kind: "matters",
    });
    expect(returnTiming(r, 10_000 / 0.1099 - 100_000, closed())).toBeNull();
    // Below it too: 9.0%.
    expect(returnTiming(r, 10_000 / 0.09 - 100_000, closed())).not.toBeNull();
  });

  it("even paycheck money shows none", () => {
    const monthly = Array.from({ length: 12 }, (_, i) =>
      tx(`2025-${String(i + 1).padStart(2, "0")}-15`, 2_000),
    );
    expect(timing(row(50_000, 24_000, 6_200), monthly)).toBeNull();
  });

  it("no money moved: none, even with a fee", () => {
    const r = row(10_000, 0, 1_000, { fees: 5_000 });
    expect(datedShift(r, [], closed())).toBe(0);
    expect(timing(r, [])).toBeNull();
    expect(returnTiming(r, null, closed())).toBeNull();
  });

  it("average invested money at or below zero: today's note stays alone", () => {
    expect(
      returnTiming(
        row(1_000, 0, 4_000, { distributions: 5_000 }),
        null,
        closed(),
      ),
    ).toBeNull();
    expect(
      returnTiming(
        row(1_000, 0, 1_000, { distributions: 2_000 }),
        null,
        closed(),
      ),
    ).toBeNull();
  });

  it("no line when the dates leave no average invested money", () => {
    // $10,000 start, $15,000 out on Jan 1: 10,000 − 15,000 × 364/365 < 0.
    expect(
      timing(row(10_000, 0, 5_000, { distributions: 15_000 }), [
        tx("2025-01-01", -15_000),
      ]),
    ).toBeNull();
  });

  it("a stored return that isn't the formula's: none", () => {
    const r = row(40_000, 40_000, 6_000);
    expect(
      returnTiming({ ...r, annualReturnPct: 0.12 }, null, closed()),
    ).toBeNull();
    // The stored column keeps six places, which is the same figure.
    const third = row(100_000, 100_000, 10_000);
    expect(
      returnTiming({ ...third, annualReturnPct: 0.066667 }, null, closed()),
    ).not.toBeNull();
  });
});

describe("rule 5: the period", () => {
  it("is the calendar year, or through the last update in the current one", () => {
    expect(periodOf(2025, 2026, "2026-06-30")).toEqual({
      year: 2025,
      end: "2025-12-31",
      soFar: false,
    });
    expect(soFar).toEqual({ year: 2026, end: "2026-06-30", soFar: true });
    // Still open after its last day: the period stops there.
    expect(periodOf(2025, 2025, "2026-01-09")?.end).toBe("2025-12-31");
  });

  it("a year not over yet is in progress before any year was ever closed", () => {
    expect(periodOf(2026, null, "2026-06-30")).toEqual(soFar);
    expect(periodOf(2026, null, null)).toBeNull();
    // Its last day still counts as in progress; the day after doesn't.
    const on = (today: string) => periodOf(2025, null, "2025-12-01", today);
    expect(on("2025-12-31")?.end).toBe("2025-12-01");
    expect(on("2026-01-01")?.end).toBe("2025-12-31");
  });

  it("a year closed before it is over covers the whole year", () => {
    expect(
      periodOf(2025, null, "2025-12-28", "2025-12-28", new Set([2025])),
    ).toEqual({ year: 2025, end: "2025-12-31", soFar: false });
  });

  it("is not known before the year's first update", () => {
    expect(periodOf(2026, 2026, null)).toBeNull();
    expect(periodOf(2026, 2026, "2025-12-31")).toBeNull();
    expect(returnTiming(row(0, 10_000, 1_000), null, null)).toBeNull();
  });
});

describe("rule 2: a category or a filtered row", () => {
  const alice = {
    ...row(100_000, 100_000, 10_000),
    dated: { shift: 100_000 * (91 / 365 - 0.5) },
  };
  const bob = { ...row(20_000, 0, 2_000), dated: { shift: 0 } };

  it("household/RT9 [HH-79] adds its accounts' dated money: 7.1% is 8.3%", () => {
    // 12,000 / 170,000 = 7.059%; 12,000 / (120,000 + 24,931.51) = 8.280%.
    const total = row(120_000, 100_000, 12_000);
    const t = returnTiming(total, categoryShift(total, [alice, bob]), closed());
    expect(byDateOf(t)).toBeCloseTo(0.082798, 6);
  });

  it("one undated account with money moving makes it not known", () => {
    const undated = { ...row(20_000, 5_000, 2_000), dated: { shift: null } };
    const total = row(120_000, 105_000, 12_000);
    expect(categoryShift(total, [alice, undated])).toBeNull();
    const { shift } = alice.dated;
    expect(addShifts([shift, null])).toBeNull();
    expect(addShifts([shift, 0])).toBe(shift);
  });

  it("an account whose feed shows deposits its row doesn't record isn't known", () => {
    // The row alone shows no line; its category can't be dated either.
    const still = row(20_000, 0, 2_000);
    const shift = datedShift(still, [tx("2025-10-01", 5_000)], closed());
    expect(shift).toBeNull();
    expect(returnTiming(still, shift, closed())).toBeNull();
    const total = row(120_000, 100_000, 12_000);
    const accounts = [alice, { ...still, dated: { shift } }];
    expect(categoryShift(total, accounts)).toBeNull();
    expect(
      returnTiming(total, categoryShift(total, accounts), closed())?.kind,
    ).toBe("unknown");
  });

  it("a row holding money its accounts don't has no dates for it", () => {
    expect(
      categoryShift(row(120_000, 130_000, 12_000), [alice, bob]),
    ).toBeNull();
    expect(categoryShift(row(5_000, 1_000, 100), [])).toBeNull();
  });
});
