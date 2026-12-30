import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FundCard } from "@/components/savings/fund-card";
import { buildSavingsPool } from "@/lib/pure/savings/savings-capacity";
import type { GoalProjection } from "@/components/savings/types";

// next/dynamic doesn't resolve in happy-dom — call the factory and render once resolved
vi.mock("next/dynamic", () => ({
  default: (fn: () => Promise<{ default: React.ComponentType }>) => {
    let Resolved: React.ComponentType | null = null;
    fn().then((m) => {
      Resolved = m.default;
    });
    return (props: Record<string, unknown>) => {
      if (!Resolved) return null;
      const C = Resolved;
      return <C {...props} />;
    };
  },
}));

vi.mock("@/components/ui/inline-edit", () => ({
  InlineEdit: ({ value }: { value: string }) => <span>{value}</span>,
}));

vi.mock("@/components/ui/confirm-dialog", () => ({
  confirm: () => Promise.resolve(true),
}));

vi.mock("@/lib/utils/format", () => ({
  formatCurrency: (n: number) => `$${Math.round(n).toLocaleString()}`,
  currencyOrDash: (n: number | null) =>
    n === null ? "—" : `$${Math.round(n).toLocaleString()}`,
  formatDate: (d: Date | string) => String(d),
  formatNumber: (n: number) => String(n),
}));

// The household's day: Apr 10, 2025, the first of the projection's months.
vi.mock("@/lib/hooks/use-today", () => ({
  useToday: () => new Date(2025, 3, 10),
}));

vi.mock("@/components/savings/fund-mini-chart", () => ({
  FundMiniChart: () => <div data-testid="mini-chart">Chart</div>,
}));

vi.mock("@/components/savings/fund-transaction-list", () => ({
  FundTransactionList: () => <div data-testid="tx-list">Transactions</div>,
}));

vi.mock("@/components/savings/fund-overrides-summary", () => ({
  FundOverridesSummary: () => <div data-testid="overrides">Overrides</div>,
}));

function makeProjection(
  overrides: Partial<GoalProjection> = {},
): GoalProjection {
  return {
    name: "Vacation Fund",
    goalId: 1,
    current: 3000,
    target: 10000,
    targetMode: "fixed",
    targetDate: "2025-06-15",
    efundNeeded: null,
    monthlyAllocation: 500,
    monthlyAllocations: [500, 500, 500],
    balances: [3500, 4000, 4500],
    monthEvents: [null, null, null],
    hasOverride: [false, false, false],
    ...overrides,
  };
}

function makeRawGoal(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    name: "Vacation Fund",
    monthlyContribution: "500",
    isActive: true,
    isEmergencyFund: false,
    targetDate: "2026-12-01",
    targetAmount: "10000",
    targetMode: "fixed",
    parentGoalId: null,
    priority: 1,
    ...overrides,
  };
}

function makeSavingsGoal(overrides: Record<string, unknown> = {}) {
  return {
    goalId: 1,
    name: "Vacation Fund",
    monthlyAllocation: 500,
    current: 3000,
    target: 10000,
    progress: 0.3,
    ...overrides,
  };
}

const defaultProps = {
  projection: makeProjection(),
  rawGoal: makeRawGoal(),
  savingsGoal: makeSavingsGoal(),
  apiFund: { state: "loading" } as const,
  children: [],
  savingsGoals: [makeSavingsGoal()],
  transactions: [],
  overrides: [],
  monthDates: [
    new Date(2025, 3, 1),
    new Date(2025, 4, 1),
    new Date(2025, 5, 1),
  ],
  pool: buildSavingsPool([makeRawGoal()], 500),
  fundColor: "blue",
  onGoalUpdate: vi.fn(),
  onDeleteGoal: vi.fn(),
  onDeleteTx: vi.fn(),
  goalById: new Map(),
  onAddTx: vi.fn(),
  createTxPending: false,
  onEditMonth: vi.fn(),
  onDeleteOverride: vi.fn(),
  onTimelineClick: vi.fn(),
  addingSubGoalForFund: null,
  setAddingSubGoalForFund: vi.fn(),
  newFund: {
    name: "",
    monthlyContribution: "",
    targetAmount: "",
    targetMode: "fixed" as const,
    targetDate: "",
  },
  setNewFund: vi.fn(),
  onCreateFund: vi.fn(),
  createGoalPending: false,
};

describe("FundCard", () => {
  it("renders the fund name", () => {
    render(<FundCard {...defaultProps} />);
    expect(screen.getByText("Vacation Fund")).toBeInTheDocument();
  });

  it("says 'On track' when the target month's balance reaches the target", () => {
    render(
      <FundCard
        {...defaultProps}
        projection={makeProjection({ balances: [3500, 7000, 10000] })}
      />,
    );
    expect(screen.getByText("On track")).toBeInTheDocument();
  });

  it("notes the shortfall by the target date when the projection falls short", () => {
    render(<FundCard {...defaultProps} />);
    expect(screen.queryByText("On track")).not.toBeInTheDocument();
    expect(screen.getByText("$5,500 short by 2025-06-15")).toBeInTheDocument();
  });

  it("shows 'Funded' status when current >= target", () => {
    render(
      <FundCard
        {...defaultProps}
        projection={makeProjection({ current: 10000 })}
        savingsGoal={makeSavingsGoal({ current: 10000, target: 10000 })}
      />,
    );
    expect(screen.getByText("Funded")).toBeInTheDocument();
  });

  it("shows 'Needs attention' when balance goes negative", () => {
    render(
      <FundCard
        {...defaultProps}
        projection={makeProjection({ balances: [3500, -100, 4500] })}
      />,
    );
    expect(screen.getByText("Needs attention")).toBeInTheDocument();
  });

  it("shows 'Funded' for emergency fund at target", () => {
    render(
      <FundCard
        {...defaultProps}
        projection={makeProjection({
          targetMode: "ongoing",
          efundNeeded: -100,
        })}
        rawGoal={makeRawGoal({ isEmergencyFund: true, targetMode: "ongoing" })}
        savingsGoal={makeSavingsGoal({ current: 10000, target: 10000 })}
        efundResult={{
          neededAfterRepay: -100,
          targetAmount: 10000,
          progress: 1,
        }}
      />,
    );
    expect(screen.getByText("Funded")).toBeInTheDocument();
  });

  it("an emergency fund with $0 essentials prompts for them, never 'Funded'", () => {
    render(
      <FundCard
        {...defaultProps}
        projection={makeProjection({ targetMode: "ongoing", target: 0 })}
        rawGoal={makeRawGoal({ isEmergencyFund: true, targetMode: "ongoing" })}
        savingsGoal={makeSavingsGoal({ current: 10000, target: 0 })}
        efundResult={{ neededAfterRepay: null, targetAmount: 0, progress: 0 }}
      />,
    );
    expect(screen.queryByText("Funded")).not.toBeInTheDocument();
    expect(
      screen.getAllByText("Set essential expenses").length,
    ).toBeGreaterThan(0);
  });

  it("shows 'In progress' for emergency fund with allocation below target", () => {
    render(
      <FundCard
        {...defaultProps}
        projection={makeProjection({
          targetMode: "ongoing",
          efundNeeded: 500,
        })}
        rawGoal={makeRawGoal({ isEmergencyFund: true, targetMode: "ongoing" })}
        savingsGoal={makeSavingsGoal({
          current: 5000,
          target: 10000,
          monthlyAllocation: 500,
        })}
        efundResult={{
          neededAfterRepay: 500,
          targetAmount: 10000,
          progress: 0.5,
        }}
      />,
    );
    expect(screen.getByText("In progress")).toBeInTheDocument();
  });

  it("shows 'Accumulating' for ongoing fund with allocation but no expenses", () => {
    render(
      <FundCard
        {...defaultProps}
        projection={makeProjection({
          targetMode: "ongoing",
          target: 0,
          monthlyAllocation: 200,
        })}
        rawGoal={makeRawGoal({ targetMode: "ongoing", targetAmount: null })}
        savingsGoal={makeSavingsGoal({ target: 0, monthlyAllocation: 200 })}
      />,
    );
    expect(screen.getByText("Accumulating")).toBeInTheDocument();
  });

  it("shows 'Not funded' for ongoing fund with no allocation", () => {
    render(
      <FundCard
        {...defaultProps}
        projection={makeProjection({
          targetMode: "ongoing",
          target: 0,
          monthlyAllocation: 0,
        })}
        rawGoal={makeRawGoal({ targetMode: "ongoing", targetAmount: null })}
        savingsGoal={makeSavingsGoal({ target: 0, monthlyAllocation: 0 })}
      />,
    );
    expect(screen.getByText("Not funded")).toBeInTheDocument();
  });

  it("shows a fund with no target as a dash, and a typed $0 target as $0", () => {
    const card = (targetAmount: string | null) => (
      <FundCard
        {...defaultProps}
        defaultExpanded
        canEdit={false}
        rawGoal={makeRawGoal({ targetAmount })}
        savingsGoal={makeSavingsGoal({ target: 0 })}
      />
    );
    const { rerender } = render(card(null));
    expect(screen.getByText("—")).toBeInTheDocument();
    rerender(card("0"));
    expect(screen.queryByText("—")).toBeNull();
    expect(screen.getByText("$0")).toBeInTheDocument();
  });

  it("renders mini chart", () => {
    render(<FundCard {...defaultProps} defaultExpanded />);
    expect(screen.getByTestId("mini-chart")).toBeInTheDocument();
  });
});
