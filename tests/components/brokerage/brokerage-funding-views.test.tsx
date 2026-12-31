/** The Brokerage page's direct contributions follow the header's view buttons. Cara put in $500 a
 *  month through October and raised it to $1,000 on November 1. Her old job's plan holds $900. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { calculateProjection } from "@/lib/pure/engine";
import { renderWithApp } from "../../helpers/render-with-app";
import { annAndBo, engineDataFor } from "../projection-household";
import { resetTrpcMock, setQuery } from "../trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode: shown.view }),
}));
const shown = vi.hoisted(() => ({ view: "projected" }));

import { BrokerageContent } from "@/app/(dashboard)/brokerage/brokerage-content";

const money = (totalContrib: number, employerMatch = 0) => ({
  employeeContrib: totalContrib - employerMatch,
  employerMatch,
  totalContrib,
  fundingPct: 0,
  fundingMissing: 0,
  pctOfSalaryToMax: null,
});
const card = (accountType: string, views: Record<ViewMode, object>) => ({
  accountType,
  groupKey: accountType,
  categoryKey: "brokerage",
  parentCategory: "Portfolio",
  performanceAccountIds: [],
  ...views.projected,
  views,
  soFar: { isEstimated: true, notRecorded: "none" },
  targetAnnual: null,
  employerMatchLabel: "Match",
  hasDiscountBar: false,
});
const brokerage = card("Long Term Brokerage", {
  projected: money(12_000),
  blended: money(7_000),
  ytd: money(5_000),
});
const oldPlan = {
  ...card("ESPP (ended job)", {
    projected: money(0),
    blended: money(900, 100),
    ytd: money(900, 100),
  }),
  endedJob: true as const,
};

function show(view: ViewMode, cards: object[] = [brokerage, oldPlan]) {
  shown.view = view;
  resetTrpcMock();
  setQuery("projection.computeProjection", {
    ...engineDataFor(calculateProjection(annAndBo())),
    brokerageGoals: [],
  });
  setQuery("retirement.projectionOverrides.get", []);
  setQuery("performance.performanceAccounts.list", []);
  setQuery("contribution.computeSummary", {
    people: [{ person: { id: 1, name: "Cara" }, accountTypes: cards }],
    jointAccountTypes: [],
  } as never);
  renderWithApp(
    <TooltipProvider>
      <BrokerageContent />
    </TooltipProvider>,
    { name: "Cara", role: "admin" },
  );
  const row = (label: string) =>
    screen.getByText(label).closest("div")!.textContent;
  return { direct: row("Direct contributions"), inflow: row("Total inflow") };
}

beforeEach(() => localStorage.clear());

describe("Brokerage's direct contributions", () => {
  it("Projected: today's rate all year, the current jobs' accounts only", () => {
    const { direct, inflow } = show("projected");
    expect(direct).toContain("$12,000.00/yr");
    expect(inflow).toContain("$12,000.00/yr");
    expect(screen.queryByText("ESPP (ended job)")).not.toBeInTheDocument();
  });

  it("Year-end: the money in plus the plan left, an ended job's too", () => {
    const { direct, inflow } = show("blended");
    expect(direct).toContain("$7,900.00/yr");
    expect(inflow).toContain("$7,900.00/yr");
    expect(screen.getByText("$7,000.00/yr")).toBeInTheDocument();
    expect(screen.getByText("ESPP (ended job)")).toBeInTheDocument();
    expect(screen.getByText("+$100.00/yr Match")).toBeInTheDocument();
  });

  it("Year to date: only the money in, never as a yearly rate", () => {
    const { direct, inflow } = show("ytd");
    expect(direct).toContain("$5,900.00 so far this year");
    expect(inflow).toContain("$5,900.00 so far this year");
    expect(screen.getByText("+$100.00 Match")).toBeInTheDocument();
    // Both accounts are part estimate, so both totals are.
    expect(direct).toContain("estimated");
    expect(inflow).toContain("estimated");
    expect(screen.getAllByText("estimated")).toHaveLength(4);
  });

  it("Year to date, a total says it leaves out an account with no record", () => {
    const { direct, inflow } = show("ytd", [
      { ...brokerage, soFar: { isEstimated: false, notRecorded: "none" } },
      {
        ...card("Another Brokerage", {
          projected: money(600),
          blended: money(100),
          ytd: money(0),
        }),
        soFar: { isEstimated: false, notRecorded: "all" },
      },
    ]);
    for (const total of [direct, inflow])
      expect(total).toContain("$5,000.00 so far this year part not recorded");
  });

  it("Year to date with nothing recorded says so, never $0", () => {
    const { direct, inflow } = show("ytd", [
      {
        ...brokerage,
        views: { ...brokerage.views, ytd: money(0) },
        soFar: { isEstimated: false, notRecorded: "all" },
      },
    ]);
    expect(direct).toContain("Not recorded");
    expect(inflow).toContain("Not recorded");
    expect(direct + inflow!).not.toContain("$0.00");
    expect(screen.getAllByText("Not recorded")).toHaveLength(3);
  });
});
