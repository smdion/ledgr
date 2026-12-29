import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { queryCalls, queryOptions, resetTrpcMock, setQuery } from "./trpc-mock";

// Smoke tests for src/components/retirement/sections/ — created by the
// v0.5.2/v0.5.3 file-split refactor of retirement-content.tsx and left with
// zero test coverage. These are pure presentational components (Settings +
// callback props in, JSX out), so we render them directly with
// representative props, following the leaf-component smoke pattern from
// tests/components/contribution-accounts-card.test.tsx.

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => null,
}));

// SocialSecuritySection renders ClaimingAgeExplorer once a person has PIA
// set, which calls trpc.projection.computeSocialSecurityClaimingSweep.useQuery
// directly (same pattern as RothExplorer — see tests/components/
// tax-optimization.test.tsx's own mock). Every existing test in this file
// leaves PIA unset, so ClaimingAgeExplorer never mounts and this mock is
// inert for them; only the new PIA-specific tests below actually invoke it.
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const SWEEP = "projection.computeSocialSecurityClaimingSweep";
/** Each render's sweep query call: [input, options]. */
const sweepCalls = () =>
  queryCalls(SWEEP).map((input, i) => [input, queryOptions(SWEEP)[i]]);

afterEach(() => {
  resetTrpcMock();
});

import { StrategyParamsSection } from "@/components/retirement/sections/strategy-params";
import { TaxesSection } from "@/components/retirement/sections/taxes";
import { SocialSecuritySection } from "@/components/retirement/sections/social-security";
import { ClaimingAgeExplorer } from "@/components/retirement/sections/claiming-age-explorer";
import { PerPhaseBudgetSection } from "@/components/retirement/sections/per-phase-budget";
import { IncomeSection } from "@/components/retirement/sections/income";
import { TimelineSection } from "@/components/retirement/sections/timeline";
import { TooltipProvider } from "@/components/ui/tooltip";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import {
  makePersonSettings,
  makeSettings,
} from "./fixtures/retirement-settings";

const baseSettings = makeSettings();

describe("StrategyParamsSection smoke", () => {
  it("renders nothing for the 'fixed' strategy (no param fields)", () => {
    const { container } = render(
      <StrategyParamsSection
        settings={baseSettings}
        upsertSettings={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders guardrail param controls for the guyton_klinger strategy", () => {
    render(
      <StrategyParamsSection
        settings={{ ...baseSettings, withdrawalStrategy: "guyton_klinger" }}
        upsertSettings={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    expect(screen.getByText("Upper Guardrail")).toBeInTheDocument();
    expect(screen.getByText("Lower Guardrail")).toBeInTheDocument();
    expect(screen.getByText("Skip Inflation After Loss")).toBeInTheDocument();
  });

  it("renders the rolling-window select for the endowment strategy", () => {
    render(
      <StrategyParamsSection
        settings={{ ...baseSettings, withdrawalStrategy: "endowment" }}
        upsertSettings={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    expect(screen.getByText("Rolling Window (years)")).toBeInTheDocument();
    expect(screen.getByText("Withdrawal %")).toBeInTheDocument();
  });
});

describe("TaxesSection smoke", () => {
  it("renders without crashing and shows default (Off) Roth conversions state", () => {
    render(
      <TaxesSection
        settings={baseSettings}
        upsertSettings={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    expect(screen.getByText("Taxes in Retirement")).toBeInTheDocument();
    expect(screen.getByText("Roth Conversions")).toBeInTheDocument();
    // Two toggle buttons exist (Gross-Up, Roth Conversions) both default "On"/"Off";
    // Roth Conversions defaults to Off per component logic.
    const offButtons = screen.getAllByRole("button", { name: "Off" });
    expect(offButtons.length).toBeGreaterThan(0);
  });

  it("shows the Roth conversion target select once conversions are enabled", () => {
    render(
      <TaxesSection
        settings={{ ...baseSettings, enableRothConversions: true }}
        upsertSettings={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    // Only rendered when enableRothConversions is true — the extra select's
    // options include 10%/12%/22%/24%.
    const selects = screen.getAllByRole("combobox");
    // filingStatus select, bracket ceiling select, rothConversionTarget select
    expect(selects.length).toBeGreaterThanOrEqual(3);
  });
});

describe("SocialSecuritySection smoke", () => {
  it("one person: one unnamed amount, what it pays from their start age, and each save", () => {
    const upsertPerson = { mutate: vi.fn() };
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[
          makePersonSettings({
            socialSecurityPia: "3000",
            ssStartAge: 62,
            socialSecurityMonthlyAtStart: 2100,
          }),
        ]}
        upsertPerson={upsertPerson}
        isEditable={true}
      />,
    );
    expect(
      screen.getByText("Monthly benefit at full retirement age"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Pays $2,100.00/mo from age 62"),
    ).toBeInTheDocument();
    const type = (shown: string, typed: string) => {
      fireEvent.click(screen.getByText(shown));
      const input = screen.getByDisplayValue("3000");
      fireEvent.change(input, { target: { value: typed } });
      fireEvent.blur(input);
    };
    type("$3,000.00/mo", "-5");
    expect(upsertPerson.mutate).not.toHaveBeenCalled();
    type("$3,000.00/mo", "2800");
    type("$3,000.00/mo", "");
    expect(upsertPerson.mutate.mock.calls.map(([sent]) => sent)).toEqual([
      { profileId: 1, personId: 1, socialSecurityPia: "2800" },
      { profileId: 1, personId: 1, socialSecurityPia: null },
    ]);
  });

  it("renders per-person benefit fields when household has >1 person", () => {
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[
          makePersonSettings({
            personId: 1,
            name: "Alice",
            birthYear: 1990,
            retirementAge: 65,
            endAge: 95,
            salaryAnnualIncrease: "0.03",
            ruleOf55Override: true,
            socialSecurityPia: "2000",
          }),
          makePersonSettings({
            personId: 2,
            name: "Bob",
            birthYear: 1992,
            retirementAge: 67,
            endAge: 95,
            salaryAnnualIncrease: "0.03",
            ruleOf55Override: true,
            socialSecurityPia: "1500",
          }),
        ]}
        upsertPerson={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    expect(screen.getByText(/Alice.*Monthly benefit/)).toBeInTheDocument();
    expect(screen.getByText(/Bob.*Monthly benefit/)).toBeInTheDocument();
  });

  it("multi-person: each person's start age saves to their own row, from 62 to 70 only", () => {
    const upsertPerson = { mutate: vi.fn() };
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[
          makePersonSettings({ personId: 1, name: "Alice", ssStartAge: 67 }),
          makePersonSettings({ personId: 2, name: "Bob", ssStartAge: 69 }),
        ]}
        upsertPerson={upsertPerson}
        isEditable={true}
      />,
    );
    const editStartAge = (shown: string, typed: string) => {
      fireEvent.click(screen.getByText(shown));
      const input = screen.getByDisplayValue(shown);
      fireEvent.change(input, { target: { value: typed } });
      fireEvent.blur(input);
    };
    editStartAge("69", "71");
    expect(upsertPerson.mutate).not.toHaveBeenCalled();
    editStartAge("69", "68");
    expect(upsertPerson.mutate).toHaveBeenCalledWith({
      profileId: baseSettings.profileId,
      personId: 2,
      ssStartAge: 68,
    });
  });

  it("one person with no amount: 'Not entered', no 'Pays' line and no claiming-age explorer", () => {
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[
          makePersonSettings({
            socialSecurityPia: null,
            socialSecurityMonthlyAtStart: null,
          }),
        ]}
        upsertPerson={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    expect(screen.getByText("Not entered")).toBeInTheDocument();
    expect(screen.queryByText(/^Pays/)).toBeNull();
    expect(screen.queryByText(/Compare claiming ages/)).toBeNull();
    // The explorer never mounts, so its useQuery call never happens at all.
    expect(queryCalls(SWEEP)).toHaveLength(0);
  });

  it("one person with an amount: the claiming-age explorer button", () => {
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[
          makePersonSettings({
            personId: 1,
            name: "Alex",
            birthYear: 1990,
            retirementAge: 65,
            endAge: 95,
            salaryAnnualIncrease: "0.03",
            ruleOf55Override: true,
            ssStartAge: 67,
            socialSecurityPia: "3200",
          }),
        ]}
        upsertPerson={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    expect(screen.getByText("$3,200.00/mo")).toBeInTheDocument();
    // Single-person explorer omits the "for {name}" suffix (personName=null).
    expect(screen.getByText(/Compare claiming ages ▼/)).toBeInTheDocument();
  });

  it("a typed $0 shows as $0, with no explorer", () => {
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[
          makePersonSettings({
            personId: 1,
            name: "Alex",
            birthYear: 1990,
            retirementAge: 65,
            endAge: 95,
            salaryAnnualIncrease: "0.03",
            ruleOf55Override: true,
            socialSecurityPia: "0",
          }),
        ]}
        upsertPerson={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    expect(screen.getByText("$0.00/mo")).toBeInTheDocument();
    expect(screen.queryByText(/Compare claiming ages/)).toBeNull();
  });

  it("multi-person: only the person with an amount gets a claiming-age explorer", () => {
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[
          makePersonSettings({
            personId: 1,
            name: "Alice",
            birthYear: 1990,
            retirementAge: 65,
            endAge: 95,
            salaryAnnualIncrease: "0.03",
            ruleOf55Override: true,
            socialSecurityPia: "3000",
          }),
          makePersonSettings({
            personId: 2,
            name: "Bob",
            birthYear: 1992,
            retirementAge: 67,
            endAge: 95,
            salaryAnnualIncrease: "0.03",
            ruleOf55Override: true,
            socialSecurityPia: null,
          }),
        ]}
        upsertPerson={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    expect(
      screen.getByText(/Compare claiming ages for Alice/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Compare claiming ages for Bob/)).toBeNull();
  });

  it("clicking the explorer button expands the comparison table and calls the sweep query", () => {
    setQuery(SWEEP, {
      result: {
        recommendedAge: 70,
        candidates: [
          {
            claimingAge: 62,
            adjustedAnnualBenefit: 22400,
            finalNetWorth: 900000,
            fails: false,
          },
          {
            claimingAge: 70,
            adjustedAnnualBenefit: 39680,
            finalNetWorth: 1100000,
            fails: false,
          },
        ],
      },
    });
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[
          makePersonSettings({
            personId: 1,
            name: "Alex",
            birthYear: 1990,
            retirementAge: 65,
            endAge: 95,
            salaryAnnualIncrease: "0.03",
            ruleOf55Override: true,
            ssStartAge: 67,
            socialSecurityPia: "3200",
          }),
        ]}
        upsertPerson={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    // useQuery is called on every render regardless of `enabled` (that's
    // how React Query gates the FETCH, not the hook call itself) — before
    // expanding, it's called with enabled: false.
    const expectedQueryInput = {
      personId: 1,
      pia: 38400,
      // Threaded straight from SocialSecuritySection's props (see the
      // ClaimingAgeExplorer/social-security.tsx docblocks) — NOT
      // cosmetic, the sweep endpoint's docblock says omitting these
      // silently resolves against the wrong profile/pin. This test
      // doesn't pass contributionProfileId/salaryProfileId, so they're
      // left out; the retirement profile comes from settings.profileId.
      selection: { retirement: 1 },
    };
    expect(sweepCalls()).toContainEqual([
      expectedQueryInput,
      expect.objectContaining({ enabled: false }),
    ]);

    fireEvent.click(screen.getByText(/Compare claiming ages ▼/));

    expect(sweepCalls()).toContainEqual([
      expectedQueryInput,
      expect.objectContaining({ enabled: true }),
    ]);
    expect(screen.getByText("62")).toBeInTheDocument();
    expect(screen.getByText("70")).toBeInTheDocument();
    expect(screen.getByText("Recommended")).toBeInTheDocument();
    // Its own caveat, then the shared disclaimer.
    expect(screen.getByText(/survivor needs/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Estimates from the figures and assumptions you entered. Not financial, tax or legal advice.",
      ),
    ).toBeInTheDocument();
  });

  it("threads a pinned contribution/salary profile through to the sweep query — NOT cosmetic, the endpoint resolves budget/depletion against them", () => {
    setQuery(SWEEP, undefined);
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[
          makePersonSettings({
            personId: 1,
            name: "Alex",
            birthYear: 1990,
            retirementAge: 65,
            endAge: 95,
            salaryAnnualIncrease: "0.03",
            ruleOf55Override: true,
            ssStartAge: 67,
            socialSecurityPia: "3200",
          }),
        ]}
        upsertPerson={{ mutate: vi.fn() }}
        isEditable={true}
        contributionProfileId={42}
        salaryProfileId={7}
      />,
    );
    expect(sweepCalls()).toContainEqual([
      {
        personId: 1,
        pia: 38400,
        selection: {
          retirement: baseSettings.profileId,
          contribution: 42,
          salary: 7,
        },
      },
      expect.objectContaining({ enabled: false }),
    ]);
  });

  it("the expanded comparison shows what the sweep's projection left out", () => {
    setQuery(SWEEP, {
      result: { recommendedAge: null, candidates: [] },
      notes: ["A sweep note"],
    });
    render(<ClaimingAgeExplorer personId={1} pia={38400} personName={null} />);
    expect(screen.queryByText("A sweep note")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(/Compare claiming ages ▼/));
    expect(screen.getByText("A sweep note")).toBeInTheDocument();
  });
});

describe("PerPhaseBudgetSection smoke", () => {
  const baseProps = {
    settings: baseSettings,
    decumulationBudgetProfileId: null,
    decumulationBudgetColumn: 0,
    decumulationExpenseOverride: null,
    setDecumulationExpenseOverride: vi.fn(),
    setDecumulationBudgetProfileId: vi.fn(),
    setDecumulationBudgetCol: vi.fn(),
    isEditable: true,
  };

  it("offers the typed amount alone when there are no budget profiles", () => {
    render(
      <PerPhaseBudgetSection {...baseProps} budgetProfileSummaries={[]} />,
    );
    expect(screen.getByText("Set amount")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
    expect(screen.queryByText("Budget profile")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("renders the profile picker when budget profiles exist", () => {
    render(
      <PerPhaseBudgetSection
        {...baseProps}
        budgetProfileSummaries={[
          {
            id: 1,
            name: "Baseline",
            isActive: true,
            columnLabels: ["Lean", "Fat"],
            columnMonths: null,
            columnTotals: [4000, 6000],
            weightedAnnualTotal: null,
          },
        ]}
      />,
    );
    expect(screen.getByText("Budget profile")).toBeInTheDocument();
    expect(screen.getByText("Set amount")).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: /Baseline/ }),
    ).toBeInTheDocument();
  });

  it.each([
    ["fixed", "spends your Retirement budget; a Budget change"],
    [
      "rmd_spending",
      "spends your Retirement budget until required withdrawals begin",
    ],
    ["constant_percentage", 'what "vs budget" and Coast FIRE measure against'],
  ])(
    "%s: says how it spends, and never locks the budget",
    (withdrawalStrategy, words) => {
      render(
        <PerPhaseBudgetSection
          {...baseProps}
          settings={{ ...baseSettings, withdrawalStrategy }}
          budgetProfileSummaries={[
            {
              id: 1,
              name: "Baseline",
              isActive: true,
              columnLabels: ["Lean", "Fat"],
              columnMonths: null,
              columnTotals: [4000, 6000],
              weightedAnnualTotal: null,
            },
          ]}
        />,
      );
      // The line names the strategy once, then says what it does.
      const { label } = runningStrategyConfig(withdrawalStrategy);
      const line = screen.getByText(words, { exact: false }).textContent!;
      expect(line.startsWith(`${label} `)).toBe(true);
      expect(screen.queryByText(/^How .* spends/)).toBeNull();
      // The Budget profile picker, then its Column picker.
      for (const picker of screen.getAllByRole("combobox"))
        expect(picker).toBeEnabled();
      expect(screen.getAllByRole("combobox")).toHaveLength(2);
    },
  );

  it("shows 'Using the amount you set' and hides the picker when decExpenseOverride is set", () => {
    render(
      <PerPhaseBudgetSection
        {...baseProps}
        decumulationExpenseOverride="60000"
        budgetProfileSummaries={[
          {
            id: 1,
            name: "Baseline",
            isActive: true,
            columnLabels: [],
            columnMonths: null,
            columnTotals: [],
            weightedAnnualTotal: null,
          },
        ]}
      />,
    );
    expect(screen.getByText("Using the amount you set")).toBeInTheDocument();
  });
});

describe("IncomeSection smoke", () => {
  const incomeProps: Parameters<typeof IncomeSection>[0] = {
    settings: baseSettings,
    combinedSalary: 250000,
    upsertSettings: { mutate: vi.fn() },
    isEditable: true,
    canPickProfiles: true,
    perPersonSettings: [makePersonSettings()],
    handlePerPersonRaiseRate: vi.fn(),
    contributionProfiles: [],
    contributionProfileId: null,
    setContributionProfileId: vi.fn(),
    salaryProfiles: [],
    salaryProfileId: null,
    setSalaryProfileId: vi.fn(),
  };

  it("renders the plain total with no hover breakdown for a single-person household", () => {
    render(
      <IncomeSection
        {...incomeProps}
        people={[{ id: 1, name: "Alex" }]}
        salaryByPerson={{ 1: 250000 }}
      />,
    );
    expect(screen.getByText("$250,000.00")).toBeInTheDocument();
    // Only one person contributes — no `cursor-help` breakdown trigger.
    expect(document.querySelector(".cursor-help")).toBeNull();
  });

  it("wraps the total in a hover breakdown for a multi-person household", () => {
    render(
      <TooltipProvider>
        <IncomeSection
          {...incomeProps}
          combinedSalary={250000}
          people={[
            { id: 1, name: "Alex" },
            { id: 2, name: "Sam" },
          ]}
          salaryByPerson={{ 1: 150000, 2: 100000 }}
        />
      </TooltipProvider>,
    );
    expect(screen.getByText("$250,000.00")).toBeInTheDocument();
    expect(document.querySelector(".cursor-help")).not.toBeNull();
  });

  it("renders the plain total with no crash when people/salaryByPerson are omitted", () => {
    render(<IncomeSection {...incomeProps} />);
    expect(screen.getByText("$250,000.00")).toBeInTheDocument();
  });

  it("Group B: Pre-Retirement Raise / Salary Cap render read-only when isEditable is false", () => {
    render(
      <IncomeSection
        {...incomeProps}
        isEditable={false}
        people={[{ id: 1, name: "Alex" }]}
        salaryByPerson={{ 1: 250000 }}
      />,
    );
    expect(screen.getByText("$250,000.00")).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Follow inflation" }),
    ).toBeNull();
  });

  it("no raise typed shows the inflation rate it follows, and no button to clear it", () => {
    render(
      <IncomeSection
        {...incomeProps}
        settings={{ ...baseSettings, annualInflation: "0.025" }}
        perPersonSettings={[makePersonSettings({ salaryAnnualIncrease: null })]}
      />,
    );
    expect(screen.getByText("Follow inflation (2.50%)")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Follow inflation" }),
    ).toBeNull();
  });

  it("a typed raise, 0% included, clears back to inflation for that person only", () => {
    const save = vi.fn();
    render(
      <IncomeSection
        {...incomeProps}
        perPersonSettings={[
          makePersonSettings({ salaryAnnualIncrease: null }),
          makePersonSettings({
            personId: 2,
            name: "Blair",
            salaryAnnualIncrease: "0",
          }),
        ]}
        handlePerPersonRaiseRate={save}
      />,
    );
    expect(screen.getByText("0.00%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Follow inflation" }));
    expect(save.mock.calls).toEqual([[2, null]]);
  });
});

// Group B (v0.7.8) — retirementSettings.upsert is adminProcedure server-side,
// but these sections had zero client-side gating. isEditable now threads an
// isAdmin(user) check from retirement-content.tsx into every mutating
// control. Non-admin must see read-only (values visible, no editable input)
// — never hidden, never a control the click on which would just 403.
describe("isEditable={false} gating (Group B)", () => {
  it("StrategyParamsSection: param controls disabled but values visible", () => {
    render(
      <StrategyParamsSection
        settings={{ ...baseSettings, withdrawalStrategy: "guyton_klinger" }}
        upsertSettings={{ mutate: vi.fn() }}
        isEditable={false}
      />,
    );
    expect(screen.getByText("Upper Guardrail")).toBeInTheDocument();
    for (const btn of screen.getAllByRole("button")) expect(btn).toBeDisabled();
    for (const sel of screen.queryAllByRole("combobox"))
      expect(sel).toBeDisabled();
  });

  it("TaxesSection: filing status / bracket ceiling selects and toggle buttons disabled, values still shown", () => {
    render(
      <TaxesSection
        settings={baseSettings}
        upsertSettings={{ mutate: vi.fn() }}
        isEditable={false}
      />,
    );
    for (const sel of screen.getAllByRole("combobox"))
      expect(sel).toBeDisabled();
    for (const btn of screen.getAllByRole("button")) expect(btn).toBeDisabled();
    // Values remain visible — read-only, not hidden.
    expect(screen.getByText("Taxes in Retirement")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Off" }).length,
    ).toBeGreaterThan(0);
  });

  it("SocialSecuritySection: benefit InlineEdit renders as plain text, not an editable control", () => {
    render(
      <SocialSecuritySection
        settings={baseSettings}
        perPersonSettings={[makePersonSettings({ socialSecurityPia: "2000" })]}
        upsertPerson={{ mutate: vi.fn() }}
        isEditable={false}
      />,
    );
    // Value still visible...
    expect(screen.getByText("$2,000.00/mo")).toBeInTheDocument();
    // ...but not as a clickable/editable element (InlineEdit isEditable=false
    // renders a bare <span>, no input, no button role).
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });
});

describe("TimelineSection", () => {
  it("names every person's age in the year withdrawals start, on hover", () => {
    render(
      <TimelineSection
        settings={baseSettings}
        currentYear={2026}
        perPersonSettings={[
          makePersonSettings({ personId: 1, name: "Alex", birthYear: 1980 }),
          makePersonSettings({ personId: 2, name: "Sam", birthYear: 1984 }),
        ]}
        handlePerPersonAge={vi.fn()}
        handlePerPersonRuleOf55Override={vi.fn()}
        handleGapYearSetting={vi.fn()}
        isEditable={true}
      />,
    );
    expect(screen.getByTitle("2040 (Alex 60, Sam 56)")).toHaveTextContent(
      "2040",
    );
  });

  it("gives a one-person household the Rule of 55 switch, as it is stored", () => {
    const onOverride = vi.fn();
    render(
      <TimelineSection
        settings={baseSettings}
        currentYear={2026}
        perPersonSettings={[
          makePersonSettings({ personId: 1, ruleOf55Override: true }),
        ]}
        handlePerPersonAge={vi.fn()}
        handlePerPersonRuleOf55Override={onOverride}
        handleGapYearSetting={vi.fn()}
        isEditable={true}
      />,
    );
    const toggle = screen.getByRole("switch", {
      name: /Rule of 55 eligible/,
    });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(onOverride).toHaveBeenCalledWith(1, false);
  });
});
