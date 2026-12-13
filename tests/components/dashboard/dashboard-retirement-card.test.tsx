import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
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
vi.mock("@/lib/context/user-context", () => ({
  useUser: () => ({ role: "viewer", name: "Test", permissions: [] }),
  isAdmin: (u: { role: string }) => u.role === "admin",
  hasPermission: () => true,
}));
vi.mock("@/lib/hooks/use-plan-engine-input", () => ({
  usePlanEngineInput: () => ({
    input: {
      selection: {},
      decumulationDefaults: { withdrawalTaxPreference: {} },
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
    withdrawalRate: "0.04",
    annualInflation: "0.03",
    withdrawalStrategy: "fixed",
  },
  irsGroupLimits: {},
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
) => setQuery("milestones.computeInputs", data);
const mcPeekIs = (data: MockOutput<"projection.getSimulationSummary">) =>
  setQuery("projection.getSimulationSummary", data);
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
    stopTodayGap: null,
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

beforeEach(() => {
  resetTrpcMock();
  milestoneInputsAre(undefined);
  mcPeekIs({ result: null });
  coastFireReadingIs();
  // A partial engine answer: only what the card reads.
  setQuery(
    "projection.computeProjection",
    engineData as MockOutput<"projection.computeProjection">,
  );
  // The household's pay for the match switch's high-income default.
  setQuery("contribution.computeSummary", { people: [] });
});

describe("RetirementCard dashboard cache-peek features", () => {
  it("shows nothing extra when neither peek query has cached data", () => {
    mcPeekIs({ result: null });
    coastFireReadingIs();
    render(<RetirementCard />);
    expect(screen.queryByText("Simulated success")).toBeNull();
    expect(screen.getByText("(simulated: not run yet)")).toBeInTheDocument();
  });

  it("shows the MC confidence badge with a relative freshness label on a peek hit", () => {
    mcPeekIs({
      result: { successRate: 0.92, todayBands: [] },
      computedAt: new Date().toISOString(),
    });
    coastFireReadingIs();
    setQuery("projection.readings.getPlanVerdict", {
      baseline: { holds: true, failure: null, endYear: 2080 },
      simulated: { successRate: 0.92, tone: "green", failure: null },
    });
    render(<RetirementCard />);
    expect(screen.getByText("Simulated success")).toBeInTheDocument();
    expect(screen.getByText("92%")).toBeInTheDocument();
    // The figure links to where it's explained (Projection Health).
    expect(screen.getByText("92%").closest("a")?.getAttribute("href")).toBe(
      "/retirement?focus=planHealth",
    );
    expect(screen.getByText("Last simulation run")).toBeInTheDocument();
    expect(screen.getByText("just now")).toBeInTheDocument();
  });

  it("shows the simulated Coast FIRE age next to the deterministic baseline", () => {
    mcPeekIs({ result: null });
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
    render(<RetirementCard />);
    expect(screen.getByText("(simulated: 2041)")).toBeInTheDocument();
    expect(screen.getByText("Last simulation run")).toBeInTheDocument();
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
    render(<RetirementCard />);
    expect(
      screen.getByText(formatCurrency(20000 / 1.03 ** 4) + "/yr"),
    ).toBeInTheDocument();
  });

  it("words Duration from the plan verdict reading, and none before it is in", () => {
    const { unmount } = render(<RetirementCard />);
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
    render(<RetirementCard />);
    expect(screen.getByText("Falls short 2071")).toHaveAttribute(
      "title",
      "2071 (Alex 81)",
    );
  });

  it("shows what Coast FIRE's projection left out, once", () => {
    coastFireReadingIs({ notes: ["A Coast FIRE note"] });
    render(<RetirementCard />);
    expect(screen.getAllByText("A Coast FIRE note")).toHaveLength(1);
  });
});

describe("RetirementCard nest egg: simulated or baseline", () => {
  it("shows the Retirement page's simulated median and range, baseline alongside", () => {
    // Inflation 0 so today's $ = nominal for the baseline; the card reads
    // the simulation's own today's-dollar bands (deflated per trial; the
    // summary picks them: tests/routers/projection-coverage.test.ts).
    engineData.settings.annualInflation = "0";
    mcPeekIs({
      result: {
        successRate: 0.9,
        todayBands: [
          { age: 65, year: 2051, p25: 400000, p50: 620000, p75: 900000 },
        ],
      },
      computedAt: new Date().toISOString(),
    });
    coastFireReadingIs();
    render(<RetirementCard />);
    expect(screen.getByText("$620,000.00")).toBeInTheDocument();
    expect(screen.getByText(/simulated median/)).toBeInTheDocument();
    expect(screen.getByText(/Range \$400,000\.00/)).toBeInTheDocument();
    expect(screen.getByText(/· Fixed-return plan:/)).toBeInTheDocument();
    engineData.settings.annualInflation = "0.03";
  });

  it("without a simulation: the labelled baseline and a pointer to run one", () => {
    mcPeekIs({ result: null });
    coastFireReadingIs();
    render(<RetirementCard />);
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

describe("RetirementCard today's dollars", () => {
  it("deflates the nest egg at the engine's inflation rate: a falling price level counts, and a rate past 20% is held at 20%", () => {
    // $500,000 at 65, 25 years from 40: deflated by (1 + rate)^25.
    const saved = engineData.result.projectionByYear;
    engineData.result.projectionByYear = [
      ...saved,
      { ...(saved[0] as object), year: 2051, age: 65 },
    ];
    try {
      for (const [stored, rate] of [
        ["-0.02", -0.02],
        ["0.3", 0.2],
      ] as const) {
        engineData.settings.annualInflation = stored;
        const { unmount } = render(<RetirementCard />);
        const today = formatCurrency(500_000 / (1 + rate) ** 25);
        expect(screen.getByText(today)).toBeInTheDocument();
        unmount();
      }
    } finally {
      engineData.settings.annualInflation = "0.03";
      engineData.result.projectionByYear = saved;
    }
  });
});

describe("RetirementCard scope", () => {
  it("counts Retirement accounts only, like the Retirement page", () => {
    mcPeekIs({ result: null });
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
    render(<RetirementCard />);
    // Nest egg: the Retirement 401k only (no inflation adjustment at age 65 = now).
    expect(screen.getByText("$300,000.00")).toBeInTheDocument();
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
    mcPeekIs({ result: null });
    coastFireReadingIs();
    const savedSpecs = (engineData as Record<string, unknown>)
      .contributionSpecs;
    (engineData as Record<string, unknown>).contributionSpecs = [
      { category: "401k", baseAnnual: 20000, matchAnnual: 5000 },
    ];
    render(<RetirementCard />);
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

  it("uses Money Guy's liquid investments by default", () => {
    mcPeekIs({ result: null });
    coastFireReadingIs();
    milestoneInputsAre({ checkpointSource: "moneyGuy", years: [now] });
    render(<RetirementCard />);
    // 600k / 200k = 3.0×
    expect(screen.getByText("3.0x")).toBeInTheDocument();
    expect(screen.getByText(/pay · Money Guy/)).toBeInTheDocument();
  });

  it("uses Fidelity's retirement savings when chosen", () => {
    milestoneInputsAre({ checkpointSource: "fidelity", years: [now] });
    render(<RetirementCard />);
    // 450k / 200k = 2.25×
    expect(screen.getByText("2.3x")).toBeInTheDocument();
    expect(screen.getByText(/pay · Fidelity/)).toBeInTheDocument();
  });

  it("shows Fidelity's multiple as not known when the year has no retirement split", () => {
    milestoneInputsAre({
      checkpointSource: "fidelity",
      years: [{ ...now, retirement: null, brokerage: null }],
    });
    render(<RetirementCard />);
    expect(screen.getByText(/not known/)).toBeInTheDocument();
    expect(screen.getByText(/2026/, { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByText(/pay · Fidelity/)).toBeNull();
  });
});
