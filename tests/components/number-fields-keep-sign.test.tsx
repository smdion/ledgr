/**
 * The percent fields, and the number fields whose stored figure can be negative, keep a typed
 * minus sign: a typed "-5" saves -5 or is refused, never 5. No field left untouched saves.
 */
import { describe, it, expect, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { usePortfolioSync } from "@/app/(dashboard)/portfolio/use-portfolio-sync";
import { BonusTerms } from "@/components/paycheck/bonus-section";
import { DeductionRow } from "@/components/paycheck/deduction-row";
import { RaiseAndRateSection } from "@/components/retirement/sections/raise-and-rate";
import { salaryEntryEdit } from "@/lib/db/shapes/salary-entry-edit";
import { toast } from "@/lib/hooks/use-toast";
import { usePortfolioSnapshotMutations } from "@/components/portfolio/use-portfolio-snapshot-mutations";
import { mutationCalls, setQuery } from "./trpc-mock";
import { InlineEdit } from "@/components/ui/inline-edit";
import { PercentChip } from "@/components/retirement/sections/percent-chip";
import { IncomeSection } from "@/components/retirement/sections/income";
import { FiRateSection } from "@/components/retirement/sections/fi-rate";
import { ContributionCard } from "@/components/contributions/contrib-card";
import type { RawContrib } from "@/components/paycheck/types";
import {
  makePersonSettings,
  makeSettings,
} from "./fixtures/retirement-settings";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
vi.mock("@/lib/hooks/use-toast", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const saveSpy = () => vi.fn<(...sent: unknown[]) => void>();
type Save = ReturnType<typeof saveSpy>;

const income = (
  rate: string,
  save: Save,
  perPerson: boolean,
): React.ReactElement => (
  <IncomeSection
    settings={makeSettings({ salaryAnnualIncrease: rate })}
    perPersonSettings={
      perPerson
        ? [
            makePersonSettings({ salaryAnnualIncrease: rate }),
            makePersonSettings({ personId: 2, name: "Blair" }),
          ]
        : null
    }
    combinedSalary={100_000}
    upsertSettings={{ mutate: vi.fn() }}
    isEditable
    handleSettingPercentUpdate={save}
    handlePerPersonRaiseRate={save}
    contributionProfiles={[]}
    contributionProfileId={null}
    setContributionProfileId={vi.fn()}
    salaryProfiles={[]}
    salaryProfileId={null}
    setSalaryProfileId={vi.fn()}
  />
);

const contribution = (save: Save, over: Partial<RawContrib> = {}) => {
  const contrib: RawContrib = {
    id: 1,
    jobId: 10,
    personId: 1,
    accountType: "401k",
    subType: null,
    label: null,
    parentCategory: "Retirement",
    taxTreatment: "pre_tax",
    contributionMethod: "percent_of_salary",
    contributionValue: "15",
    employerMatchType: "percent_of_contribution",
    employerMatchValue: null,
    employerMatchRate: "0.5",
    employerMaxMatchPct: "0.06",
    employerMatchTaxTreatment: "pre_tax",
    hsaCoverageType: null,
    ownership: "individual",
    autoMaximize: false,
    isActive: true,
    targetAnnual: null,
    allocationPriority: 0,
    notes: null,
    performanceAccountId: null,
    ...over,
  };
  return (
    <ContributionCard
      contrib={contrib}
      onUpdateContribution={save}
      onToggleAutoMax={vi.fn()}
      onDeleteContribution={vi.fn()}
      _methodLabel={(m: string) => m}
      salary={100_000}
      periodsPerYear={26}
      annualLimit={23_000}
      siblingAnnualContributions={0}
      employerMatchAnnual={0}
    />
  );
};

/** Opens the field showing `shown`, types `typed` when given, and leaves it. */
function openAndLeave(shown: string, typed?: string) {
  fireEvent.click(screen.getAllByText(shown)[0]!);
  const input = screen.getByRole("spinbutton");
  if (typed !== undefined)
    fireEvent.change(input, { target: { value: typed } });
  fireEvent.blur(input);
}

const PERCENT_FIELDS: [string, (rate: string, save: Save) => void][] = [
  [
    "Inflation chip",
    (rate, save) => {
      render(
        <PercentChip
          chipCls=""
          labelCls=""
          label="Inflation"
          field="annualInflation"
          settings={makeSettings({ annualInflation: rate })}
          upsertSettings={{ mutate: save }}
          editable
        />,
      );
    },
  ],
  [
    "Pre-Retirement Raise, one person",
    (rate, save) => void render(income(rate, save, false)),
  ],
  [
    "Pre-Retirement Raise, per person",
    (rate, save) => void render(income(rate, save, true)),
  ],
];

describe.each(PERCENT_FIELDS)("%s", (_name, show) => {
  it.each([
    ["-0.01", "-1.00%"],
    ["0", "0.00%"],
    ["0.0225", "2.25%"],
  ])("a saved %s opens and leaves with nothing saved", (saved, shown) => {
    const save = saveSpy();
    show(saved, save);
    openAndLeave(shown);
    expect(save).not.toHaveBeenCalled();
  });

  it("a typed negative rate saves negative", () => {
    const save = saveSpy();
    show("0.0225", save);
    openAndLeave("2.25%", "-1.5");
    expect(save).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(save.mock.calls[0])).toMatch(/"-1\.5"|"-0\.015"/);
  });
});

it.each([false, true])(
  "a salary raise below -100%% is refused (per person: %s)",
  (perPerson) => {
    const save = saveSpy();
    render(income("0.0225", save, perPerson));
    openAndLeave("2.25%", "-150");
    expect(save).not.toHaveBeenCalled();
  },
);

describe("a field with no negative value", () => {
  it("the FI rate refuses a typed -5", () => {
    const setFiRate = vi.fn();
    render(
      <FiRateSection
        fiRate={{ rate: 0.04, isDefault: false }}
        fiSpending="todays_budget"
        setFiRate={setFiRate}
        isEditable
      />,
    );
    openAndLeave("4.00%", "-5");
    expect(setFiRate).not.toHaveBeenCalled();
  });

  it("the Initial Withdrawal Rate refuses a typed -5, and saves 0", () => {
    const save = saveSpy();
    render(
      <RaiseAndRateSection
        settings={makeSettings()}
        upsertSettings={{ mutate: save }}
        isEditable
      />,
    );
    openAndLeave("4.00%", "-5");
    expect(save).not.toHaveBeenCalled();
    openAndLeave("4.00%", "0");
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ withdrawalRate: "0" }),
    );
  });

  it("a deduction refuses a typed -5", () => {
    const save = saveSpy();
    render(
      <DeductionRow
        row={{
          type: "real",
          name: "STD",
          amount: 30,
          raw: {
            id: 4,
            jobId: 1,
            deductionName: "STD",
            amountPerPeriod: "30",
            isPretax: true,
            ficaExempt: true,
          },
        }}
        onUpdateDeduction={save}
      />,
    );
    openAndLeave("-$30.00", "-5");
    expect(save).not.toHaveBeenCalled();
  });

  it("the Bonus % sends a typed -5 as -5%, which the salary entry refuses", () => {
    const save = saveSpy();
    render(
      <BonusTerms
        terms={{ bonusPercent: 0.1, bonusMultiplier: 1, bonusOverride: null }}
        bonusMonth={null}
        bonusDayOfMonth={null}
        bonusDestination="budget"
        onUpdateJob={save}
        editable
        showAll={false}
      />,
    );
    openAndLeave("10.0%", "-5");
    expect(save).toHaveBeenCalledWith("bonusPercent", "-0.05");
    expect(salaryEntryEdit("bonusPercent", "-0.05")).toBeNull();
  });

  it("a snapshot balance refuses a typed -5 with a message", async () => {
    setQuery("sync.getSyncStatus", undefined);
    const { result } = renderHook(() => {
      const { updateAccountBalance, resyncPush } =
        usePortfolioSnapshotMutations();
      return usePortfolioSync(updateAccountBalance, resyncPush);
    });
    await act(() => result.current.handleBalanceEdit(1, 2, "2026-01-01", "-5"));
    expect(mutationCalls("netWorth.portfolioSnapshots.updateAccount")).toEqual(
      [],
    );
    expect(toast.error).toHaveBeenCalledWith("Enter a valid balance.");
  });
});

describe("a contribution", () => {
  it("a stored negative amount opens and leaves with nothing saved", () => {
    const save = saveSpy();
    render(
      contribution(save, {
        contributionMethod: "fixed_per_period",
        contributionValue: "-50",
      }),
    );
    fireEvent.click(screen.getAllByText(/50\.00/)[0]!);
    fireEvent.blur(screen.getByDisplayValue("-50"));
    expect(save).not.toHaveBeenCalled();
  });

  it("a typed negative contribution saves nothing", () => {
    const save = saveSpy();
    render(contribution(save));
    openAndLeave("15%", "-5");
    expect(save).not.toHaveBeenCalled();
  });

  it("a typed negative match is sent as typed, for the save to refuse", () => {
    const save = saveSpy();
    render(contribution(save));
    openAndLeave("50%", "-5");
    expect(save).toHaveBeenCalledWith(1, "employerMatchValue", "-5");
  });
});

describe("InlineEdit", () => {
  it("a field left untouched saves nothing, whatever its parse makes of the value", () => {
    const onSave = vi.fn();
    const { container } = render(
      <InlineEdit
        value="-3"
        onSave={onSave}
        parseInput={(v) => v.replace("-", "")}
      />,
    );
    fireEvent.click(within(container).getByRole("button"));
    fireEvent.blur(within(container).getByRole("textbox"));
    expect(onSave).not.toHaveBeenCalled();
  });
});
