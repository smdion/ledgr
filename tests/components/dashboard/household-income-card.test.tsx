/**
 * Household Income card + its taxes line read household annual income:
 * the resolved bonus everywhere (the set bonus when there is one), the
 * formula shown beside it when they differ, and the household tax in the
 * projected and year-end views. Mocked at the trpc + primitive-hook layer,
 * like dashboard-living-costs-card.test.tsx.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp, type AppUser } from "../../helpers/render-with-app";

let viewMode = "projected";
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ activeScenario: null, viewMode }),
}));
vi.mock("@/lib/hooks/use-persisted-setting", () => ({
  usePersistedSetting: (_key: string, defaultValue: unknown) => [
    defaultValue,
    vi.fn(),
  ],
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

let user: AppUser = { role: "viewer" };

// One person, monthly pay. Salary $60,000; a SET bonus of $6,000 while the
// formula would give $9,000.
const bonusEstimate = (gross: number, net: number) => ({
  bonusGross: gross,
  bonusNet: net,
  bonusFederalWithholding: 0,
  bonusFica: 0,
  bonusContributions: 0,
  bonusFicaWages: gross,
});
/** Cash pay and take-home, the bonus in both. */
const income = (
  gross: number,
  net: number,
  bonusGross: number,
  bonusNet: number,
) => ({ gross, net, bonusGross, bonusNet });
// 60,000 + the 6,000 bonus; three checks of 5,000 gross and 3,900 net so far, no bonus yet.
const patIncome = {
  projected: income(66_000, 49_900, 6000, 4300),
  blended: income(66_000, 49_900, 6000, 4300),
  ytd: income(15_000, 11_700, 0, 0),
};
const summary = {
  householdIncomeViews: patIncome as typeof patIncome | null,
  people: [
    {
      person: { id: 1, name: "Pat" },
      income: patIncome,
      job: { bonusMonth: null, bonusDayOfMonth: null },
      salary: 60000,
      // No IRA rows: no traditional IRA money for the Roth room.
      rawContribs: [],
      paycheck: {
        gross: 5000,
        netPay: 3800,
        periodsPerYear: 12,
        periodsElapsedYtd: 3,
        bonusEstimate: bonusEstimate(6000, 4300),
        federalWithholding: 600,
        ficaSS: 310,
        ficaMedicare: 72.5,
      },
      // Three checks paid; the undated bonus is on the last one.
      years: {
        ytd: { federal: 1800, bonusFederal: 0, fica: 1147.5, bonusFica: 0 },
      },
      // The year's figures; the bonus's net is its schedule row's.
      earnings: { bonus: 6000, netRegular: 45600, netBonus: 4300 },
      fullFormulaBonusEstimate: bonusEstimate(9000, 6450),
      resolvedBonusTerms: { bonusOverride: 6000 },
      unpricedNotes: [],
    },
  ],
  householdIncome: {
    salary: 60000,
    bonus: 6000,
    gross: 66000,
    preTaxFederal: 3000,
    ficaWages: 66000,
    netRegular: 45600,
    netBonus: 4300,
    hsaOutsidePayroll: 0,
  },
  householdTax: {
    wageAgi: 63000,
    iraDeduction: 0,
    agiBeforeIraDeduction: 63000,
    taxableIncome: 47250,
    additionalMedicare: 0,
    taxBeforeCredits: 4000,
    childTaxCredit: 0,
    federalTax: 4000,
    ficaSS: 4092,
    ficaMedicare: 957,
    effectiveRate: 4000 / 63000,
    marginalRate: 0.12,
    totalTax: 9049,
    warnings: ["Additional Medicare Tax: example note"],
  },
  // More saved before tax at today's rate all year, so less tax.
  projectedTax: {
    federalTax: 3000,
    ficaSS: 4092,
    ficaMedicare: 957,
    effectiveRate: 3000 / 63000,
    marginalRate: 0.1,
    warnings: ["Additional Medicare Tax: example note"],
  },
  taxYear: 2026,
  defaultTaxYear: 2026,
  filingStatus: "Single",
  filingStatusSource: "retirementProfile" as const,
  childBirthYears: null as number[] | null,
  // Fictional phase-out range.
  rothIra: {
    filingStatus: "Single",
    phaseOut: { start: 60_000, end: 75_000 },
    spouses: [],
    people: [
      {
        personId: 1,
        name: "Pat",
        compensation: 63000,
        iraLimit: 7000,
        hasEmployerPlan: true,
      },
    ],
  },
};
const rothInputs = {
  investmentIncome: {
    estimate: 4500,
    ytd: 3000,
    lastYearRemainder: 1500,
    basis: "ytdPlusLastYear" as const,
    annualizedFeeds: [],
    noHistoryFeeds: [],
  },
  unlinkedFeedCount: 0,
  unfedTaxableAccounts: [],
  preTaxIraByPerson: [{ personId: 1, amount: 2500 }],
  unownedPreTaxIra: 0,
};

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));
import { holdMutation, resetTrpcMock, setQuery } from "../trpc-mock";

beforeEach(() => {
  resetTrpcMock();
  setQuery("settings.appSettings.list", []);
  setQuery("salaryProfile.list", []);
  setQuery("contributionProfile.list", []);
  setQuery("paycheck.computeSummary", summary);
  setQuery("investments.getRothIraInputs", rothInputs);
  // The old stand-ins never settled these writes.
  holdMutation("settings.appSettings.upsert");
  holdMutation("salaryProfile.setActive");
  holdMutation("contributionProfile.setActive");
});

import { HouseholdIncomeCard } from "@/components/dashboard/household-income-card";
import { TaxesContent } from "@/app/(dashboard)/taxes/taxes-content";
import {
  RETURN_NOT_COVERED,
  THIRD_ADULT_LEFT_OUT,
} from "@/lib/config/plan-exclusions";

describe("HouseholdIncomeCard", () => {
  beforeEach(() => {
    viewMode = "projected";
    user = { role: "viewer" };
  });

  it("projected: headline is household annual income with the SET bonus, formula shown beside it", () => {
    renderWithApp(<HouseholdIncomeCard />, user);
    expect(screen.getByText("$66,000.00")).toBeInTheDocument();
    expect(screen.getByText(/\$6,000\.00 gross/)).toBeInTheDocument();
    expect(screen.getByText(/Formula target \$9,000\.00/)).toBeInTheDocument();
    // Net = regular + bonus take-home.
    expect(screen.getByText("$49,900.00")).toBeInTheDocument();
  });

  it("names the Salary Profile its pay comes from", () => {
    setQuery("salaryProfile.list", [
      { id: 1, name: "Current Pay", isActive: true },
      { id: 2, name: "Part-time", isActive: false },
    ]);
    renderWithApp(<HouseholdIncomeCard />, user);
    expect(screen.getByText("Salary Profile: Current Pay")).toBeInTheDocument();
  });

  it("shows a dash for gross and net until someone's pay is entered", () => {
    setQuery("paycheck.computeSummary", {
      ...summary,
      people: [],
      householdIncome: null,
      householdIncomeViews: null,
      householdTax: null,
      projectedTax: null,
      rothIra: null,
    });
    for (const mode of ["projected", "ytd", "blended"]) {
      viewMode = mode;
      const { unmount } = renderWithApp(<HouseholdIncomeCard />, user);
      expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
      unmount();
    }
  });

  it("Projected shows its own tax, Year-end the year's; notes stay on the Taxes page", () => {
    for (const [mode, total, marginal] of [
      ["projected", "$8,049.00", "10.0% marginal"],
      ["blended", "$9,049.00", "12.0% marginal"],
    ] as const) {
      viewMode = mode;
      const { unmount } = renderWithApp(<HouseholdIncomeCard />, user);
      expect(screen.getByText(total)).toBeInTheDocument();
      expect(document.body).toHaveTextContent(marginal);
      expect(
        screen.queryByText("Additional Medicare Tax: example note"),
      ).not.toBeInTheDocument();
      unmount();
    }
  });

  it.each(["twoReturns", "noFilingStatus"] as const)(
    "no one return to work out (%s): the reason, never a tax; YTD keeps what was withheld",
    (reason) => {
      setQuery("paycheck.computeSummary", {
        ...summary,
        householdTax: null,
        projectedTax: null,
        rothIra: null,
        returnNotCovered: reason,
      });
      const sentence = RETURN_NOT_COVERED[reason];
      for (const mode of ["projected", "blended"]) {
        viewMode = mode;
        const { unmount } = renderWithApp(<HouseholdIncomeCard />, user);
        expect(screen.getByText(sentence)).toBeInTheDocument();
        expect(screen.queryByText("AGI from wages (est.)")).toBeNull();
        unmount();
      }
      viewMode = "ytd";
      const { unmount } = renderWithApp(<HouseholdIncomeCard />, user);
      expect(screen.queryByText(sentence)).toBeNull();
      unmount();
      renderWithApp(<TaxesContent />, user);
      expect(screen.getByRole("note")).toHaveTextContent(sentence);
      expect(screen.queryByText("Federal income tax")).toBeNull();
      expect(screen.queryByText(/No one has a paycheck set up/)).toBeNull();
    },
  );

  it("a third adult without pay: the tax, and one line that their own return isn't in it", () => {
    setQuery("paycheck.computeSummary", {
      ...summary,
      thirdAdultLeftOut: true,
    });
    const { unmount } = renderWithApp(<HouseholdIncomeCard />, user);
    expect(screen.getByText("$8,049.00")).toBeInTheDocument();
    expect(screen.getByText(THIRD_ADULT_LEFT_OUT)).toBeInTheDocument();
    unmount();
    renderWithApp(<TaxesContent />, user);
    expect(screen.getByText("Federal income tax")).toBeInTheDocument();
    expect(screen.getByText(THIRD_ADULT_LEFT_OUT)).toBeInTheDocument();
  });

  it("one Roth IRA line, a viewer's too: MAGI and the advice's step", () => {
    renderWithApp(<HouseholdIncomeCard />, user);
    // 63,000 wage AGI + 4,500 investment income, inside 60k–75k: too close
    // to call, and Pat's pre-tax IRA money rules out the backdoor.
    expect(screen.getByText("$67,500.00")).toBeInTheDocument();
    expect(screen.getByText("Wait for final income")).toBeInTheDocument();
    expect(
      screen.getByText("Income for the Roth IRA limit (MAGI, est.)"),
    ).toBeInTheDocument();
    // The detail is on the Taxes page, not the card.
    expect(screen.queryByText(/pre-tax in IRAs/)).not.toBeInTheDocument();
    expect(screen.queryByText(/range width/)).not.toBeInTheDocument();
  });

  it("no bonus in the view's pay: no bonus row, and the total is the salary", () => {
    viewMode = "blended";
    // The bonus falls after the job's last day, so no view pays it.
    const salaryOnly = {
      projected: income(60_000, 45_600, 0, 0),
      blended: income(60_000, 45_600, 0, 0),
      ytd: income(15_000, 11_700, 0, 0),
    };
    setQuery("paycheck.computeSummary", {
      ...summary,
      householdIncomeViews: salaryOnly,
      people: [{ ...summary.people[0]!, income: salaryOnly }],
    });
    renderWithApp(<HouseholdIncomeCard />, user);
    expect(screen.getAllByText("$60,000.00").length).toBe(2);
    expect(screen.queryByText(/\d gross \//)).not.toBeInTheDocument();
  });

  it("year to date names a bonus still to come as pending, and leaves it out of the total", () => {
    viewMode = "ytd";
    renderWithApp(<HouseholdIncomeCard />, user);
    expect(screen.getAllByText("$15,000.00").length).toBe(2);
    expect(screen.getByText("(pending)")).toBeInTheDocument();
    expect(
      screen.getByText(/\$6,000\.00 gross \/ \$4,300\.00 net/),
    ).toBeInTheDocument();
  });

  it("someone between jobs shows in the views that count their ended job, not in Projected", () => {
    const none = income(0, 0, 0, 0);
    const ended = income(30_000, 22_000, 0, 0);
    const between = { projected: none, blended: ended, ytd: ended };
    setQuery("paycheck.computeSummary", {
      ...summary,
      householdIncomeViews: {
        projected: patIncome.projected,
        blended: income(96_000, 71_900, 6000, 4300),
        ytd: income(45_000, 33_700, 0, 0),
      },
      people: [
        summary.people[0]!,
        {
          person: { id: 2, name: "Sam" },
          paycheck: null,
          income: between,
          rawContribs: [],
          years: {
            ytd: { federal: 0, bonusFederal: 0, fica: 0, bonusFica: 0 },
          },
          unpricedNotes: [],
        },
      ],
    });
    for (const [mode, total] of [
      ["projected", "$66,000.00"],
      ["blended", "$96,000.00"],
      ["ytd", "$45,000.00"],
    ] as const) {
      viewMode = mode;
      const { unmount } = renderWithApp(<HouseholdIncomeCard />, user);
      expect(screen.getByText(total)).toBeInTheDocument();
      expect(screen.queryAllByText("Sam").length).toBe(
        mode === "projected" ? 0 : 1,
      );
      unmount();
    }
  });

  it("YTD taxes are withholding so far, without the annual notes", () => {
    viewMode = "ytd";
    renderWithApp(<HouseholdIncomeCard />, user);
    // (600 + 310 + 72.5) × 3 checks
    expect(screen.getByText("$2,947.50")).toBeInTheDocument();
    // Net so far: the schedule's three checks (3,900 each), not 3 × the
    // average check's 3,800.
    expect(screen.getByText("$11,700.00")).toBeInTheDocument();
    expect(
      screen.queryByText("Additional Medicare Tax: example note"),
    ).not.toBeInTheDocument();
  });
});

describe("Taxes page", () => {
  beforeEach(() => {
    user = { role: "viewer" };
  });

  it("shows the tax line by line, with its notes", () => {
    renderWithApp(<TaxesContent />, user);
    expect(screen.getByText("Federal income tax")).toBeInTheDocument();
    expect(screen.getByText("$9,049.00")).toBeInTheDocument();
    expect(
      screen.getByText("Additional Medicare Tax: example note"),
    ).toBeInTheDocument();
    // A viewer sees the filing status; an admin gets the editor.
    expect(screen.getByText("Filing status")).toBeInTheDocument();
    expect(screen.getAllByText("Single").length).toBeGreaterThan(0);
  });

  it("shows the child tax credit between the tax before it and the tax owed, only when there is one", () => {
    const { unmount } = renderWithApp(<TaxesContent />, user);
    expect(screen.queryByText("Child tax credit")).not.toBeInTheDocument();
    unmount();
    setQuery("paycheck.computeSummary", {
      ...summary,
      childBirthYears: [2015],
      householdTax: {
        ...summary.householdTax,
        childTaxCredit: 2200,
        federalTax: 1800,
      },
    });
    renderWithApp(<TaxesContent />, user);
    expect(screen.getByText("2015")).toBeInTheDocument();
    for (const [label, amount] of [
      ["Income tax before credits", "$4,000.00"],
      ["Child tax credit", "−$2,200.00"],
      ["Federal income tax", "$1,800.00"],
    ] as const)
      expect(screen.getByText(label).parentElement).toHaveTextContent(
        `${label}${amount}`,
      );
  });

  it("names the tax year picked on the Paycheck page, and only then", () => {
    const { unmount } = renderWithApp(<TaxesContent />, user);
    expect(screen.queryByText(/picked on the/)).not.toBeInTheDocument();
    // In Projected too, where the Dashboard's tax is another figure.
    expect(
      screen.getByText(
        "Your expected tax for the whole year. The view buttons don't change it.",
      ),
    ).toBeInTheDocument();
    unmount();
    setQuery("paycheck.computeSummary", {
      ...summary,
      taxYear: 2027,
      defaultTaxYear: 2026,
    });
    renderWithApp(<TaxesContent />, user);
    expect(
      screen.getByText(
        "Showing 2027's pay and tax, the tax year picked on the Paycheck page. Pick 2026 there to go back.",
      ),
    ).toBeInTheDocument();
  });

  it("an admin sets this year's filing status; unset says what it follows", () => {
    user = { role: "admin" };
    renderWithApp(<TaxesContent />, user);
    const select = screen.getByLabelText("Filing status on this year's return");
    expect(select).toHaveDisplayValue("Single (the Retirement Profile's)");
  });

  it("shows a viewer the full Roth IRA check", () => {
    renderWithApp(<TaxesContent />, user);
    expect(screen.getByText("$67,500.00")).toBeInTheDocument();
    // 7000 × (1 − 7,500/15,000) = 3,500
    expect(screen.getByText(/Pat \$3,500/)).toBeInTheDocument();
    expect(screen.getByText(/\$15,000 \(range width\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/Pat has \$2,500 pre-tax in IRAs/),
    ).toBeInTheDocument();
  });
});
