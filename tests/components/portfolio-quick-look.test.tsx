/**
 * Portfolio Quick Look: balances come from the snapshots, gains from the Performance page.
 *
 * One person with $495,000 on January 1 puts in $34,900 over the year in a flat market. The
 * balance grows 34,900 ÷ 495,000 = 7.05%, and none of it is a gain.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import { resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { PortfolioQuickLook } from "@/components/portfolio/portfolio-quick-look";

const snapshots = [
  { id: 1, date: "2026-01-01", total: 495_000 },
  { id: 2, date: "2026-12-31", total: 529_900 },
];
const year = {
  id: 1,
  year: 2026,
  category: PERF_CATEGORY_ALL,
  beginningBalance: 495_000,
  totalContributions: 34_900,
  employerContributions: 0,
  distributions: 0,
  fees: 0,
  rollovers: 0,
  yearlyGainLoss: 0,
  annualReturnPct: 0,
  endingBalance: 529_900,
  isCurrentYear: true,
};

/** The card's text, without the help tips' question marks. */
const shown = () =>
  renderWithApp(<PortfolioQuickLook snapshots={snapshots} />, {
    role: "viewer",
  }).container.textContent.replaceAll("?", "");

beforeEach(() => resetTrpcMock());

describe("PortfolioQuickLook", () => {
  it("counts no deposit as a gain", () => {
    setQuery("performance.computeSummary", {
      annualRows: [year],
      accountRows: [],
      lifetimeTotals: { gains: 180_000 },
    });
    const text = shown();
    expect(text).toContain("2026 Gain$0");
    expect(text).toContain("0.0% return");
    expect(text).toContain("Lifetime Gains$180,000");
    expect(text).not.toContain("34,900");
    expect(text).not.toContain("7.05%");
  });

  it("shows the year's gain and return as Performance has them", () => {
    // $20,000 on 495,000 + 34,900 ÷ 2 = 512,450 is 3.9%.
    setQuery("performance.computeSummary", {
      annualRows: [
        { ...year, yearlyGainLoss: 20_000, annualReturnPct: 0.03903 },
        { ...year, id: 2, category: "HSA", yearlyGainLoss: 500 },
      ],
      accountRows: [],
      lifetimeTotals: { gains: 200_000 },
    });
    const text = shown();
    expect(text).toContain("2026 Gain$20,000");
    expect(text).toContain("3.9% return");
  });

  it("shows no gain when Performance has none", () => {
    setQuery("performance.computeSummary", {
      annualRows: [],
      accountRows: [],
      lifetimeTotals: null,
    });
    shown();
    expect(screen.getAllByText("Not enough data")).toHaveLength(2);
    expect(screen.getByText("At all-time high")).toBeInTheDocument();
  });

  it("shows no gain for a year nobody typed into", () => {
    setQuery("performance.computeSummary", {
      annualRows: [
        {
          ...year,
          totalContributions: 0,
          annualReturnPct: null,
          nothingTyped: true,
        },
      ],
      accountRows: [],
      lifetimeTotals: { gains: null },
    });
    const text = shown();
    expect(screen.getAllByText("Not enough data")).toHaveLength(2);
    expect(text).not.toContain("$0");
    expect(text).not.toContain("return");
  });
});
