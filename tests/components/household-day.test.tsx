/**
 * The screens' "today" is the household's day, not the browser's: each case opens a screen in a
 * browser whose day differs from the household's, around New Year. Invented figures.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type React from "react";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/lib/context/user-context", () => ({
  useUser: () => ({ name: "Alex", role: "admin", permissions: [] }),
  isAdmin: () => true,
  hasPermission: () => true,
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

import { NetWorthCompare } from "@/components/net-worth/net-worth-compare";
import { PortfolioChart } from "@/components/portfolio/portfolio-chart";
import { DebtsCard } from "@/components/debts/debts-card";
import { FundOverridesSummary } from "@/components/savings/fund-overrides-summary";
import { HouseholdZoneProvider } from "@/lib/context/household-day";
import { useToday } from "@/lib/hooks/use-today";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { queryCalls, setQuery } from "./trpc-mock";

const savedTz = process.env.TZ;
afterEach(() => {
  vi.useRealTimers();
  process.env.TZ = savedTz;
});

/** One instant, the browser's zone and the household's, and the household's day. */
const CASES = [
  {
    name: "household UTC+13 already in the new year, browser in Chicago",
    instant: "2026-12-31T11:30:00Z",
    browser: "America/Chicago",
    household: "Pacific/Auckland",
    today: "2027-01-01",
  },
  {
    name: "household UTC-10 still in the old year, browser in UTC",
    instant: "2027-01-01T09:30:00Z",
    browser: "UTC",
    household: "Pacific/Honolulu",
    today: "2026-12-31",
  },
];

it("a zone this browser doesn't know leaves today as the browser's own day", () => {
  process.env.TZ = "America/Chicago";
  const instant = "2026-12-31T11:30:00Z";
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(instant) });
  const { result } = renderHook(() => useToday(), {
    wrapper: ({ children }) => (
      <HouseholdZoneProvider timeZone="Etc/Unknown">
        {children}
      </HouseholdZoneProvider>
    ),
  });
  expect(calendarDateOf(result.current)).toBe("2026-12-31");
});

describe.each(CASES)("$name", ({ instant, browser, household, today }) => {
  const year = Number(today.slice(0, 4));
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <HouseholdZoneProvider timeZone={household}>
      {children}
    </HouseholdZoneProvider>
  );
  const at = () => {
    process.env.TZ = browser;
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(instant) });
  };
  const open = (ui: React.ReactElement) => {
    at();
    return render(ui, { wrapper });
  };

  it("useToday is the household's day, and the same Date while it lasts", () => {
    at();
    const { result, rerender } = renderHook(() => useToday(), { wrapper });
    const first = result.current;
    expect(calendarDateOf(first)).toBe(today);
    rerender();
    expect(result.current).toBe(first);
  });

  it("Net Worth's year-to-date comparison starts on the household's Jan 1", () => {
    open(<NetWorthCompare availableYears={[2024, 2025]} />);
    fireEvent.click(screen.getByText(/Net Worth Comparison/));
    fireEvent.click(screen.getByRole("button", { name: "YTD" }));
    expect(queryCalls("netWorth.computeComparison").at(-1)).toMatchObject({
      dateFrom: `${year}-01-01`,
    });
  });

  it("Portfolio's YTD chart shows the household's year", () => {
    open(
      <PortfolioChart
        snapshots={[
          { date: "2026-06-30", total: 100_000 },
          { date: "2026-12-15", total: 110_000 },
        ]}
      />,
    );
    fireEvent.click(screen.getByText("YTD"));
    const empty = screen.queryByText(/No snapshot data/);
    expect(empty !== null).toBe(year === 2027);
  });

  it("a new debt's balance is dated the household's day", () => {
    setQuery("debts.list", []);
    setQuery("people.list", []);
    open(<DebtsCard />);
    fireEvent.click(screen.getByRole("button", { name: "+ Add debt" }));
    expect(screen.getByDisplayValue(today)).toBeTruthy();
  });

  it("a fund's December month change is past only in the household's January", () => {
    open(
      <FundOverridesSummary
        goalId={1}
        defaultAllocation={100}
        overrides={[{ goalId: 1, monthDate: "2026-12-01", amount: 250 }]}
        onDeleteOverride={() => {}}
        onEditMonth={() => {}}
      />,
    );
    const current = year === 2027 ? 0 : 1;
    expect(screen.getByText(`Month changes (${current})`)).toBeTruthy();
  });
});
