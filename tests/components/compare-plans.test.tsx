/** Compare Plans — one column per picked Plan, figured with its profiles. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text: string }) => <span data-tip={text} />,
}));

vi.mock("@/lib/hooks/use-plan-engine-input", () => ({
  usePlanEngineInput: () => ({
    input: {
      selection: { contribution: 20, salary: 10 },
      decumulationDefaults: {},
    },
    ready: true,
    gate: [],
    ids: {
      contributionProfileId: 20,
      salaryProfileId: 10,
      retirementProfileId: null,
      snapshotId: null,
    },
  }),
}));
vi.mock("@/components/ui/confirm-dialog", () => ({ confirmWithDiff: vi.fn() }));

const plans = vi.fn();
vi.mock("@/lib/hooks/use-plans", () => ({
  usePlans: () => plans(),
  useConfirmApplyPlan: () => vi.fn(),
}));
vi.mock("@/lib/hooks/use-budget-profiles-list", () => ({
  useBudgetProfilesList: () => ({ data: [{ id: 3, name: "Lean" }] }),
}));
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import {
  FIRST_YEAR_WITHDRAWAL_LABEL,
  FIRST_YEAR_WITHDRAWAL_TIP,
} from "@/lib/config/display-labels/withdrawal";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { ComparePlans } from "@/components/plans/compare-plans";
import { queryCalls, resetTrpcMock, setQuery } from "./trpc-mock";

const BUDGET = "budget.computeActiveSummary";
const PROJECTION = "projection.computeProjection";

beforeEach(() => {
  resetTrpcMock();
  setQuery("contributionProfile.list", [{ id: 2, name: "Max 401k" }]);
  setQuery("salaryProfile.list", [{ id: 1, name: "Raise" }]);
  setQuery("retirement.retirementProfiles.list", [
    { id: 4, name: "Retire 60" },
  ]);
});

/** Each Plan's budget and projection answers. */
function figures() {
  setQuery(BUDGET, { netMonthlyIncome: 5000, weightedAnnualTotal: 48000 });
  setQuery(PROJECTION, {
    result: { sustainableWithdrawal: 80000, projectionByYear: [] },
    perPersonSettings: [],
  });
}

const apply = { mutate: vi.fn(), isPending: false };
const plan = {
  id: 9,
  name: "Lean year",
  salaryProfileId: 1,
  contributionProfileId: 2,
  budgetProfileId: 3,
  retirementProfileId: 4,
};

describe("ComparePlans", () => {
  it("explains how to make a Plan when there are none", () => {
    plans.mockReturnValue({
      plans: [],
      activeIds: {},
      planInUse: null,
      apply,
    });
    renderWithApp(<ComparePlans />, { role: "admin" });
    expect(screen.getByText(/No Plans yet/)).toBeInTheDocument();
  });

  it("figures each Plan with its own profiles", () => {
    plans.mockReturnValue({
      plans: [plan],
      // Every kind differs from the Plan's, so each is changed in the input.
      activeIds: { salary: 10, contribution: 20, budget: 30, retirement: 40 },
      planInUse: null,
      apply,
    });
    figures();
    renderWithApp(<ComparePlans />, { role: "admin" });
    expect(queryCalls(BUDGET)).toContainEqual(
      expect.objectContaining({
        profileId: 3,
        selection: { contribution: 2, salary: 1 },
      }),
    );
    // The dashboard's input, with this Plan's profiles where they differ.
    expect(queryCalls(PROJECTION)).toContainEqual(
      expect.objectContaining({
        decumulationDefaults: {},
        selection: {
          contribution: 2,
          salary: 1,
          retirement: 4,
          accumulationBudget: { profileId: 3 },
        },
      }),
    );
    expect(screen.getByText("Max 401k")).toBeInTheDocument();
    expect(screen.getByText("$60,000")).toBeInTheDocument(); // take-home
    expect(screen.getByText("$12,000")).toBeInTheDocument(); // left over
    expect(screen.getByText("through the projection")).toBeInTheDocument();
  });
  it("shows each Plan's budget at the active column", () => {
    plans.mockReturnValue({
      plans: [plan],
      activeIds: {},
      planInUse: null,
      apply,
    });
    setQuery("settings.appSettings.list", [
      { key: SK_BUDGET_ACTIVE_COLUMN, value: 1 },
    ]);
    setQuery(BUDGET, (input: { selectedColumn: number }) => ({
      netMonthlyIncome: 5000,
      weightedAnnualTotal: [48000, 54000][input.selectedColumn],
    }));
    renderWithApp(<ComparePlans />, { role: "admin" });
    expect(screen.getByText("$54,000")).toBeInTheDocument(); // spending
    expect(screen.getByText("$6,000")).toBeInTheDocument(); // left over
  });
  it("shows year 1's withdrawal in today's dollars, by that year's price level", () => {
    plans.mockReturnValue({
      plans: [plan],
      activeIds: {},
      planInUse: null,
      apply,
    });
    setQuery(BUDGET, { netMonthlyIncome: 5000, weightedAnnualTotal: 48000 });
    setQuery(PROJECTION, {
      result: {
        sustainableWithdrawal: 80000,
        projectionByYear: [
          { year: 2040, phase: "decumulation", priceLevel: 1.25 },
        ],
      },
    });
    renderWithApp(<ComparePlans />, { role: "admin" });
    expect(screen.getByText("$64,000")).toBeInTheDocument();
    expect(screen.queryByText("$80,000")).not.toBeInTheDocument();
  });
  it("names year 1's withdrawal and its tip from the shared labels", () => {
    plans.mockReturnValue({
      plans: [plan],
      activeIds: {},
      planInUse: null,
      apply,
    });
    figures();
    const { container } = renderWithApp(<ComparePlans />, { role: "admin" });
    expect(screen.getByText(FIRST_YEAR_WITHDRAWAL_LABEL)).toBeInTheDocument();
    expect(
      container.querySelector(`[data-tip="${FIRST_YEAR_WITHDRAWAL_TIP}"]`),
    ).not.toBeNull();
  });
  it("a Plan that falls short names every person's age that year on hover", () => {
    plans.mockReturnValue({
      plans: [plan],
      activeIds: {},
      planInUse: null,
      apply,
    });
    setQuery(BUDGET, { netMonthlyIncome: 5000, weightedAnnualTotal: 48000 });
    setQuery(PROJECTION, {
      result: {
        sustainableWithdrawal: 80000,
        projectionByYear: [
          {
            year: 2050,
            age: 70,
            phase: "decumulation",
            priceLevel: 1,
            unmetNeedMaterial: true,
          },
        ],
      },
      perPersonSettings: [
        { name: "Alex", birthYear: 1980, socialSecurityPia: "2000" },
        { name: "Sam", birthYear: 1984, socialSecurityPia: "2000" },
      ],
    });
    renderWithApp(<ComparePlans />, { role: "admin" });
    expect(screen.getByText("falls short in 2050")).toHaveAttribute(
      "title",
      "2050 (Alex 70, Sam 66)",
    );
  });
  it("a Plan whose Social Security isn't entered says whose; a typed $0 is an amount", () => {
    plans.mockReturnValue({
      plans: [plan],
      activeIds: {},
      planInUse: null,
      apply,
    });
    setQuery(BUDGET, { netMonthlyIncome: 5000, weightedAnnualTotal: 48000 });
    setQuery(PROJECTION, {
      result: { sustainableWithdrawal: 80000, projectionByYear: [] },
      perPersonSettings: [
        { name: "Alex", socialSecurityPia: "0.00" },
        { name: "Sam", socialSecurityPia: null },
      ],
    });
    renderWithApp(<ComparePlans />, { role: "admin" });
    expect(
      screen.getByText(/^Social Security not entered for Sam,/),
    ).toBeInTheDocument();
  });
  it("the Plan in use runs exactly the dashboard's projection (same cached run)", () => {
    // The earlier test's answers stay registered, as they did before.
    figures();
    plans.mockReturnValue({
      plans: [{ ...plan, salaryProfileId: 10, contributionProfileId: 20 }],
      activeIds: { salary: 10, contribution: 20, budget: 3, retirement: 4 },
      planInUse: { id: 9 },
      apply,
    });
    renderWithApp(<ComparePlans />, { role: "admin" });
    expect(queryCalls(PROJECTION)).toContainEqual({
      selection: { contribution: 20, salary: 10 },
      decumulationDefaults: {},
    });
  });
});
