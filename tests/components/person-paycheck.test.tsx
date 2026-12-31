import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { mutationCalls } from "./trpc-mock";
import { PersonPaycheck } from "@/components/paycheck/person-paycheck";
import { paidByView } from "@/lib/pure/household/income-by-view";
import type { PaycheckResult } from "@/lib/pure/paycheck/paycheck.types";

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

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ isInScenario: false }),
}));

vi.mock("@/components/paycheck/pay-stub", () => ({
  PayStub: () => <div data-testid="pay-stub">PayStub</div>,
}));

vi.mock("@/components/paycheck/annual-summary", () => ({
  AnnualSummary: () => <div data-testid="annual-summary">AnnualSummary</div>,
}));

vi.mock("@/components/paycheck/other-pay-section", () => ({
  OtherPaySection: () => <div data-testid="other-pay" />,
}));
vi.mock("@/components/paycheck/bonus-section", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/components/paycheck/bonus-section")
  >()),
  BonusSection: ({ bonusAccounts }: { bonusAccounts: { name: string }[] }) => (
    <div data-testid="bonus-section">
      {bonusAccounts.map((a) => a.name).join(", ")}
    </div>
  ),
}));

vi.mock("@/components/paycheck/tax-withholding-section", () => ({
  TaxWithholdingSection: () => (
    <div data-testid="tax-withholding-section">TaxWithholdingSection</div>
  ),
}));

vi.mock("@/components/contributions/contributions-section", () => ({
  ContributionsSection: () => (
    <div data-testid="contributions-section">ContributionsSection</div>
  ),
}));

vi.mock("@/components/paycheck/add-deduction-form", () => ({
  AddDeductionForm: () => (
    <div data-testid="add-deduction-form">AddDeductionForm</div>
  ),
}));

vi.mock("@/components/paycheck/ss-cap-indicator", () => ({
  SSCapIndicator: () => null,
}));

vi.mock("@/components/savings/extra-paycheck-rules-editor", () => ({
  ExtraPaycheckDestinationToggle: () => (
    <div data-testid="extra-paycheck-toggle">
      ExtraPaycheckDestinationToggle
    </div>
  ),
}));

const baseJob = {
  id: 1,
  employerName: "Acme Corp",
  title: "Software Engineer" as string | null,
  annualSalary: "120000",
  bonusPercent: "10",
  bonusMultiplier: "1",
  bonusOverride: null as string | null,
  bonusMonth: 3 as number | null,
  bonusDayOfMonth: 15 as number | null,
  payPeriod: "biweekly" as const,
  payWeek: "A",
  anchorPayDate: "2026-01-09" as string | null,
  firstCheckEarlyYear: null as number | null,
  firstCheckOnTimeYear: null as number | null,
  endDate: null,
  personId: 1,
  w4FilingStatus: "married",
  w4Box2cChecked: false,
  w4CreditsPerYear: 2_200 as number | undefined,
  additionalFedWithholding: 0,
  extraPaycheckRouting: null,
  startDate: "2020-01-01",
};

const basePaycheck: PaycheckResult = {
  gross: 4615.38,
  earnings: [],
  preTaxDeductions: [],
  federalTaxableGross: 4615.38,
  federalWithholding: 692.31,
  ficaWages: 4615.38, // no pre-tax deductions
  ficaSS: 286.15,
  ficaMedicare: 66.92,
  postTaxDeductions: [],
  netPay: 3200,
  bonusEstimate: {
    bonusGross: 12000,
    bonusNet: 9360,
    bonusFederalWithholding: 2640,
    bonusFica: 0,
    bonusContributions: 0,
    bonusFicaWages: 12000,
    bonusFederalTaxable: 12000,
    bonusLines: [],
  },
  bonusPeriod: null,
  extraPaycheckMonths: [],
  yearSchedule: [],
  periodsPerYear: 26,
  periodsElapsedYtd: 0,
  periodsBeforeStart: 0,
  bonusBeforeStart: false,
  bonusAfterEnd: false,
  bonusUndated: false,
  nextPayDate: "2026-01-09",
  payFrequencyLabel: "Biweekly",
  warnings: [],
};

const defaultProps = {
  person: { name: "Alice", id: 1 },
  job: baseJob,
  salary: 120000,
  paycheck: basePaycheck,
  paystubPaycheck: basePaycheck,
  resolvedBonusTerms: {
    bonusPercent: 0.1,
    bonusMultiplier: 1,
    monthsInBonusYear: 12,
    bonusOverride: null,
  },
  fullFormulaBonusEstimate: basePaycheck.bonusEstimate,
  ficaRates: null,
  mode: "projected" as const,
  years: paidByView([]),
  rawDeductions: [],
  rawContribs: [],
  bonusCheckAccounts: [],
  bonusDestination: "budget" as const,
  perContribData: [],
  contribExpanded: true,
  onToggleContrib: vi.fn(),
  interaction: {
    kind: "live" as const,
    handlers: {
      onUpdateJob: vi.fn(),
      onUpdateDeduction: vi.fn(),
      onUpdateContrib: vi.fn(),
    },
  },
};

describe("PersonPaycheck", () => {
  it("heads the card with the person, their salary, employer and title", () => {
    render(<PersonPaycheck {...defaultProps} />);
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("$120,000.00")).toBeInTheDocument();
    expect(screen.getByText("Software Engineer")).toBeInTheDocument();
    expect(screen.getByText("Acme Corp")).toBeInTheDocument();
  });

  it("shows the bonus right below the annual salary, the figure the card computes", () => {
    render(<PersonPaycheck {...defaultProps} />);
    const salaryCaption = screen.getByText("annual salary");
    const bonus = screen.getByText("$12,000.00 bonus");
    expect(salaryCaption.nextElementSibling).toBe(bonus);
  });

  it("shows no bonus in the header when the bonus is $0", () => {
    render(
      <PersonPaycheck
        {...defaultProps}
        paycheck={{
          ...basePaycheck,
          bonusEstimate: { ...basePaycheck.bonusEstimate, bonusGross: 0 },
        }}
      />,
    );
    expect(screen.getByText("annual salary")).toBeInTheDocument();
    expect(screen.queryByText(/ bonus$/)).toBeNull();
  });

  it("names two bonus accounts by their labels when the stub has their line before and after tax", () => {
    const line = (taxTreatment: "pre_tax" | "tax_free") => ({
      name: "401k",
      amount: 100,
      taxTreatment,
      ficaExempt: false,
    });
    const account = (id: number, trackedLabel: string | null) => ({
      id,
      jobId: 1,
      personId: 1,
      accountType: "401k" as const,
      subType: null,
      label: null,
      trackedLabel,
      parentCategory: "Retirement",
      taxTreatment: "pre_tax",
      contributionMethod: "percent_of_salary" as const,
      contributionValue: "5",
      employerMatchType: "none",
      employerMatchValue: null,
      employerMaxMatchPct: null,
      employerMatchTaxTreatment: "pre_tax",
      hsaCoverageType: null,
      ownership: "individual" as const,
      autoMaximize: false,
      isActive: true,
      targetAnnual: null,
      notes: null,
      performanceAccountId: id,
    });
    render(
      <PersonPaycheck
        {...defaultProps}
        paycheck={{
          ...basePaycheck,
          preTaxDeductions: [line("pre_tax")],
          postTaxDeductions: [line("tax_free")],
        }}
        rawContribs={[account(1, "Old"), account(2, "New"), account(3, null)]}
        bonusCheckAccounts={[1, 2, 3].map((id) => ({ id, amount: 50 }))}
      />,
    );
    const names = screen.getByTestId("bonus-section").textContent!.split(", ");
    expect(names[0]).toBe(`Old ${names[2]}`);
    expect(names[1]).toBe(`New ${names[2]}`);
  });

  // pay-schedule-info.tsx is retired (Stage B) — its 4 fields moved into
  // the Salary Profile entry editor (SalaryProfileManager).

  // The year's checks, worked by hand: paid every two weeks from Thursday January 1, 2026, that is
  // 27 to December 31; from Friday January 1, 2027, 2026 has 26, the last on December 18.
  describe("the note on an unusual number of checks", () => {
    beforeEach(() =>
      vi.useFakeTimers({
        toFake: ["Date"],
        now: new Date("2026-07-01T18:00:00Z"),
      }),
    );
    afterEach(() => vi.useRealTimers());

    const show = (job: Partial<typeof baseJob>, setupReadOnly = false) =>
      render(
        <PersonPaycheck
          {...defaultProps}
          setupReadOnly={setupReadOnly}
          paycheck={{ ...basePaycheck, periodsPerYear: 27 }}
          job={{ ...baseJob, ...job }}
        />,
      );
    const thursdays = { anchorPayDate: "2026-01-01" };

    it("says how many and from what, once, and picking 26 marks the check as early", () => {
      show(thursdays);
      expect(
        screen.getByText("27 paychecks in 2026, not the usual 26"),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Paydays run from Jan 1 to Dec 31, counted from your known payday, Jan 1, 2026.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Pick 26 if your January 1 check was paid in December 2025. Otherwise pick 27.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(/salary ÷ 26 each/)).toBeInTheDocument();
      expect(screen.queryByText(/checks this year/)).toBeNull();
      for (const name of ["26", "27"])
        expect(screen.getByRole("radio", { name })).not.toBeChecked();
      fireEvent.click(screen.getByRole("radio", { name: "26" }));
      expect(mutationCalls("jobs.setFirstCheckEarly")).toEqual([
        { id: 1, year: 2026, early: true },
      ]);
    });

    it("either answer takes the note away, for a viewer too, and the count joins the schedule line", () => {
      for (const answer of [
        { firstCheckEarlyYear: 2026 },
        { firstCheckOnTimeYear: 2026 },
      ])
        for (const viewer of [false, true]) {
          const { unmount } = show({ ...thursdays, ...answer }, viewer);
          expect(screen.queryByText(/^Paydays run from/)).toBeNull();
          expect(screen.queryByRole("radio", { name: "26" })).toBeNull();
          expect(screen.getByText(/27 checks this year/)).toBeInTheDocument();
          unmount();
        }
    });

    it("an answer for another January 1 leaves this one to answer", () => {
      show({ ...thursdays, firstCheckOnTimeYear: 2021 });
      expect(screen.getByRole("radio", { name: "26" })).not.toBeChecked();
    });

    it("asks the year before, and picking 27 marks the next January's check", () => {
      show({ anchorPayDate: "2027-01-01" });
      expect(
        screen.getByText("Your January 1, 2027 check may be paid in December"),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Pick 27 if your January 1, 2027 check is paid in December 2026. Otherwise pick 26.",
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("radio", { name: "26" }));
      expect(mutationCalls("jobs.setFirstCheckEarly").at(-1)).toEqual({
        id: 1,
        year: 2027,
        early: false,
      });
      fireEvent.click(screen.getByRole("radio", { name: "27" }));
      expect(mutationCalls("jobs.setFirstCheckEarly").at(-1)).toEqual({
        id: 1,
        year: 2027,
        early: true,
      });
    });

    it("shows a viewer the note without the picker", () => {
      show(
        { ...thursdays, anchorPayDate: null, startDate: "2020-01-09" },
        true,
      );
      expect(
        screen.getByText(
          "Paydays run from Jan 1 to Dec 31, counted from your start date. Set a known payday to be sure.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText("Paychecks in 2026")).toBeNull();
      expect(screen.queryByText(/^Pick 26/)).toBeNull();
    });

    it("says nothing for a job that started this year", () => {
      show({ ...thursdays, startDate: "2026-03-01" });
      expect(screen.queryByText(/paychecks in 2026/)).toBeNull();
      expect(screen.getByText(/27 checks this year/)).toBeInTheDocument();
    });
  });

  it("renders without title when job.title is null", () => {
    render(
      <PersonPaycheck {...defaultProps} job={{ ...baseJob, title: null }} />,
    );
    expect(screen.queryByText("Software Engineer")).toBeNull();
    expect(screen.getByText("Acme Corp")).toBeInTheDocument();
  });
});
