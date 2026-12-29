import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { resetTrpcMock, setQuery } from "../trpc-mock";

// Mock all dashboard card components to isolate the page test
vi.mock("@/components/dashboard/household-income-card", () => ({
  HouseholdIncomeCard: () => (
    <div data-testid="household-income">HouseholdIncome</div>
  ),
}));
vi.mock("@/components/dashboard/savings-goals-card", () => ({
  SavingsGoalsCard: () => <div data-testid="savings-goals">SavingsGoals</div>,
}));
vi.mock("@/components/dashboard/retirement-card", () => ({
  RetirementCard: () => <div data-testid="retirement">Retirement</div>,
}));
vi.mock("@/components/dashboard/net-worth-card", () => ({
  NetWorthCard: () => <div data-testid="net-worth">NetWorth</div>,
}));
vi.mock("@/components/dashboard/linked-balance-card", () => ({
  LinkedBalanceCard: () => (
    <div data-testid="linked-balance">LinkedBalance</div>
  ),
}));
vi.mock("@/components/dashboard/contributions-card", () => ({
  ContributionsCard: () => <div data-testid="contributions">Contributions</div>,
}));
vi.mock("@/components/dashboard/financial-checkup-card", () => ({
  FinancialCheckupCard: () => (
    <div data-testid="financial-checkup">FinancialCheckup</div>
  ),
}));
vi.mock("@/components/dashboard/living-costs-card", () => ({
  LivingCostsCard: () => <div data-testid="living-costs">LivingCosts</div>,
}));

vi.mock("@/components/dashboard/utils", () => ({
  CardBoundary: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

vi.mock("@/components/ui/page-header", () => ({
  PageHeader: ({ title, subtitle }: { title: string; subtitle?: string }) => (
    <div data-testid="page-header">
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
  ),
}));

vi.mock("@/components/onboarding/onboarding-wizard", () => ({
  OnboardingWizard: (props: {
    onSaveStart: () => void;
    onComplete: () => void;
  }) => (
    <div data-testid="onboarding-wizard">
      <button onClick={props.onSaveStart}>save</button>
      <button onClick={props.onComplete}>finish</button>
    </div>
  ),
}));

// Mock tRPC
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));

const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin", permissions: [] as string[] },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

describe("DashboardPage", () => {
  beforeEach(() => {
    user.current = { name: "Alex", role: "admin", permissions: [] };
    resetTrpcMock();
    setQuery("settings.getOnboardingStatus", { complete: true });
  });

  it("renders all dashboard cards", async () => {
    const { default: DashboardPage } =
      await import("@/app/(dashboard)/dashboard-content").then((m) => ({
        default: m.DashboardContent,
      }));
    render(<DashboardPage />);

    expect(screen.getByTestId("net-worth")).toBeInTheDocument();
    expect(screen.getByTestId("linked-balance")).toBeInTheDocument();
    expect(screen.getByTestId("household-income")).toBeInTheDocument();
    expect(screen.getByTestId("financial-checkup")).toBeInTheDocument();
    expect(screen.getByTestId("savings-goals")).toBeInTheDocument();
    expect(screen.getByTestId("retirement")).toBeInTheDocument();
    expect(screen.getByTestId("contributions")).toBeInTheDocument();
    expect(screen.getByTestId("living-costs")).toBeInTheDocument();
  });

  it("does not show onboarding wizard when complete", async () => {
    const { default: DashboardPage } =
      await import("@/app/(dashboard)/dashboard-content").then((m) => ({
        default: m.DashboardContent,
      }));
    render(<DashboardPage />);
    expect(screen.queryByTestId("onboarding-wizard")).toBeNull();
  });

  it("shows an admin the wizard while setup is incomplete", async () => {
    setQuery("settings.getOnboardingStatus", { complete: false });
    const { DashboardContent } =
      await import("@/app/(dashboard)/dashboard-content");
    render(<DashboardContent />);
    expect(screen.getByTestId("onboarding-wizard")).toBeInTheDocument();
    expect(screen.queryByText(/can finish setting up/)).toBeNull();
  });

  it("keeps the wizard open for its answer once the save completes setup, until it finishes", async () => {
    setQuery("settings.getOnboardingStatus", { complete: false });
    const { DashboardContent } =
      await import("@/app/(dashboard)/dashboard-content");
    const { rerender } = render(<DashboardContent />);
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    setQuery("settings.getOnboardingStatus", { complete: true });
    rerender(<DashboardContent />);
    expect(screen.getByTestId("onboarding-wizard")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "finish" }));
    await waitFor(() =>
      expect(screen.queryByTestId("onboarding-wizard")).toBeNull(),
    );
  });

  it("shows a viewer no wizard while setup is incomplete, and says who can finish it", async () => {
    user.current = { name: "Alex", role: "viewer", permissions: [] };
    setQuery("settings.getOnboardingStatus", { complete: false });
    const { DashboardContent } =
      await import("@/app/(dashboard)/dashboard-content");
    render(<DashboardContent />);
    expect(screen.getByTestId("page-header")).toBeInTheDocument();
    expect(screen.queryByTestId("onboarding-wizard")).toBeNull();
    expect(
      screen.getByText("An admin can finish setting up Ledgr."),
    ).toBeInTheDocument();
  });
});
