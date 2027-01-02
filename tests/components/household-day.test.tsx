/**
 * The screens' "today" is the household's day, not the browser's: each case opens a screen in a
 * browser whose day differs from the household's, around New Year. Invented figures.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type React from "react";
import { fireEvent, renderHook, screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode: "projected" }),
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

import { NetWorthCompare } from "@/components/net-worth/net-worth-compare";
import { PortfolioChart } from "@/components/portfolio/portfolio-chart";
import { DebtsCard } from "@/components/debts/debts-card";
import { FundOverridesSummary } from "@/components/savings/fund-overrides-summary";
import { useFirstReached } from "@/app/(dashboard)/milestones/use-first-reached";
import { BonusTerms } from "@/components/paycheck/bonus-section";
import { PaystubCheck } from "@/components/paycheck/paystub-check";
import { ProfileBarFigures } from "@/components/profiles/contribution/profile-manager-parts";
import { LumpSumForm } from "@/components/retirement-projection/lump-sum-form";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { PERSON_A_PAYCHECK_INPUT } from "../pure/fixtures";
import { HouseholdZoneProvider } from "@/lib/context/household-day";
import { useToday } from "@/lib/hooks/use-today";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { queryCalls, setQuery } from "./trpc-mock";
import { calendarFrom } from "../helpers/pay-calendar";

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
    return renderWithApp(wrapper({ children: ui }), { role: "admin" });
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
    fireEvent.click(screen.getByRole("radio", { name: "YTD" }));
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

  it("the Bonus panel names the household's year, and dates the bonus in it", () => {
    open(
      <BonusTerms
        terms={{ bonusPercent: 0.1, bonusMultiplier: 1, bonusOverride: null }}
        bonusMonth={3}
        bonusDayOfMonth={15}
        bonusDestination="budget"
        onUpdateJob={() => {}}
        editable
        showAll
      />,
    );
    expect(screen.getByText(`${year} actual`)).toBeTruthy();
    expect(screen.getByDisplayValue(`${year}-03-15`)).toBeTruthy();
  });

  it("a pay stub dated the household's today is this year's", () => {
    open(
      <PaystubCheck
        paycheck={calculatePaycheck(PERSON_A_PAYCHECK_INPUT)}
        rates={{
          socialSecurity: 0.062,
          medicare: 0.0145,
          socialSecurityWageBase: 180_000,
          medicareWithholdingThreshold: 200_000,
          additionalMedicare: 0.009,
        }}
        payPeriod="biweekly"
        payCalendar={calendarFrom(`${year}-01-02`)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /pay stub/i }));
    fireEvent.change(screen.getByLabelText("Stub pay date"), {
      target: { value: today },
    });
    expect(screen.queryByText("Not this year")).toBeNull();
  });

  it("another Contribution Profile's figures are at the household's year", () => {
    type Summary = React.ComponentProps<typeof ProfileBarFigures>["summary"];
    const summary = { annualContributions: 0, annualEmployerMatch: 0 };
    open(<ProfileBarFigures summary={summary as Summary} isViewingNonActive />);
    expect(screen.getByText(`at ${year}'s IRS limits and ages`)).toBeTruthy();
  });

  it("a new lump sum starts in the household's next year", () => {
    open(<LumpSumForm accounts={[]} onAdd={() => {}} />);
    expect(screen.getByDisplayValue(String(year + 1))).toBeTruthy();
  });

  it("a milestone reached on the household's today is new", () => {
    const reached = { efund: today };
    setQuery("milestones.getFirstReached", { since: "2026-01-01", reached });
    at();
    const { result } = renderHook(
      () => useFirstReached([], { isDemoOnly: false }),
      { wrapper },
    );
    expect(result.current("efund")).toEqual({ date: today, isNew: true });
  });
});
