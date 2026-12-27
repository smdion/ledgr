/** What January 1 changes: the IRS limits' rows and lines, and the starting balances. */
import { describe, expect, it } from "vitest";
import { estimatedLimitsSay } from "@/lib/config/display-labels/year-compare-ahead";
import {
  limitRows,
  startingBalances,
} from "@/lib/pure/net-worth/year-compare-ahead";

describe("limitRows", () => {
  it("compares each account limit, a missing one as not recorded", () => {
    const rows = limitRows(
      { ira_limit: 7_000, hsa_catchup_limit: 1_000, ss_wage_base: 170_000 },
      { ira_limit: 7_500, ira_catchup_limit: 1_100, hsa_catchup_limit: 1_000 },
    );
    expect(rows).toMatchObject([
      { name: "ira_limit", earlier: 7_000, later: 7_500, change: 500 },
      { name: "ira_catchup_limit", earlier: null, later: 1_100, change: null },
      { name: "hsa_catchup_limit", earlier: 1_000, later: 1_000, change: 0 },
    ]);
    expect(rows[0]!.label).toBe("IRA: Annual limit");
  });
});

describe("startingBalances", () => {
  const closed = { isFinalized: true, beginningBalance: 100_000 };
  const open = { isFinalized: false, beginningBalance: 130_000 };

  it("compares the two starts once this year is closed", () => {
    const years = [
      { year: 2026, ...closed },
      { year: 2027, ...open },
    ];
    expect(startingBalances(years, 2026)).toMatchObject({
      rows: [{ earlier: 100_000, later: 130_000, change: 30_000 }],
      toClose: null,
    });
  });

  it.each([
    ["last year first, when it is still open", [2025, 2026], 2026, 2025],
    ["this year, when it is open", [2026], 2026, 2026],
    ["none, with no record", [], 2026, null],
  ] as const)("names the year to close: %s", (_, openYears, year, toClose) => {
    const years = openYears.map((y) => ({ year: y, ...open }));
    expect(startingBalances(years, year)).toEqual({ rows: [], toClose });
  });
});

describe("a year's limits", () => {
  const own = {
    year: 2026,
    storedYear: 2026,
    growthRate: 0.025,
    copied: false,
  };

  it("have no line when they are the year's own", () => {
    expect(estimatedLimitsSay(own)).toEqual([]);
  });

  it("are estimated, with the year and rate they grow from", () => {
    expect(estimatedLimitsSay({ ...own, year: 2027 })).toEqual([
      "2027's IRS limits are estimated. Ledgr has none for 2027 yet, so these are 2026's, grown 2.5% a year. An amount fixed by law doesn't grow.",
    ]);
  });

  it("don't grow back to a year before every stored one", () => {
    expect(estimatedLimitsSay({ ...own, year: 2025 })).toEqual([
      "2025's IRS limits are estimated. Ledgr has none for 2025 yet, so these are 2026's.",
    ]);
  });

  it("are estimated when copied from an earlier year", () => {
    expect(estimatedLimitsSay({ ...own, copied: true })).toEqual([
      "Some of 2026's IRS limits are estimated: they were copied from an earlier year. An admin can check them in Settings → Reference Data.",
    ]);
  });
});
