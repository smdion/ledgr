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
const summary = {
  people: [
    {
      person: { id: 1, name: "Pat" },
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
        // Withholding so far comes from the year schedule (the undated
        // bonus is on the last check).
        yearSchedule: Array.from({ length: 12 }, (_, i) => ({
          gross: 5000,
          netPay: i < 4 ? 3900 : 3750,
          federalWithholding: 600,
          ficaSS: 310,
          ficaMedicare: 72.5,
          bonusGross: i === 11 ? 6000 : 0,
          bonusWithholding: i === 11 ? 1320 : 0,
          bonusFica: i === 11 ? 380 : 0,
        })),
      },
      // The year's figures; the bonus's net is its schedule row's.
      earnings: { bonus: 6000, netRegular: 45600, netBonus: 4300 },
      fullFormulaBonusEstimate: bonusEstimate(9000, 6450),
      resolvedBonusTerms: { bonusOverride: 6000 },
      blendedAnnual: { gross: 60000, netPay: 45600 },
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
  // Answers only when the component enables it (portfolio access).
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

  it("shows a dash for gross and net until someone's pay is entered", () => {
    setQuery("paycheck.computeSummary", {
      ...summary,
      people: [],
      householdIncome: null,
      householdTax: null,
      rothIra: null,
    });
    for (const mode of ["projected", "ytd", "blended"]) {
      viewMode = mode;
      const { unmount } = renderWithApp(<HouseholdIncomeCard />, user);
      expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
      unmount();
    }
  });

  it("projected and year-end taxes are the household tax; notes stay on the Taxes page", () => {
    for (const mode of ["projected", "blended"]) {
      viewMode = mode;
      const { unmount } = renderWithApp(<HouseholdIncomeCard />, user);
      expect(screen.getByText("$9,049.00")).toBeInTheDocument();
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
    expect(screen.getByText("$9,049.00")).toBeInTheDocument();
    expect(screen.getByText(THIRD_ADULT_LEFT_OUT)).toBeInTheDocument();
    unmount();
    renderWithApp(<TaxesContent />, user);
    expect(screen.getByText("Federal income tax")).toBeInTheDocument();
    expect(screen.getByText(THIRD_ADULT_LEFT_OUT)).toBeInTheDocument();
  });

  it("without portfolio access: the wage AGI, no Roth verdict", () => {
    renderWithApp(<HouseholdIncomeCard />, user);
    expect(screen.getByText("AGI from wages (est.)")).toBeInTheDocument();
    expect(screen.getByText("$63,000.00")).toBeInTheDocument();
    expect(screen.queryByText(/Roth IRA MAGI/)).not.toBeInTheDocument();
  });

  it("with portfolio access: one Roth IRA line — MAGI and the advice's step", () => {
    user = { role: "admin" };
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

  it("year-end: a bonus after the job's last day isn't in the total", () => {
    viewMode = "blended";
    const person = summary.people[0]!;
    setQuery("paycheck.computeSummary", {
      ...summary,
      people: [
        {
          ...person,
          // The year's bonus isn't paid (its schedule row is empty).
          paycheck: {
            ...person.paycheck,
            bonusAfterEnd: true,
            yearSchedule: person.paycheck.yearSchedule.map((r) => ({
              ...r,
              bonusGross: 0,
              bonusWithholding: 0,
              bonusFica: 0,
            })),
          },
          earnings: { ...person.earnings, bonus: 0, netBonus: 0 },
        },
      ],
    });
    renderWithApp(<HouseholdIncomeCard />, user);
    // 60,000 salary, not 66,000 with the bonus; no bonus row.
    expect(screen.getAllByText("$60,000.00").length).toBeGreaterThan(0);
    expect(screen.queryByText("$66,000.00")).not.toBeInTheDocument();
    expect(screen.queryByText(/\$6,000\.00 gross/)).not.toBeInTheDocument();
  });

  it("a job changed this year: the bonus beside this job's pay is this job's, not the year's", () => {
    const person = summary.people[0]!;
    // The year's earnings pool the old job's $3,000 bonus (paid, net $2,100)
    // with this job's $6,000; the schedule row is this job's alone.
    const changed = {
      ...person,
      // This job's bonus is paid on check 2.
      paycheck: {
        ...person.paycheck,
        bonusPeriod: 2,
        yearSchedule: person.paycheck.yearSchedule.map((r, i) => ({
          ...r,
          bonusGross: i === 1 ? 6000 : 0,
          bonusWithholding: i === 1 ? 1320 : 0,
          bonusFica: i === 1 ? 380 : 0,
        })),
      },
      earnings: { ...person.earnings, bonus: 9000, netBonus: 6400 },
    };
    setQuery("paycheck.computeSummary", { ...summary, people: [changed] });
    viewMode = "blended";
    const blended = renderWithApp(<HouseholdIncomeCard />, user);
    // 60,000 this job's year + its 6,000 bonus, not + 9,000.
    expect(screen.getByText("$66,000.00")).toBeInTheDocument();
    expect(screen.queryByText("$69,000.00")).not.toBeInTheDocument();
    expect(
      screen.getByText(/\$6,000\.00 gross \/ \$4,300\.00 net/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/\$9,000\.00 gross/)).not.toBeInTheDocument();
    // Net: 45,600 + 4,300.
    expect(screen.getByText("$49,900.00")).toBeInTheDocument();
    blended.unmount();

    viewMode = "ytd";
    renderWithApp(<HouseholdIncomeCard />, user);
    // Three checks (15,000) + this job's bonus, paid on check 2.
    expect(screen.getByText("$21,000.00")).toBeInTheDocument();
    expect(screen.getByText("(paid)")).toBeInTheDocument();
    // Net so far: 3 × 3,900 + 4,300.
    expect(screen.getByText("$16,000.00")).toBeInTheDocument();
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
    unmount();
    setQuery("paycheck.computeSummary", {
      ...summary,
      taxYear: 2027,
      defaultTaxYear: 2026,
    });
    renderWithApp(<TaxesContent />, user);
    expect(
      screen.getByText(
        "Showing 2027's tables, the tax year picked on the Paycheck page. Pick 2026 there to go back.",
      ),
    ).toBeInTheDocument();
  });

  it("an admin sets this year's filing status; unset says what it follows", () => {
    user = { role: "admin" };
    renderWithApp(<TaxesContent />, user);
    const select = screen.getByLabelText("Filing status on this year's return");
    expect(select).toHaveDisplayValue("Single (the Retirement Profile's)");
  });

  it("with portfolio access: the full Roth IRA check", () => {
    user = { role: "admin" };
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
