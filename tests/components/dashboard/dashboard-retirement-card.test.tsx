import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithApp } from "../../helpers/render-with-app";
import { resetTrpcMock, setQuery, type MockOutput } from "../trpc-mock";
import { formatCurrency } from "@/lib/utils/format";

// Direct smoke test for src/components/dashboard/retirement-card.tsx.
// tests/components/dashboard/dashboard.test.tsx mocks out all dashboard cards at the
// page level, so individual cards (including this one) have zero direct
// coverage. Follows the leaf-component tRPC-mock pattern from
// tests/components/dashboard/dashboard-net-worth-card.test.tsx. Focused on the new
// peek-only MC confidence badge / simulated Coast FIRE / freshness label —
// not a full re-test of every existing metric on this card.

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => null,
}));

vi.mock("@/lib/hooks/use-effective-salary-profile-id", () => ({
  useEffectiveSalaryProfileId: () => ({ queryInput: {} }),
}));
vi.mock("@/lib/hooks/use-effective-contrib-profile-id", () => ({
  useEffectiveContributionProfileId: () => ({ queryInput: {} }),
}));
vi.mock("@/lib/hooks/use-plan-engine-input", () => ({
  usePlanEngineInput: () => ({
    input: {
      selection: {},
    },
    ready: true,
    gate: [],
    ids: {
      contributionProfileId: null,
      salaryProfileId: null,
      retirementProfileId: null,
      snapshotId: null,
    },
  }),
}));
vi.mock("@/lib/hooks/use-persisted-setting", () => ({
  usePersistedSetting: () => [null, vi.fn()],
}));
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ isInScenario: false }),
}));

const engineData = {
  result: {
    projectionByYear: [
      {
        age: 40,
        year: 2026,
        retirementBalance: 500000,
        allAccountsBalance: 500000,
        individualAccountBalances: [],
        sliceTotals: [],
        slots: [],
      },
    ] as unknown[],
    sustainableWithdrawal: 20000,
    warnings: [],
  },
  settings: {
    retirementAge: 65,
    endAge: 90,
    annualInflation: "0.03",
    planStart: { year: 2026, yearShareLeft: 1 },
    withdrawalStrategy: "fixed",
  },
  realDefaults: { annualByCategory: {}, employerMatchByCategory: {} },
  portfolioByTaxTypeByParentCat: {},
  decumulationExpenses: 40000,
  contributionSpecs: [],
  people: [],
  primaryPersonId: null,
  returnRateSummary: { avgAccumulation: 0.07 },
};

vi.mock("@/lib/hooks/use-year-end-targeting", () => ({
  useYearEndTargetingInput: () => ({}),
}));

const milestoneInputsAre = (
  data: MockOutput<"milestones.computeInputs"> | undefined,
) =>
  setQuery(
    "milestones.computeInputs",
    data && { asOf: { year: 2026, yearShareLeft: 0.5 }, ...data },
  );
/** The nest egg reading at 65 (2051): $500,000 at fixed returns, and once a run is cached
 *  (`ranAt`), its today's `range`. */
const nestEggIs = (
  run: {
    ranAt: string;
    range?: { median: number; low: number; high: number };
  } | null = null,
) => {
  const point = {
    age: 65,
    year: 2051,
    baseline: { today: 500_000, nominal: 500_000 },
    simulated: run?.range ? { today: run.range, nominal: run.range } : null,
  };
  setQuery("projection.readings.getNestEgg", {
    simulated: run ? { ranAt: run.ranAt } : { absent: "notRun" },
    atRetirement: point,
    atEnd: point,
  });
};
/** The Coast FIRE reading: Baseline's 2036 (age 50) until the Simulation has run. */
const coastFireReadingIs = (
  data: Partial<MockOutput<"projection.readings.getCoastFire">> = {},
) =>
  setQuery("projection.readings.getCoastFire", {
    leads: "baseline",
    verdict: {
      kind: "baseline",
      answer: 50,
      sustainable: { withdrawalToday: 0, expensesToday: 0 },
    },
    when: { year: 2036, ages: [], label: "2036" },
    simulated: { absent: "notRun" },
    simulatedAnswer: null,
    sentence: "",
    notes: [],
    ...data,
  });

// A line of 0 puts every household over it, so the match is left out of the
// totals by default — what the scope test below reads.
vi.mock("@/lib/hooks/use-high-income-line", () => ({
  useHighIncomeLine: () => ({
    threshold: 0,
    basis: null,
    defaultThreshold: 200_000,
    setSaved: vi.fn(),
  }),
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));

import { RetirementCard } from "@/components/dashboard/retirement-card";

const noContributions = { people: [], jointAccountTypes: [], spouses: [] };

beforeEach(() => {
  resetTrpcMock();
  milestoneInputsAre(undefined);
  nestEggIs();
  coastFireReadingIs();
  // A partial engine answer: only what the card reads.
  setQuery(
    "projection.computeProjection",
    engineData as MockOutput<"projection.computeProjection">,
  );
  // The household's pay for the match switch's high-income default.
  setQuery("contribution.computeSummary", noContributions);
});

describe("RetirementCard dashboard cache-peek features", () => {
  it("says since when a retired household has been retired, not years to go", () => {
    // Age 40 in 2026 with a retirement age of 35: retired since 2021.
    setQuery("projection.computeProjection", {
      ...engineData,
      settings: { ...engineData.settings, retirementAge: 35 },
    } as MockOutput<"projection.computeProjection">);
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getByText("Retired since").parentElement).toHaveTextContent(
      "2021",
    );
    expect(screen.queryByText("Years to retirement")).toBeNull();
    // Nor what a dollar grows to by a retirement already past.
    expect(screen.queryByText(/per \$1/)).toBeNull();
  });

  it("says what a dollar grows to by a retirement still ahead", () => {
    renderWithApp(<RetirementCard />, { role: "viewer" });
    // Age 40 in 2026, retiring at 65, at 7% a year.
    expect(
      screen.getByText(/^per \$1 in 2051 · 25 yrs at 7\.0%$/),
    ).toBeInTheDocument();
  });

  it("shows nothing extra when neither peek query has cached data", () => {
    nestEggIs();
    coastFireReadingIs();
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.queryByText("Simulated success")).toBeNull();
    expect(screen.getByText("(simulated: not run yet)")).toBeInTheDocument();
  });

  it("shows the MC confidence badge with a relative freshness label on a peek hit", () => {
    nestEggIs({ ranAt: new Date().toISOString() });
    coastFireReadingIs();
    setQuery("projection.readings.getPlanVerdict", {
      baseline: { holds: true, failure: null, endYear: 2080 },
      simulated: { successRate: 0.92, tone: "green", failure: null },
    });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getByText("Simulated success")).toBeInTheDocument();
    expect(screen.getByText("92%")).toBeInTheDocument();
    // The figure links to where it's run (the Projection tab).
    expect(screen.getByText("92%").closest("a")?.getAttribute("href")).toBe(
      "/retirement?focus=retirementProjection",
    );
    expect(screen.getByText("Simulated, last run")).toBeInTheDocument();
    expect(screen.getByText("just now")).toBeInTheDocument();
  });

  it("shows the simulated Coast FIRE age next to the deterministic baseline", () => {
    nestEggIs();
    coastFireReadingIs({
      leads: "simulated",
      verdict: { kind: "age", age: 55, sustainable: null },
      when: { year: 2041, ages: [], label: "2041" },
      simulated: {
        status: "found",
        coastFireAge: 55,
        retired: false,
        successRate: 0.9,
        stopNowSuccessRate: 0.5,
        confidenceThreshold: 0.9,
        ranAt: new Date().toISOString(),
      },
      simulatedAnswer: { year: 2041, ages: [], label: "2041" },
    });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getByText("(simulated: 2041)")).toBeInTheDocument();
    expect(screen.getByText("Simulated, last run")).toBeInTheDocument();
  });

  it("puts year 1's withdrawal in today's dollars from the first year that spends", () => {
    // The household's withdrawals start in 2030, two years after the primary
    // person's retirement age (42): four years of inflation, as the chat and
    // the Retirement page count it.
    const [first] = engineData.result.projectionByYear as object[];
    setQuery("projection.computeProjection", {
      ...engineData,
      settings: { ...engineData.settings, retirementAge: 42 },
      result: {
        ...engineData.result,
        projectionByYear: [
          { ...first, phase: "accumulation" },
          {
            ...first,
            phase: "decumulation",
            year: 2030,
            age: 44,
            proRateFraction: 1,
            priceLevel: 1.03 ** 4,
          },
        ],
      },
    } as MockOutput<"projection.computeProjection">);
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(
      screen.getByText(formatCurrency(20000 / 1.03 ** 4) + "/yr"),
    ).toBeInTheDocument();
  });

  it("words Duration from the plan verdict reading, and none before it is in", () => {
    const { unmount } = renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.queryByText("Duration")).toBeNull();
    unmount();
    setQuery("projection.readings.getPlanVerdict", {
      baseline: {
        holds: false,
        failure: {
          year: 2071,
          ages: [{ person: "Alex", age: 81 }],
          label: "2071 (Alex 81)",
          reason: "shortfall",
        },
        endYear: 2080,
      },
      simulated: { absent: "notRun" },
    });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getByText("Falls short 2071")).toHaveAttribute(
      "title",
      "2071 (Alex 81)",
    );
  });

  it("shows what Coast FIRE's projection left out, once", () => {
    coastFireReadingIs({ notes: ["A Coast FIRE note"] });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getAllByText("A Coast FIRE note")).toHaveLength(1);
  });
});

describe("RetirementCard nest egg: simulated or baseline", () => {
  // The reading picks the figures (tests/pure/retirement/nest-egg-reading.test.ts); the card
  // words its today's dollars.
  it("shows the nest egg reading's simulated median and range, baseline alongside", () => {
    nestEggIs({
      ranAt: new Date().toISOString(),
      range: { median: 620_000, low: 400_000, high: 900_000 },
    });
    coastFireReadingIs();
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getByText("$620,000.00")).toBeInTheDocument();
    expect(screen.getByText(/simulated median/)).toBeInTheDocument();
    expect(screen.getByText(/Range \$400,000\.00/)).toBeInTheDocument();
    expect(screen.getByText(/· Fixed-return plan: \$/)).toBeInTheDocument();
  });

  it("without a simulation: the labelled baseline and a pointer to run one", () => {
    nestEggIs();
    coastFireReadingIs();
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(
      screen.getByText(/\(today's \$, fixed-return plan\)/),
    ).toBeInTheDocument();
    const prompt = screen.getByText(/Run a simulation on the Retirement page/);
    // Plain text: the card's title is its link, and a click on the card
    // surface follows it.
    expect(prompt.closest("a")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Retirement" }).getAttribute("href"),
    ).toBe("/retirement");
  });
});

it("the room left counts the money in: $24,500 less $8,250, and none on a full limit", () => {
  const card = (categoryKey: string, contributions: number, limit: number) => ({
    categoryKey,
    accountType: categoryKey,
    parentCategory: "Retirement",
    limit,
    // Today's rate all year.
    employeeContrib: 24_000,
    limitMoney: { contributions, employerMatch: 0 },
    payrollDeductedContrib: 24_000,
    nonPayrollContrib: 0,
    bonusContrib: 0,
  });
  const show = (accountTypes: ReturnType<typeof card>[]) => {
    setQuery("contribution.computeSummary", {
      ...noContributions,
      people: [
        { person: { id: 1, name: "Cara" }, salary: 120_000, accountTypes },
      ],
    });
    return renderWithApp(<RetirementCard />, { role: "viewer" });
  };
  const roomRow = () => screen.queryByText(/^Tax-advantaged room/);
  const { unmount } = show([card("401k", 8_250, 24_500)]);
  expect(roomRow()?.parentElement).toHaveTextContent("$16,250.00");
  unmount();
  show([card("401k", 24_500, 24_500)]);
  expect(roomRow()).toBeNull();
});

describe("RetirementCard scope", () => {
  it("counts Retirement accounts only, like the Retirement page", () => {
    nestEggIs();
    coastFireReadingIs();
    const saved = engineData.result.projectionByYear;
    const savedSpecs = (engineData as Record<string, unknown>)
      .contributionSpecs;
    // At retirement age: $300k in a Retirement 401k, $100k in a Portfolio brokerage.
    engineData.result.projectionByYear = [
      {
        age: 65,
        phase: "accumulation",
        // As the engine reports it: the Portfolio brokerage isn't retirement money.
        retirementBalance: 300000,
        allAccountsBalance: 400000,
        individualAccountBalances: [
          {
            category: "401k",
            taxType: "preTax",
            parentCategory: "Retirement",
            balance: 300000,
          },
          {
            category: "brokerage",
            taxType: "afterTax",
            parentCategory: "Portfolio",
            balance: 100000,
          },
        ],
        sliceTotals: [
          {
            category: "401k",
            taxType: "preTax",
            parentCategory: "Retirement",
            balance: 300000,
            contribution: 0,
            employerMatch: 0,
            growth: 0,
            withdrawal: 0,
          },
          {
            category: "brokerage",
            taxType: "afterTax",
            parentCategory: "Portfolio",
            balance: 100000,
            costBasis: 50000,
            contribution: 0,
            employerMatch: 0,
            growth: 0,
            withdrawal: 0,
          },
        ],
        slots: [],
        balanceByTaxType: {
          preTax: 300000,
          taxFree: 0,
          hsa: 0,
          afterTax: 100000,
          afterTaxBasis: 50000,
        },
        balanceByAccount: {
          brokerage: {
            structure: "basis_tracking",
            balance: 100000,
            basis: 50000,
          },
        },
      },
    ];
    (engineData as Record<string, unknown>).contributionSpecs = [
      {
        category: "401k",
        parentCategory: "Retirement",
        baseAnnual: 20000,
        matchAnnual: 5000,
      },
      {
        category: "brokerage",
        parentCategory: "Portfolio",
        baseAnnual: 12000,
        matchAnnual: 0,
      },
    ];
    engineData.settings.retirementAge = 65;
    renderWithApp(<RetirementCard />, { role: "viewer" });
    // The nest egg's scope is the reading's (tests/pure/retirement/nest-egg-reading.test.ts).
    // Contributions: the 401k and its match, not the Portfolio brokerage
    // ($12,000). The mocked settings make this a high-income household, so
    // the shared match switch leaves the match out of the headline.
    expect(screen.getAllByText(/\$20,000\.00\s*\/yr/).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("(+ $5,000.00 match)")).toBeInTheDocument();
    engineData.result.projectionByYear = saved;
    (engineData as Record<string, unknown>).contributionSpecs = savedSpecs;
  });

  it("counts a contribution with no stored parent as Retirement money", () => {
    nestEggIs();
    coastFireReadingIs();
    const savedSpecs = (engineData as Record<string, unknown>)
      .contributionSpecs;
    (engineData as Record<string, unknown>).contributionSpecs = [
      { category: "401k", baseAnnual: 20000, matchAnnual: 5000 },
    ];
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getAllByText(/\$20,000\.00\s*\/yr/).length).toBeGreaterThan(
      0,
    );
    (engineData as Record<string, unknown>).contributionSpecs = savedSpecs;
  });
});

describe("RetirementCard readiness follows the household's checkpoint table", () => {
  const now = {
    year: 2026,
    isCurrent: true,
    age: 40,
    netWorth: 900000,
    liquid: 600000,
    cash: 20000,
    retirement: 450000,
    brokerage: 130000,
    grossIncome: 200000,
    contributions: null,
    wealthScore: 1.5,
    fiProgress: 0.3,
    mortgageBalance: 0,
    otherLiabilities: 0,
  };

  /** A full year at today's rate: `pay`, or no job today. */
  const fullYearPays = (pay: number | null) => {
    const inAView = {
      retirementWithoutMatch: 0,
      retirementWithMatch: 0,
      portfolioWithoutMatch: 0,
      portfolioWithMatch: 0,
      compensation: pay ?? 0,
    };
    const views = { projected: inAView, blended: inAView, ytd: inAView };
    const person = { id: 1, name: "Alex" };
    setQuery(
      "contribution.computeSummary",
      (input: { isFullYear?: boolean }) => ({
        ...noContributions,
        people:
          input.isFullYear && pay !== null
            ? [
                {
                  person,
                  totalCompensation: pay,
                  result: {},
                  accountTypes: [],
                  totals: { views },
                },
              ]
            : [],
      }),
    );
  };
  beforeEach(() => fullYearPays(200_000));

  it("measures against a full year's pay, not what this year has paid", () => {
    fullYearPays(100_000);
    milestoneInputsAre({ checkpointSource: "moneyGuy", years: [now] });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getByText("6.0x")).toBeInTheDocument();
  });

  it("uses Money Guy's liquid investments by default", () => {
    nestEggIs();
    coastFireReadingIs();
    milestoneInputsAre({ checkpointSource: "moneyGuy", years: [now] });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    // 600k / 200k = 3.0×
    expect(screen.getByText("3.0x")).toBeInTheDocument();
    expect(screen.getByText(/pay · Money Guy/)).toBeInTheDocument();
  });

  it("uses Fidelity's retirement savings when chosen", () => {
    milestoneInputsAre({ checkpointSource: "fidelity", years: [now] });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    // 450k / 200k = 2.25×
    expect(screen.getByText("2.3x")).toBeInTheDocument();
    expect(screen.getByText(/pay · Fidelity/)).toBeInTheDocument();
  });

  // A couple of 42 and 40 on $110,000: the average age is 41. Money Guy's table is 3× at 40 and
  // 6.5× at 50, so 41 is 3 + 3.5 ÷ 10 = 3.35×, $368,500. At the primary person's 42 it would be
  // 3.7×, $407,000.
  it("sets the target at the household's average age, as Milestones does", () => {
    fullYearPays(110_000);
    milestoneInputsAre({
      checkpointSource: "moneyGuy",
      years: [{ ...now, age: 41, liquid: 268_500 }],
    });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(
      screen.getByText(/^Target 3\.\dx at average age 41 · gap \$100,000\.00$/),
    ).toBeInTheDocument();
  });

  it("moves the average age on with the year picked", () => {
    const [first] = engineData.result.projectionByYear as object[];
    setQuery("projection.computeProjection", {
      ...engineData,
      result: {
        ...engineData.result,
        projectionByYear: [
          { ...first, age: 42 },
          {
            ...first,
            age: 51,
            year: 2035,
            phase: "accumulation",
            projectedSalary: 100_000,
            allAccountsBalance: 680_000,
          },
        ],
      },
    } as MockOutput<"projection.computeProjection">);
    fullYearPays(110_000);
    milestoneInputsAre({
      checkpointSource: "moneyGuy",
      years: [{ ...now, age: 41 }],
    });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "51" } });
    // Nine years on the couple is 51 and 49, average 50: 6.5× of $100,000 is $650,000, against
    // $680,000 invested and $20,000 cash.
    expect(
      screen.getByText("Target 6.5x at average age 50 · ahead by $50,000.00"),
    ).toBeInTheDocument();
  });

  it("needs income with no job today, whatever an ended job paid this year", () => {
    fullYearPays(null);
    milestoneInputsAre({ checkpointSource: "moneyGuy", years: [now] });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getByText("Needs income")).toBeInTheDocument();
    expect(screen.queryByText(/pay · Money Guy/)).toBeNull();
  });

  it("shows Fidelity's multiple as not known when the year has no retirement split", () => {
    milestoneInputsAre({
      checkpointSource: "fidelity",
      years: [{ ...now, retirement: null, brokerage: null }],
    });
    renderWithApp(<RetirementCard />, { role: "viewer" });
    expect(screen.getByText(/not known/)).toBeInTheDocument();
    expect(screen.getByText(/2026/, { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByText(/pay · Fidelity/)).toBeNull();
  });
});
