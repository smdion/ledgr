/** Which accounts hold SimpleFIN's window back, and the warning for days it can't send. */
import { describe, it, expect } from "vitest";
import {
  feedCoverageStart,
  outFeeds,
  transactionWindowStart,
} from "@/lib/pure/sync/simplefin-window";
import { windowGapWarnings } from "@/lib/pure/sync/simplefin-window-warnings";

const LAST = new Date("2026-01-10T12:00:00Z");
const NOW = new Date("2026-04-21T12:00:00Z");

const account = (id: number, accountName: string, linked: number | null) => ({
  id,
  externalAccountId: `ext-${id}`,
  orgName: "Example Bank",
  accountName,
  linkedPerformanceAccountId: linked,
});
const brokerage = account(1, "Brokerage", 11);
const ira = account(2, "IRA", 12);
const checking = account(3, "Checking", null);

describe("feedCoverageStart", () => {
  const start = (connectedLater: string | null, firstSent: string | null) =>
    feedCoverageStart({
      householdStart: "2025-12-02",
      connectedLater,
      firstSent,
    });

  it("is the household's for a feed in its first sync", () => {
    expect(start(null, "2026-01-09")).toBe("2025-12-02");
  });

  it("is five days before the sync that first stored a feed connected later", () => {
    expect(start("2026-09-01", null)).toBe("2026-08-27");
    expect(start("2026-09-01", "2026-09-04")).toBe("2026-08-27");
  });

  it("is its first transaction when that is earlier", () => {
    expect(start("2026-09-01", "2026-07-24")).toBe("2026-07-24");
    expect(start(null, "2025-11-28")).toBe("2025-11-28");
  });
});

describe("outFeeds", () => {
  it("is the linked accounts in the error list or missing, never an unlinked one", () => {
    const included = [brokerage, ira, checking];
    expect(
      outFeeds(included, { accountIdsWithErrors: ["ext-2", "ext-3"] }, []),
    ).toEqual([ira]);
    expect(
      outFeeds(included, { accountIdsWithErrors: [] }, [{ id: 1 }, { id: 3 }]),
    ).toEqual([brokerage]);
    expect(outFeeds(included, { accountIdsWithErrors: [] }, [])).toEqual([]);
  });
});

describe("windowGapWarnings", () => {
  it("names each feed out this sync and the days before the window", () => {
    const start = transactionWindowStart(LAST, NOW, 89);
    expect(windowGapWarnings(LAST, start, [ira])).toEqual([
      "Example Bank IRA: SimpleFIN can't send its transactions from Jan 5, 2026 through Jan 22, 2026. Check this account's next Performance and Roth basis fills: their suggestions leave out those days' money.",
    ]);
  });

  it("with no feed out, names the days alone (the app didn't sync, or ingest kept failing)", () => {
    const start = transactionWindowStart(LAST, NOW, 89);
    expect(windowGapWarnings(LAST, start, [])).toEqual([
      "SimpleFIN can't send transactions from Jan 5, 2026 through Jan 22, 2026: no sync stored them before they left its window. Check the next Performance and Roth basis fills: their suggestions leave out those days' money.",
    ]);
  });

  it("counts a first day fetched from midnight as sent", () => {
    const start = new Date("2026-01-22T00:00:00Z");
    expect(windowGapWarnings(LAST, start, [ira])[0]).toContain(
      "from Jan 5, 2026 through Jan 21, 2026.",
    );
  });

  it("says nothing when the window reaches the last complete sync, or there was none", () => {
    const recent = new Date("2026-04-01T12:00:00Z");
    const start = transactionWindowStart(recent, NOW, 89);
    expect(windowGapWarnings(recent, start, [ira])).toEqual([]);
    expect(
      windowGapWarnings(null, transactionWindowStart(null, NOW), [ira]),
    ).toEqual([]);
  });
});
