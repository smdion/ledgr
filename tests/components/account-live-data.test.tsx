/** Portfolio account card → Holdings & Deposits. Invented data only. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  holdMutation,
  mutationCalls,
  queryOptions,
  resetTrpcMock,
  setQueryState,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin", permissions: [] as string[] },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

import type { AccountInsight } from "@/components/portfolio/account-live-data";
import type { Holding } from "@/components/investments/fund-holding-row";

const { AccountLiveSection, AccountLiveSummary, SinceSnapshotBanner } =
  await import("@/components/portfolio/account-live-data");

const zero = {
  us_equity: 0,
  intl_equity: 0,
  us_bond: 0,
  intl_bond: 0,
  tips: 0,
  cash: 0,
  other: 0,
};
const insight: AccountInsight = {
  performanceAccountId: 1,
  status: "linked",
  live: { total: 1234.5, asOf: "2026-10-10" },
  feeds: [{ id: 9, name: "Example Bank Plan", part: null }],
  unlinkedParts: ["Alice — Roth"],
  sinceSnapshot: {
    snapshotDate: "2026-10-01",
    change: 150,
    covered: true,
    added: 100,
    moved: 0,
    markets: 50,
    uncertainCount: 0,
  },
  unplaced: [
    { name: "Example Bank Traditional IRA", balance: 0.19, reason: "no_part" },
  ],
  mix: {
    buckets: { ...zero, us_equity: 1000 },
    unknown: 0,
    total: 1000,
    unvalued: 0,
  },
  costBasis: {
    stored: 500,
    suggested: 800,
    unknownValue: 0,
    unvalued: 0,
    complete: true,
    asOf: "2026-10-09",
  },
  cost: { expenseRatio: 0.0005, yearlyCost: 0.5, coveredShare: 1 },
  deposits: {
    verdict: "lower",
    recent: [{ day: "2026-10-01", amount: 100 }],
    paydays: 4,
    typical: 100,
    everyDays: 14,
    observedAnnual: 2607.14,
    expectedAnnual: 5000,
  },
};
const holding: Holding = {
  securityId: 5,
  symbol: "EXMPX",
  symbolConfirmed: true,
  name: "Example Index Fund",
  shares: 10,
  avgCostPerShare: null,
  value: 1000,
  valueBasis: "priced",
  valuedOn: "2026-10-10",
  facts: { composition: null, expenseRatio: null, stale: false },
  factsBasis: "standin",
  factsSeriesName: "Example Registered Fund",
  standInPending: true,
  standInPreview: null,
};

beforeEach(() => {
  user.current = { name: "Alex", role: "admin", permissions: [] };
  resetTrpcMock();
  // The writes don't settle: the test reads what was sent.
  holdMutation("investments.confirmStandIn");
  holdMutation("performance.updateCostBasis");
});

describe("SinceSnapshotBanner", () => {
  it.each([
    [[], false],
    [["portfolio"], true],
  ])(
    "asks for its figures only with Portfolio access (%j)",
    (permissions, asks) => {
      user.current = { name: "Sam", role: "viewer", permissions };
      // A query that is switched off stays "pending": nothing may wait on it.
      if (!asks)
        setQueryState("investments.computeAccountInsights", {
          isPending: true,
        });
      const { container } = render(<SinceSnapshotBanner />);
      const sent = queryOptions("investments.computeAccountInsights").map(
        (o) => (o as { enabled?: boolean }).enabled !== false,
      );
      expect(sent.length).toBeGreaterThan(0);
      expect(sent.every((s) => s === asks)).toBe(true);
      expect(container).toBeEmptyDOMElement();
    },
  );
});

describe("AccountLiveSection", () => {
  it("shows link coverage, the deposit check and the stand-in controls", () => {
    render(<AccountLiveSection insight={insight} holdings={[holding]} />);
    expect(
      screen.getByText(/Not linked yet: Alice — Roth/),
    ).toBeInTheDocument();
    expect(screen.getByText(/your paycheck setup says/)).toBeInTheDocument();
    expect(
      screen.getByText(/you added \$100.*markets \+\$50/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "EXMPX" })).toHaveAttribute(
      "href",
      "https://finance.yahoo.com/quote/EXMPX",
    );
    // Two "Use it" buttons: the stand-in fund (first) and the cost basis.
    const [standIn, cost] = screen.getAllByRole("button", { name: "Use it" });
    fireEvent.click(standIn!);
    expect(mutationCalls("investments.confirmStandIn")).toEqual([
      { securityId: 5 },
    ]);
    fireEvent.click(cost!);
    expect(mutationCalls("performance.updateCostBasis")).toContainEqual({
      performanceAccountId: 1,
      costBasis: "800.00",
    });
  });

  it.each([
    [["portfolio"], false],
    [["portfolio", "performance"], true],
  ])(
    "offers the institution's cost basis only with Performance (%j)",
    (permissions, offered) => {
      user.current = { name: "Sam", role: "viewer", permissions };
      render(<AccountLiveSection insight={insight} holdings={[]} />);
      expect(screen.getByText(/Cost basis recorded/)).toBeInTheDocument();
      const offers = screen.queryAllByRole("button", { name: "Use it" });
      expect(offers.length > 0).toBe(offered);
    },
  );

  it("never says an incomplete cost basis matches; it names what it leaves out", () => {
    render(
      <AccountLiveSection
        insight={{
          ...insight,
          costBasis: {
            ...insight.costBasis!,
            stored: 800,
            suggested: 800,
            unknownValue: 200,
            complete: false,
          },
        }}
        holdings={[holding]}
      />,
    );
    expect(screen.queryByText(/matches the institution/)).toBeNull();
    expect(
      screen.getByText(
        /not counting \$200\.00 of holdings with no reported cost/,
      ),
    ).toBeInTheDocument();
  });

  it("summarises the live balance for the card header", () => {
    render(<AccountLiveSummary insight={insight} />);
    expect(screen.getByText(/Live \$1,234/)).toBeInTheDocument();
    expect(screen.getByText(/partly linked/)).toBeInTheDocument();
  });
});
