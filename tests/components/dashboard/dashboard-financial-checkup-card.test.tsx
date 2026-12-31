import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import { renderWithApp } from "../../helpers/render-with-app";
import {
  evaluateMilestones,
  type MilestoneInput,
  type MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones";
import { makeInput } from "../../fixtures/milestones";
import {
  holdMutation,
  queryCalls,
  resetTrpcMock,
  setQuery,
  type MockOutput,
} from "../trpc-mock";
import { savingsRateFrom, taxSidesOf } from "../savings-rate-mock";

// Direct smoke test for
// src/components/dashboard/financial-checkup-card.tsx: milestone rows
// come from the Milestones engine (run for real on a synthetic input), the
// savings-rate row from the savings rate reading at the shared switches.

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => null,
}));
let viewMode: "projected" | "ytd" = "projected";
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode, isInScenario: false }),
}));
vi.mock("@/lib/hooks/use-persisted-setting", () => ({
  usePersistedSetting: (key: string, defaultValue: unknown) => {
    if (key === "high_income_threshold") return [200000, vi.fn()];
    return [defaultValue, vi.fn()];
  },
}));
vi.mock("@/lib/hooks/use-year-end-targeting", () => ({
  useYearEndTargetingInput: () => ({}),
}));

let milestonesState: {
  isLoading: boolean;
  projectionLoading: boolean;
  error: boolean;
  input: MilestoneInput | null;
  results: MilestoneResult[];
};
// The Roth IRA recommendation has its own tests (recommendations-roth).
vi.mock("@/lib/hooks/use-household-income-summary", () => ({
  // Filing status known — no "set your filing status" item.
  useHouseholdIncomeSummary: () => ({
    data: { filingStatus: "MFJ" },
    isLoading: false,
  }),
}));
vi.mock("@/lib/hooks/use-roth-ira", () => ({
  useRothIra: () => ({ isLoading: false, view: null }),
}));
vi.mock("@/lib/hooks/use-investing-findings", () => ({
  useInvestingFindings: () => ({
    isLoading: false,
    drag: [],
    hsa: [],
    harvest: [],
    cheaper: [],
  }),
}));
vi.mock("@/lib/hooks/use-milestones", () => ({
  useMilestones: () => milestonesState,
}));
vi.mock("@/lib/hooks/use-contribution-summary-input", () => ({
  useContributionSummaryInput: () => ({}),
}));
vi.mock("@/lib/hooks/use-plan-engine-input", () => ({
  usePlanEngineInput: () => ({
    input: { selection: {} },
    ready: true,
    gate: [],
  }),
}));

vi.mock("@/lib/hooks/use-high-income-line", () => ({
  useHighIncomeLine: () => ({
    threshold: 200_000,
    basis: "MFJ",
    defaultThreshold: 200_000,
    setSaved: vi.fn(),
  }),
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));

import { FinancialCheckupCard } from "@/components/dashboard/financial-checkup-card";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";

/** What contribution.computeSummary answers (loaded, no error), and the savings rate
 *  reading the server builds from it. */
const contribsAre = (data: MockOutput<"contribution.computeSummary">) => {
  setQuery("contribution.computeSummary", data);
  savingsRateFrom(data);
};

beforeEach(() => {
  viewMode = "projected";
  resetTrpcMock();
  setQuery("settings.appSettings.list", []);
  holdMutation("settings.appSettings.setDismissal");
});

const baseContribs = {
  people: [
    {
      person: { id: 1, name: "Alice" },
      accountTypes: [
        {
          accountType: "401k",
          overBy: 0,
          capMessages: [] as string[],
          employerMatch: 3000,
          parentCategory: "Retirement",
          employeeContrib: 30000,
          taxSides: taxSidesOf({ preTax: 20000, taxFree: 10000 }),
          soFar: { isEstimated: false, notRecorded: "none" as const },
        },
      ],
      result: {},
      totalCompensation: 150000,
      salary: 150000,
      totals: {
        views: {
          projected: {
            retirementWithoutMatch: 30000,
            retirementWithMatch: 33000,
            portfolioWithoutMatch: 0,
            portfolioWithMatch: 0,
            compensation: 150000,
          },
        },
      },
    },
  ],
};

function withMilestones(input: MilestoneInput) {
  milestonesState = {
    isLoading: false,
    projectionLoading: false,
    error: false,
    input,
    results: evaluateMilestones(input),
  };
}

describe("FinancialCheckupCard smoke", () => {
  it("renders a loading card while the milestones are pending", () => {
    milestonesState = {
      isLoading: true,
      projectionLoading: false,
      error: false,
      input: null,
      results: [],
    };
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    expect(screen.getByText("Financial Checkup")).toBeInTheDocument();
  });

  it("renders an error card when a query errors", () => {
    milestonesState = {
      isLoading: false,
      projectionLoading: false,
      error: true,
      input: null,
      results: [],
    };
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    expect(
      screen.getByText("Couldn't load Financial Checkup. Try again."),
    ).toBeInTheDocument();
  });

  it("shows the emergency fund months from the engine", () => {
    withMilestones(makeInput({ efundMonths: 4.5 }));
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
    expect(screen.getByText("4.5 mo covered")).toBeInTheDocument();
  });

  it("shows the shared disclaimer", () => {
    withMilestones(makeInput({}));
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    expect(
      screen.getByText(
        "Estimates from the figures and assumptions you entered. Not financial, tax or legal advice.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the full match as captured", () => {
    withMilestones(makeInput({ match: { captured: 3000, available: 3000 } }));
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    expect(screen.getByText("Employer Match")).toBeInTheDocument();
    expect(screen.getByText("$3,000.00/yr captured")).toBeInTheDocument();
  });

  it("flags match left on the table", () => {
    withMilestones(makeInput({ match: { captured: 2000, available: 3000 } }));
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    expect(screen.getByText("$1,000.00/yr missed")).toBeInTheDocument();
  });

  it("judges high-interest debt, not mortgage prepayment", () => {
    withMilestones(makeInput());
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    expect(screen.getByText("High-Interest Debt")).toBeInTheDocument();
    expect(
      screen.getByText("No debt besides the mortgage"),
    ).toBeInTheDocument();
  });

  it("shows the FI pace from the projection", () => {
    withMilestones(makeInput());
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    expect(screen.getByText("FI Progress")).toBeInTheDocument();
    // getByText fails on a second match: the year shows once.
    expect(screen.getByText(/On pace for \d{4}/)).toBeInTheDocument();
    expect(screen.getByText("20% there")).toBeInTheDocument();
  });

  it("links to Recommendations with the count and counts what's on track", () => {
    withMilestones(makeInput());
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    expect(screen.getByText(/\/\d+ on track/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /recommendation/i });
    expect(link).toHaveAttribute("href", "/recommendations");
    expect(link.textContent).toMatch(/^\d+ recommendations? →$/);
  });

  it("a savings rate that rounds to the target is green", () => {
    withMilestones(makeInput());
    // 24.96% retirement-only without the match: rounds to 25%.
    contribsAre({
      people: [
        {
          ...baseContribs.people[0],
          totals: {
            views: {
              projected: {
                retirementWithoutMatch: 37440,
                retirementWithMatch: 40440,
                portfolioWithoutMatch: 0,
                portfolioWithMatch: 0,
                compensation: 150000,
              },
            },
          },
        },
      ],
    });
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    fireEvent.click(screen.getByRole("button", { name: /Savings Rate/ }));
    fireEvent.click(screen.getByRole("switch", { name: "Employer match" }));
    const row = screen.getByRole("button", { name: /Savings Rate/ });
    expect(within(row).getByText("25%")).toBeInTheDocument();
    expect(row.querySelector(".text-green-500")).not.toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Employer match" }));
  });

  it("judges the full year's savings rate with Year to date pressed", () => {
    withMilestones(makeInput());
    const totals = (saved: number, compensation: number) => ({
      retirementWithoutMatch: saved,
      retirementWithMatch: saved,
      portfolioWithoutMatch: 0,
      portfolioWithMatch: 0,
      compensation,
    });
    contribsAre({
      people: [
        {
          person: { id: 1, name: "Alex" },
          salary: 60000,
          totalCompensation: 60000,
          result: {},
          accountTypes: [],
          totals: {
            views: {
              projected: totals(12000, 60000),
              blended: totals(9000, 60000),
              ytd: totals(1500, 30000),
            },
          },
        },
      ],
    });
    viewMode = "ytd";
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    // $12,000 of $60,000, not the 5% in so far.
    const row = screen.getByRole("button", { name: /Savings Rate/ });
    expect(within(row).getByText("20%")).toBeInTheDocument();
    fireEvent.click(row);
    expect(
      screen.getByText("$12,000.00/year of $60,000.00 total comp"),
    ).toBeInTheDocument();
    expect(screen.getByText(VIEW_NOTES.milestones)).toBeInTheDocument();
    expect(
      queryCalls("projection.readings.getSavingsRate").at(-1),
    ).toMatchObject({ isFullYear: true, viewMode: "projected" });
  });

  it("expands the Savings Rate row into what it's made of", () => {
    withMilestones(makeInput());
    contribsAre(baseContribs);
    renderWithApp(<FinancialCheckupCard />, { role: "viewer" });
    // Below the high-income threshold: the match counts by default.
    expect(screen.getByText("22%")).toBeInTheDocument();
    expect(screen.queryByText("Employer match")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Savings Rate/ }));
    // The breakdown's match line, plus the "Employer match" switch.
    expect(screen.getAllByText("Employer match")).toHaveLength(2);
    expect(screen.getByText("Roth")).toBeInTheDocument();
    const row = () => screen.getByRole("button", { name: /Savings Rate/ });
    fireEvent.click(screen.getByRole("switch", { name: "Employer match" }));
    expect(within(row()).getByText("20%")).toBeInTheDocument();
    // Only the switch is left.
    expect(screen.getAllByText("Employer match")).toHaveLength(1);
    // Portfolio toggle: the fixture has no Portfolio money, so the rate holds
    // and the row says what's counted.
    fireEvent.click(screen.getByRole("switch", { name: "Portfolio" }));
    expect(within(row()).getByText("20%")).toBeInTheDocument();
    expect(screen.getByText("retirement only")).toBeInTheDocument();
    // The switches are shared app-wide (a module store): put them back.
    fireEvent.click(screen.getByRole("switch", { name: "Employer match" }));
    fireEvent.click(screen.getByRole("switch", { name: "Portfolio" }));
  });
});
