import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithApp } from "../../helpers/render-with-app";

// Direct smoke test for src/components/dashboard/net-worth-card.tsx.
// tests/components/dashboard/dashboard.test.tsx mocks out all dashboard cards at the
// page level, so individual cards (including this one) have zero direct
// coverage. Follows the leaf-component tRPC-mock pattern from
// tests/components/portfolio-content-smoke.test.tsx.

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => null,
}));

vi.mock("@/lib/hooks/use-dashboard-projection", () => ({
  useDashboardProjection: () => ({ data: undefined }),
}));
vi.mock("@/lib/hooks/use-year-end-targeting", () => ({
  useYearEndTargetingInput: () => ({}),
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));
import {
  resetTrpcMock,
  setQuery,
  setQueryState,
  type MockOutput,
} from "../trpc-mock";

const SUMMARY = "netWorth.computeSummary";
/** The summary query: its data, loading and error. */
function networth({
  data,
  isLoading,
  error,
}: {
  data: MockOutput<typeof SUMMARY> | undefined;
  isLoading: boolean;
  error: unknown;
}) {
  setQuery(SUMMARY, data);
  setQueryState(SUMMARY, { isLoading, error });
}

beforeEach(() => resetTrpcMock());

const renderCard = () => renderWithApp(<NetWorthCard />, { role: "admin" });

import { NetWorthCard } from "@/components/dashboard/net-worth-card";

const mockData = {
  result: {
    netWorthMarket: 670000,
    netWorthCostBasis: 620000,
    homeValueConservative: 380000,
  },
  homeValueEstimated: 400000,
  portfolioTotal: 500000,
  cash: 20000,
  cashEntered: true,
  hasHouse: true,
  homeEntered: true,
  mortgageBalance: 250000,
  otherLiabilities: 0,
  snapshotDate: "2026-04-01",
  cashSource: "manual" as const,
  otherAssetItems: [],
};

describe("NetWorthCard smoke", () => {
  it("renders a loading skeleton while the query is pending", () => {
    networth({ data: undefined, isLoading: true, error: null });
    renderCard();
    expect(screen.getByText("Net Worth")).toBeInTheDocument();
  });

  it("renders an error card when the query fails", () => {
    networth({
      data: undefined,
      isLoading: false,
      error: new Error("x"),
    });
    renderCard();
    expect(
      screen.getByText("Couldn't load Net Worth. Try again."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("renders the no-snapshot note when there is no data", () => {
    networth({ data: undefined, isLoading: false, error: null });
    renderCard();
    expect(screen.getByText("No portfolio snapshot yet.")).toBeInTheDocument();
  });

  it("names a loan net worth leaves out", () => {
    const warnings = ["Old home loan is inactive with no payoff date"];
    networth({
      data: { ...mockData, warnings },
      isLoading: false,
      error: null,
    });
    renderCard();
    expect(screen.getByText(warnings[0]!)).toBeInTheDocument();
  });

  it("renders market net worth, home value, cash, and mortgage rows", () => {
    networth({ data: mockData, isLoading: false, error: null });
    renderCard();
    expect(screen.getByText("$670,000.00")).toBeInTheDocument();
    expect(screen.getByText("Home (est.)")).toBeInTheDocument();
    expect(screen.getByText("$400,000.00")).toBeInTheDocument();
    expect(screen.getByText("Mortgage")).toBeInTheDocument();
    expect(screen.getByText("Snapshot Apr 1, 2026")).toBeInTheDocument();
  });

  it("shows cash nobody entered as a dash", () => {
    networth({
      data: { ...mockData, cash: 0, cashEntered: false },
      isLoading: false,
      error: null,
    });
    renderCard();
    expect(screen.getByText("Cash").nextSibling).toHaveTextContent("—");
  });

  it("toggles to cost-basis net worth when the Market/Cost Basis button is clicked", () => {
    networth({ data: mockData, isLoading: false, error: null });
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Market" }));
    expect(screen.getByText("$620,000.00")).toBeInTheDocument();
    expect(screen.getByText("Home (cost)")).toBeInTheDocument();
    expect(screen.getByText("$380,000.00")).toBeInTheDocument();
  });

  it("shows a home nobody entered, beside its mortgage, as a dash", () => {
    networth({
      data: { ...mockData, homeValueEstimated: 0, homeEntered: false },
      isLoading: false,
      error: null,
    });
    renderCard();
    expect(
      screen.getByText("Home (est.)").nextElementSibling!.textContent,
    ).toBe("—");
  });

  it("hides house-related rows when hasHouse is false", () => {
    networth({
      data: { ...mockData, hasHouse: false, mortgageBalance: 0 },
      isLoading: false,
      error: null,
    });
    renderCard();
    expect(screen.queryByText("Home (est.)")).toBeNull();
    expect(screen.queryByText("Mortgage")).toBeNull();
  });

  it("has no Mortgage row for a home with nothing owed on it", () => {
    networth({
      data: { ...mockData, mortgageBalance: 0 },
      isLoading: false,
      error: null,
    });
    renderCard();
    expect(screen.getByText("Home (est.)")).toBeInTheDocument();
    expect(screen.queryByText("Mortgage")).toBeNull();
  });

  it("takes other debts off, with or without a house", () => {
    networth({
      data: { ...mockData, hasHouse: false, otherLiabilities: 8000 },
      isLoading: false,
      error: null,
    });
    renderCard();
    expect(screen.getByText("Other debts").nextSibling).toHaveTextContent(
      "-$8,000.00",
    );
  });

  it("has no Other debts row when there are none", () => {
    networth({ data: mockData, isLoading: false, error: null });
    renderCard();
    expect(screen.queryByText("Other debts")).toBeNull();
  });

  it("shows a synced-source freshness note when cash comes from a linked budget API", () => {
    networth({
      data: { ...mockData, cashSource: "ynab" },
      isLoading: false,
      error: null,
    });
    setQuery("sync.getSyncStatus", {
      lastSynced: "2026-08-07T10:00:00Z",
      service: "ynab",
    });
    renderCard();
    expect(screen.getByText(/YNAB synced/)).toBeInTheDocument();
  });
});
