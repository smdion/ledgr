/**
 * The dollar fields that save to a cents column save what was typed: "5000.50" is 5000.50, a
 * stored cent opens as stored, a negative saves nothing, and an amount finer than a cent is
 * refused with a message, never rounded. The fund here is a $ goal: a % goal stores its percent.
 */
import { beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { ComponentProps } from "react";
import { IncomeSection } from "@/components/retirement/sections/income";
import { PerPhaseBudgetSection } from "@/components/retirement/sections/per-phase-budget";
import {
  FundBalanceHeadline,
  FundMonthlySaving,
} from "@/components/savings/fund-card-progress";
import { buildSavingsPool } from "@/lib/pure/savings/savings-capacity";
import { toast } from "@/lib/hooks/use-toast";
import { makeSettings } from "./fixtures/retirement-settings";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
vi.mock("@/lib/hooks/use-toast", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

beforeEach(() => vi.clearAllMocks());

const saveSpy = () => vi.fn<(...sent: unknown[]) => void>();
type Save = ReturnType<typeof saveSpy>;

type SavingProps = ComponentProps<typeof FundMonthlySaving>;
// The two fund fields read only these parts of a goal and its projection.
const rawGoal = { id: 1, targetMode: "fixed" } as SavingProps["rawGoal"];
const projection = (monthlyAllocation: number) =>
  ({
    goalId: 1,
    monthlyAllocation,
    balances: [] as number[],
  }) as SavingProps["projection"];

/** Each field with `stored` dollars saved, and the amount its save sends. */
const FIELDS: [
  string,
  (stored: number, save: Save) => void,
  (save: Save) => unknown,
][] = [
  [
    "Salary Cap",
    (stored, save) =>
      void render(
        <IncomeSection
          settings={makeSettings({ salaryCap: stored.toFixed(2) })}
          combinedSalary={null}
          upsertSettings={{ mutate: save }}
          isEditable
          handleSettingPercentUpdate={vi.fn()}
          contributionProfiles={[]}
          contributionProfileId={null}
          setContributionProfileId={vi.fn()}
          salaryProfiles={[]}
          salaryProfileId={null}
          setSalaryProfileId={vi.fn()}
        />,
      ),
    (save) => (save.mock.calls[0]![0] as { salaryCap: string }).salaryCap,
  ],
  [
    "the Retirement budget's set amount",
    (stored, save) =>
      void render(
        <PerPhaseBudgetSection
          settings={makeSettings()}
          budgetProfileSummaries={[
            {
              id: 7,
              name: "Budget",
              isActive: true,
              columnLabels: ["Base"],
              columnTotals: [10_000],
              columnMonths: null,
              weightedAnnualTotal: null,
            },
          ]}
          decumulationBudgetProfileId={null}
          decumulationBudgetColumn={0}
          decumulationExpenseOverride={String(stored)}
          setDecumulationExpenseOverride={save}
          setDecumulationBudgetProfileId={vi.fn()}
          setDecumulationBudgetCol={vi.fn()}
          isEditable
        />,
      ),
    (save) => save.mock.calls[0]![0],
  ],
  [
    "a fund's monthly saving",
    (stored, save) =>
      void render(
        <FundMonthlySaving
          canEdit
          projection={projection(stored)}
          pool={buildSavingsPool(
            [
              {
                id: 1,
                isActive: true,
                allocationPercent: null,
                monthlyContribution: stored.toFixed(2),
              },
            ],
            10_000,
          )}
          onGoalUpdateMulti={save}
          onGoalUpdate={vi.fn()}
          rawGoal={rawGoal}
          onLockInAllocationPercent={undefined}
          lockInAllocationPercentPending={false}
          onRecalculateAllocation={undefined}
          recalculateAllocationPending={false}
        />,
      ),
    (save) =>
      (save.mock.calls[0]![1] as { monthlyContribution: string })
        .monthlyContribution,
  ],
  [
    "a fund's target",
    (stored, save) =>
      void render(
        <FundBalanceHeadline
          rawGoal={rawGoal}
          efundResult={null}
          savingsGoal={{ current: 0, target: stored }}
          canEdit
          onGoalUpdate={save}
          projection={projection(0)}
          transactions={[]}
        />,
      ),
    (save) => save.mock.calls[0]![2],
  ],
];

/** Opens the one dollar field showing 1,234.56, types `typed` when given, and leaves it. */
function openAndLeave(typed?: string) {
  fireEvent.click(screen.getByText(/^\$1,234\.56/));
  const input = screen.getByDisplayValue("1234.56");
  if (typed !== undefined)
    fireEvent.change(input, { target: { value: typed } });
  fireEvent.blur(input);
}

describe.each(FIELDS)("%s", (_name, show, sent) => {
  it("saves a typed 5000.50 as 5000.50", () => {
    const save = saveSpy();
    show(1234.56, save);
    openAndLeave("5000.50");
    expect(save).toHaveBeenCalledTimes(1);
    expect(Number(sent(save))).toBe(5000.5);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("opens a stored cent as stored, and leaving it saves nothing", () => {
    const save = saveSpy();
    show(1234.56, save);
    openAndLeave();
    expect(save).not.toHaveBeenCalled();
  });

  it("a typed negative saves nothing", () => {
    const save = saveSpy();
    show(1234.56, save);
    openAndLeave("-5");
    expect(save).not.toHaveBeenCalled();
  });

  it("refuses an amount finer than a cent with a message", () => {
    const save = saveSpy();
    show(1234.56, save);
    openAndLeave("5000.505");
    expect(save).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Enter at most 2 decimals.");
  });
});
