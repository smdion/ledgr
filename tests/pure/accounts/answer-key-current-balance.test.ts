/**
 * Answer key, HH-17: an account's current balance and its move into a
 * close. Worked by hand, never read from `src/`. Invented figures only.
 *
 * The rules, and where they come from:
 * - A portfolio snapshot is the most accurate figure: a feed replaces it
 *   only from a strictly later close (DESIGN § SimpleFIN investment data).
 * - The balance then moves to the target close by each fund's
 *   total-return prices: shares × close on the start day × (adjusted
 *   close at the target ÷ adjusted close on the start day − 1). The start
 *   day is the snapshot's, or the feed's report day. Cash never moves
 *   (CALCULATIONS HH-17).
 * - The move into a close starts from the prior trading day; a fund with
 *   no price for either day leaves it unknown (CALCULATIONS HH-17).
 *
 * Days: Monday 2026-03-02 and Tuesday 2026-03-03, two trading days in a
 * row (NYSE holidays 2026: none in March).
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  currentBalance,
  moveIntoClose,
  type BalancePosition,
  type CurrentBalanceInput,
  type DailyClose,
} from "@/lib/pure/accounts/current-balances";

const MON = "2026-03-02";
const TUE = "2026-03-03";

// One fund: 100 shares, close 50 on Monday. Its adjusted close is 50 on
// Monday and 55 on Tuesday: a 10% total return. Plus 1,000 in cash.
const prices = (tuesday: DailyClose | null) =>
  new Map<string, DailyClose>([
    [MON, { close: 50, adjClose: 50 }],
    ...(tuesday ? [[TUE, tuesday] as const] : []),
  ]);
const fund = (feedDay: string | null, tuesday: DailyClose | null) =>
  ({
    shares: 100,
    closes: prices(tuesday),
    feedDay,
  }) satisfies BalancePosition;
const cash = {
  shares: 1_000,
  closes: null,
  cash: true,
  feedDay: MON,
} satisfies BalancePosition;

function entry(o: Partial<CurrentBalanceInput>): CurrentBalanceInput {
  return {
    key: "account:1",
    performanceAccountId: 1,
    label: "A brokerage",
    account: "A brokerage",
    reported: null,
    reportedDay: null,
    snapshot: 6_000,
    positions: [],
    ...o,
  };
}

const figures = (b: ReturnType<typeof currentBalance>) => ({
  base: b.base,
  rolled: b.rolledForward,
  current: b.current,
  reported: b.source === "reported" ? 1 : 0,
});

describe("answer key: current balance (HH-17)", () => {
  // Snapshot 6,000 on Monday; the feed says 6,100, also as of Monday. The
  // same close: the snapshot stays. Brought to Monday, nothing moves.
  it("networth/HH17-same-close [HH-17] a feed from the snapshot's own close never replaces it: 6,000", () => {
    const b = currentBalance(
      entry({ reported: 6_100, reportedDay: MON }),
      MON,
      MON,
    );
    cents(figures(b), { base: 6_000, rolled: 0, current: 6_000, reported: 0 });
  });

  // The feed says 6,550 as of Tuesday, a later close: it replaces the
  // snapshot. Brought to Tuesday, it already holds Tuesday: no move.
  it("networth/HH17-later-close [HH-17] a feed from a later close replaces the snapshot: 6,550", () => {
    const b = currentBalance(
      entry({
        reported: 6_550,
        reportedDay: TUE,
        positions: [fund(TUE, { close: 55, adjClose: 55 }), cash],
      }),
      MON,
      TUE,
    );
    cents(figures(b), { base: 6_550, rolled: 0, current: 6_550, reported: 1 });
  });

  // No feed. The snapshot of Monday, 6,000, brought to Tuesday's close:
  // the fund moves 100 × 50 × (55 ÷ 50 − 1) = 500, the cash 0. 6,500.
  it("networth/HH17-roll [HH-17] the snapshot moved to the target close by total-return prices: 6,500", () => {
    const b = currentBalance(
      entry({ positions: [fund(null, { close: 54, adjClose: 55 }), cash] }),
      MON,
      TUE,
    );
    cents(figures(b), {
      base: 6_000,
      rolled: 500,
      current: 6_500,
      reported: 0,
    });
  });

  // Tuesday's move from Monday: 500, as above, and the cash 0. With no
  // Tuesday price the move can't be told in full: unknown.
  it("networth/HH17-move [HH-17] the move into a close from the prior trading day: 500, else unknown", () => {
    const known = moveIntoClose(
      [fund(TUE, { close: 54, adjClose: 55 }), cash],
      TUE,
    );
    const unknown = moveIntoClose([fund(TUE, null), cash], TUE);
    cents(
      { known: known ?? NaN, unknown: unknown === null ? 1 : 0 },
      { known: 500, unknown: 1 },
    );
  });
});
