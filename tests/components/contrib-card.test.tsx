import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ContributionCard } from "@/components/contributions/contrib-card";
import type { RawContrib } from "@/components/paycheck/types";

// No query is registered: performanceAccounts.list has no data.
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

vi.mock("@/components/ui/inline-edit", () => ({
  InlineEdit: ({
    value,
    formatDisplay,
  }: {
    value: string;
    formatDisplay?: (v: string) => string;
  }) => (
    <span data-testid="inline-edit">
      {formatDisplay ? formatDisplay(value) : value}
    </span>
  ),
}));

vi.mock("@/components/ui/toggle", () => ({
  Toggle: ({
    isChecked,
    onChange,
    label,
    disabled,
  }: {
    isChecked: boolean;
    onChange: (v: boolean) => void;
    label: string;
    disabled?: boolean;
  }) => (
    <button
      role="switch"
      aria-checked={isChecked}
      disabled={disabled}
      onClick={() => onChange(!isChecked)}
    >
      {label}
    </button>
  ),
}));

vi.mock("@/components/ui/confirm-dialog", () => ({
  confirm: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/components/contributions/inline-account-type", () => ({
  InlineAccountType: ({ value }: { value: string }) => <span>{value}</span>,
}));

/** The cap pass's verdict on a 401(k) under its limit: its year's money, `moneyIn` of it in. */
const capOf = (annual: number, moneyIn = 0) => ({
  group: "401k",
  annual,
  cappedAnnual: annual,
  moneyIn,
  overBy: 0,
  limit: 23_000,
  maxEmployee: 23_000 - moneyIn,
  othersShare: 0,
  reason: null,
});

const baseContrib: RawContrib = {
  id: 1,
  jobId: 10,
  personId: 1,
  accountType: "401k",
  subType: null,
  label: null,
  trackedLabel: null,
  parentCategory: "Retirement",
  taxTreatment: "pre_tax",
  contributionMethod: "percent_of_salary",
  contributionValue: "5",
  employerMatchType: "none",
  employerMatchValue: null,
  employerMaxMatchPct: null,
  employerMatchTaxTreatment: "pre_tax",
  hsaCoverageType: null,
  ownership: "individual",
  autoMaximize: false,
  isActive: true,
  targetAnnual: null,
  allocationPriority: 0,
  notes: null,
  performanceAccountId: null,
  // The cap pass's room: 23% of $100,000 fills the $23,000 limit.
  cap: capOf(5_000),
  maxValue: 23,
  yearUnit: 1_000,
  othersInGroup: 0,
};

const defaultProps = {
  contrib: baseContrib,
  onUpdateContribution: vi.fn(),
  onToggleAutoMax: vi.fn(),
  onDeleteContribution: vi.fn(),
  _methodLabel: (m: string) => m,
  annualLimit: 23000,
  employerMatchAnnual: 0,
};

describe("ContribCard", () => {
  it("renders account type and tax treatment", () => {
    render(<ContributionCard {...defaultProps} />);
    expect(screen.getByText("401k")).toBeInTheDocument();
    expect(screen.getByText("Traditional")).toBeInTheDocument();
  });

  it("an ESPP shows its discount as a percent, but a dollar match in dollars", () => {
    const espp = (employerMatchType: string, employerMatchValue: string) => ({
      ...baseContrib,
      accountType: "brokerage" as const,
      subType: "espp",
      taxTreatment: "after_tax",
      employerMatchType,
      employerMatchValue,
    });
    const { unmount } = render(
      <ContributionCard
        {...defaultProps}
        contrib={espp("percent_of_contribution", "15")}
      />,
    );
    expect(screen.getByText("discount")).toBeInTheDocument();
    unmount();
    render(
      <ContributionCard
        {...defaultProps}
        contrib={espp("dollar_match", "1500")}
      />,
    );
    expect(screen.queryByText("discount")).toBeNull();
    expect(screen.getByText("Employer:")).toBeInTheDocument();
    expect(screen.getByText("$1,500.00/yr")).toBeInTheDocument();
  });

  it("shows the joint label when ownership is joint", () => {
    render(
      <ContributionCard
        {...defaultProps}
        contrib={{ ...baseContrib, ownership: "joint" }}
      />,
    );
    expect(screen.getByText("(Joint)")).toBeInTheDocument();
  });

  it("shows Auto-max toggle for IRS-limited categories", () => {
    render(<ContributionCard {...defaultProps} />);
    expect(screen.getByText("Auto-max")).toBeInTheDocument();
  });

  it("computes an auto-max preview for percent_of_salary contributions with remaining room", () => {
    // salary=100000, current 5% => $5,000/yr; the cap pass leaves 23%
    render(<ContributionCard {...defaultProps} />);
    expect(screen.getByText(/→ 23% of salary/)).toBeInTheDocument();
  });

  it("fires onToggleAutoMax with the computed target contribution value when enabled", () => {
    const onToggleAutoMax = vi.fn();
    render(
      <ContributionCard {...defaultProps} onToggleAutoMax={onToggleAutoMax} />,
    );
    fireEvent.click(screen.getByRole("switch", { name: "Auto-max" }));
    expect(onToggleAutoMax).toHaveBeenCalledWith(1, true, 23);
  });

  it("shows 'Already at max' when auto-max target equals current value", () => {
    render(
      <ContributionCard
        {...defaultProps}
        contrib={{ ...baseContrib, contributionValue: "23" }}
      />,
    );
    expect(
      screen.getByText("Already at max — no change needed"),
    ).toBeInTheDocument();
  });

  it("a limit the tax data lacks: says so, and names no limit amount", () => {
    render(
      <ContributionCard
        {...defaultProps}
        annualLimit={null}
        contrib={{
          ...baseContrib,
          autoMaximize: true,
          maxValue: undefined,
          cap: {
            group: "401k",
            annual: 5_000,
            cappedAnnual: 5_000,
            moneyIn: 0,
            overBy: 0,
            limit: null,
            maxEmployee: null,
            othersShare: 0,
            reason: "no-limit-data",
          },
        }}
      />,
    );
    expect(
      screen.getByText(
        "The year's tax data lacks this IRS limit, so the contribution isn't held to it. An admin can add the limit in Settings → Reference Data → IRS Limits.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Set to 5% of salary ($5,000 this year)"),
    ).toBeInTheDocument();
  });

  it("shows the enabled auto-max status message when autoMaximize is true", () => {
    render(
      <ContributionCard
        {...defaultProps}
        contrib={{ ...baseContrib, autoMaximize: true }}
      />,
    );
    expect(
      screen.getByText(
        "Set to 5% of salary ($5,000 this year toward $23,000 limit)",
      ),
    ).toBeInTheDocument();
  });

  it("hides the auto-maxed line for a job that has already ended this year", () => {
    render(
      <ContributionCard
        {...defaultProps}
        contrib={{
          ...baseContrib,
          autoMaximize: true,
          maxValue: undefined,
          yearUnit: 0,
        }}
      />,
    );
    expect(screen.getByText("Auto-max")).toBeInTheDocument();
    expect(screen.queryByText(/^Set to /)).not.toBeInTheDocument();
  });

  it("names a per-paycheck amount per paycheck, in the preview and once auto-maxed", () => {
    const perPaycheck = {
      ...baseContrib,
      contributionMethod: "fixed_per_period" as const,
      contributionValue: "500",
      cap: capOf(13_000),
      maxValue: 23000 / 26,
      yearUnit: 26,
    };
    const { unmount } = render(
      <ContributionCard {...defaultProps} contrib={perPaycheck} />,
    );
    expect(screen.getByText(/→ \$884\.61\/paycheck$/)).toBeInTheDocument();
    expect(screen.getByText(/^\$500(\.00)?\/paycheck \(/)).toBeInTheDocument();
    unmount();
    render(
      <ContributionCard
        {...defaultProps}
        contrib={{ ...perPaycheck, autoMaximize: true }}
      />,
    );
    expect(
      screen.getByText(
        /^Set to \$500(\.00)?\/paycheck \(\$13,000 this year toward \$23,000 limit\)$/,
      ),
    ).toBeInTheDocument();
  });

  it("sizes the preview at the cap pass's room, other rows on the limit counted", () => {
    // Another row puts $20,000 on the $23,000 limit: the pass leaves 3%.
    render(
      <ContributionCard
        {...defaultProps}
        contrib={{ ...baseContrib, maxValue: 3, othersInGroup: 20000 }}
      />,
    );
    expect(screen.getByText(/→ 3% of salary/)).toBeInTheDocument();
  });

  it("shows the money put in this year, not a whole year at the rate", () => {
    // $18,500 is in, and $60,000 of pay is left (a unit of $600): 5% brings $3,000 more. The
    // $4,500 of room is 7.5%, so 7% brings $4,200, $300 under the limit.
    render(
      <ContributionCard
        {...defaultProps}
        contrib={{
          ...baseContrib,
          cap: capOf(21_500, 18_500),
          maxValue: 7.5,
          yearUnit: 600,
        }}
      />,
    );
    expect(screen.getByText("5% ($21,500 this year)")).toBeInTheDocument();
    expect(
      screen.getByText("7% ($22,700 this year), $300 under the limit"),
    ).toBeInTheDocument();
  });

  it("calls onUpdateContrib when contribution value is changed via method dropdown", () => {
    const onUpdateContrib = vi.fn();
    render(
      <ContributionCard
        {...defaultProps}
        onUpdateContribution={onUpdateContrib}
      />,
    );
    fireEvent.change(screen.getByTitle("Change contribution method"), {
      target: { value: "fixed_annual" },
    });
    expect(onUpdateContrib).toHaveBeenCalledWith(
      1,
      "contributionMethod",
      "fixed_annual",
    );
  });

  it("calls onDeleteContrib after confirmation when delete button is clicked", async () => {
    const onDeleteContrib = vi.fn();
    render(
      <ContributionCard
        {...defaultProps}
        onDeleteContribution={onDeleteContrib}
      />,
    );
    fireEvent.click(screen.getByTitle("Delete contribution account"));
    await vi.waitFor(() => expect(onDeleteContrib).toHaveBeenCalledWith(1));
  });

  describe("Also taken from bonus checks", () => {
    const toggle = () =>
      screen.queryByRole("switch", { name: "Also taken from bonus checks" });

    it("shows for a payroll account and saves fromBonus", () => {
      const onUpdateContrib = vi.fn();
      render(
        <ContributionCard
          {...defaultProps}
          contrib={{ ...baseContrib, fromBonus: true }}
          onUpdateContribution={onUpdateContrib}
        />,
      );
      expect(toggle()).toHaveAttribute("aria-checked", "true");
      fireEvent.click(toggle()!);
      expect(onUpdateContrib).toHaveBeenCalledWith(1, "fromBonus", "false");
    });

    it("isn't offered for an account not paid through payroll", () => {
      render(
        <ContributionCard
          {...defaultProps}
          contrib={{ ...baseContrib, jobId: null, isPayrollDeducted: null }}
        />,
      );
      expect(toggle()).toBeNull();
    });

    it("is read-only without permission to edit profiles", () => {
      render(<ContributionCard {...defaultProps} contributionValueReadOnly />);
      expect(toggle()).toBeDisabled();
    });
  });
});
