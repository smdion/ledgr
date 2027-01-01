import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { resetTrpcMock, setQuery, type MockOutput } from "./trpc-mock";

// The Benchmarks page's small texts, each of which has to add up with the
// figures beside it.

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

import { ComparisonSection } from "@/components/investments/comparison-section";
import { HoldingsSection } from "@/components/investments/holdings-section";

/** One year where you trail the index by less than a tenth of a percent. */
const comparison = {
  fromYear: 2025,
  defaultFromYear: 2025,
  availableYears: [2025],
  years: [
    {
      year: 2025,
      begin: 1000,
      end: 1100,
      contributions: 0,
      outflows: 0,
      returnPct: 0.0996,
      partial: false,
    },
  ],
  yourWindow: null,
  benchmarks: [
    {
      key: "sp500",
      label: "S&P 500",
      ticker: "VOO",
      description: "",
      available: true,
      window: null,
      years: [{ year: 2025, end: 1100, returnPct: 0.1 }],
    },
  ],
  pricesConnected: true,
  verdictAvailable: false,
};

/** One fund with a mix that explains all but $5 of $1,000, and a 49.5% target. */
const overview = (composition: object | null) => ({
  accounts: [
    {
      simplefinAccountId: 1,
      label: "Alex Brokerage",
      accountType: null,
      total: 1000,
      uninvestedCash: 0,
      holdings: [
        {
          securityId: 1,
          symbol: "ABC",
          name: "A Fund",
          shares: 10,
          value: 1000,
          facts: { composition, expenseRatio: null, stale: false },
        },
      ],
    },
  ],
  allocation: { unknown: 5, rows: [], unmapped: [], categories: [] },
  mix: {
    leads: "glidePath",
    totals: { knownShare: 0.995 },
    lines: [
      {
        kind: "category",
        bucket: "usStock",
        value: 995,
        share: 0.5,
        targetPct: 0.495,
        drift: 0.005,
        outsideBand: false,
        assetClassId: 1,
        targetNote: null,
      },
    ],
  },
  age: 40,
  targetGlidePath: { key: "default" },
  glidePath: [],
  cost: { expenseRatio: null, yearlyCost: 0, coveredShare: 0 },
  accountFees: [],
  unlinkedAccounts: [],
  withoutHoldings: [],
  unvalued: [],
  secConnected: true,
  expectedReturn: null,
});

const overviewIs = (composition: object | null) =>
  setQuery(
    "investments.getHoldingsOverview",
    overview(composition) as MockOutput<"investments.getHoldingsOverview">,
  );

const comparisonIsIn = () =>
  setQuery(
    "investments.computeComparison",
    comparison as MockOutput<"investments.computeComparison">,
  );

beforeEach(() => resetTrpcMock());

describe("Benchmarks texts", () => {
  it("a gap that rounds to nothing reads +0.0%, not a red -0.0%", () => {
    comparisonIsIn();
    renderWithApp(<ComparisonSection />, { role: "viewer" });
    expect(screen.queryByText("-0.0%")).toBeNull();
    expect(screen.getByText("+0.0%").className).not.toContain("red");
  });

  it("sends you to Portfolio for your holding periods", () => {
    comparisonIsIn();
    renderWithApp(<ComparisonSection />, { role: "viewer" });
    expect(screen.queryByText(/holding periods below/)).toBeNull();
    expect(
      screen.getByRole("link", { name: "Holding History" }),
    ).toBeInTheDocument();
  });

  it("shows a target to the tenth, and no missing-mix line when every fund has a mix", () => {
    overviewIs({ buckets: {}, coverage: 0.995 });
    renderWithApp(<HoldingsSection />, { role: "viewer" });
    expect(screen.getByText(/vs 49\.5% target/)).toBeInTheDocument();
    expect(screen.queryByText(/isn't included yet/)).toBeNull();
  });

  it("names a linked account whose funds aren't known, even with nothing else held", () => {
    setQuery("investments.getHoldingsOverview", {
      ...overview(null),
      accounts: [],
      withoutHoldings: [
        { simplefinAccountId: 9, label: "Kai's HSA", total: 30_000 },
      ],
    } as MockOutput<"investments.getHoldingsOverview">);
    renderWithApp(<HoldingsSection />, { role: "viewer" });
    expect(
      screen.getByText(/Not counted: 1 account \(\$30,000\.00\)/),
    ).toBeInTheDocument();
    expect(screen.getByText("Kai's HSA ($30,000.00)")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Portfolio → Holding History" }),
    ).toBeInTheDocument();
  });

  it("a fund from Holding History shows where its value is from, and no share count", () => {
    const held = overview(null);
    setQuery("investments.getHoldingsOverview", {
      ...held,
      accounts: held.accounts.map((a) => ({
        ...a,
        holdings: a.holdings.map((h) => ({
          ...h,
          shares: null,
          valueBasis: "entered",
          valuedOn: "2026-10-09",
        })),
      })),
    } as MockOutput<"investments.getHoldingsOverview">);
    renderWithApp(<HoldingsSection />, { role: "viewer" });
    fireEvent.click(
      screen.getByRole("button", { expanded: false, name: /1 fund/ }),
    );
    expect(screen.getByText(/From your Holding History/)).toBeInTheDocument();
    expect(screen.queryByText(/\bsh\b/)).toBeNull();
  });

  it("keeps the missing-mix line for a fund with no mix", () => {
    overviewIs(null);
    renderWithApp(<HoldingsSection />, { role: "viewer" });
    expect(screen.getByText(/isn't included yet/)).toBeInTheDocument();
  });
});
