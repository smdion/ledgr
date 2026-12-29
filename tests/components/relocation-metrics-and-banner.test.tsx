/**
 * The Relocation tool's key metrics, banner and warnings: each figure card
 * shows its figure, and each calculator warning shows.
 */
import { describe, it, expect, vi } from "vitest";
import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import { RelocationMetricsAndBanner } from "@/components/tools/relocation/metrics-and-banner";
import type { MoveProblem } from "@/lib/config/relocation-reasons";
import { RETIREMENT_SPENDS_ITS_BUDGET } from "@/lib/config/display-labels/relocation";
import { STATE_TAX_NOT_COVERED } from "@/lib/config/plan-exclusions";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

type Props = ComponentProps<typeof RelocationMetricsAndBanner>;

const result: Props["result"] = {
  current: {
    annualExpenses: 48000,
    leftOverRate: 0.25,
    fiTarget: 1000000,
  },
  relocation: {
    annualExpenses: 54000,
    leftOverRate: 0.23,
    fiTarget: 1150000,
  },
  annualExpenseDelta: 6000,
  monthlyExpenseDelta: 500,
  percentExpenseIncrease: 0.125,
  leftOverRateDrop: 0.02,
  additionalNestEggNeeded: 150000,
  steadyStateMonthlyFromPurchases: 0,
  retirementAge: 65,
  warnings: ["A calculator warning"],
  reasons: [],
};

const engineResult: NonNullable<Props["engineResult"]> = {
  currentBalanceAtRetirement: 1500000,
  relocationBalanceAtRetirement: 1200000,
  relocationFiTarget: 1200000,
  currentFiTarget: 1000000,
  isViableNow: false,
  earliestRelocateAge: 50,
  earliestRelocateYear: 2036,
  retirementYear: 2051,
  recommendedPortfolioToRelocate: 900000,
  projectionRows: [],
  blended: { rows: [], balanceAtRetirement: 1300000, problem: null },
  move: { year: 2036, source: "earliest" },
  currentFiYear: null,
  relocationFiYear: null,
  purchaseHit: 0,
  purchaseMonthlyCost: 0,
  annualInflation: 0.03,
  planStart: { year: 2026, yearShareLeft: 1 },
  notes: [],
  reasons: [],
};

describe("RelocationMetricsAndBanner", () => {
  it("shows the key metrics from the engine's FI targets", () => {
    render(
      <RelocationMetricsAndBanner
        result={result}
        engineResult={engineResult}
        moveYear={null}
      />,
    );
    expect(screen.getByText("Monthly Delta")).toBeInTheDocument();
    expect(screen.getByText("Additional Nest Egg Needed")).toBeInTheDocument();
    expect(screen.getByText("+$200,000.00")).toBeInTheDocument();
    expect(
      screen.getByText(/Target: \$1,000,000\.00 → \$1,200,000\.00/),
    ).toBeInTheDocument();
    expect(screen.getByText("Portfolio at Retirement")).toBeInTheDocument();
    expect(screen.getByText(STATE_TAX_NOT_COVERED)).toBeInTheDocument();
    expect(screen.getByText(RETIREMENT_SPENDS_ITS_BUDGET)).toBeInTheDocument();
  });

  it("with no planned year, recommends the earliest move instead of judging a typed one", () => {
    render(
      <RelocationMetricsAndBanner
        result={result}
        engineResult={engineResult}
        moveYear={null}
      />,
    );
    expect(screen.getByText("Recommendation:")).toBeInTheDocument();
    expect(screen.queryByText(/^Move in /)).toBeNull();
  });

  it("never mixes the two sources: the engine's covered side stays with no target", () => {
    render(
      <RelocationMetricsAndBanner
        result={result}
        engineResult={{ ...engineResult, currentFiTarget: null }}
        moveYear={null}
      />,
    );
    expect(screen.getByText("+$1,200,000.00")).toBeInTheDocument();
    expect(screen.queryByText(/Target: \$1,000,000/)).toBeNull();
  });

  it("the nest egg card waits for the projection; with none, it reads the calculator's targets", () => {
    const card = (engine: Props["engineResult"]) => (
      <RelocationMetricsAndBanner
        result={result}
        engineResult={engine}
        moveYear={null}
      />
    );
    const { rerender } = render(card(undefined));
    expect(screen.queryByText(/^Target: /)).toBeNull();
    rerender(card(null));
    expect(
      screen.getByText(/Target: \$1,000,000\.00 → \$1,150,000\.00/),
    ).toBeInTheDocument();
  });

  it("the balance card follows the move shown: the planned year's, else the earliest, else a move now", () => {
    // Staying ends at $1,500,000, a move now at $1,200,000 and the shown move at $1,300,000.
    const card = (
      engine: Partial<typeof engineResult>,
      year: number | null,
    ) => (
      <RelocationMetricsAndBanner
        result={result}
        engineResult={{ ...engineResult, ...engine }}
        moveYear={year}
      />
    );
    const shown = () => ({
      earliest: screen.queryByText("Portfolio at Retirement") !== null,
      planned: screen.queryByText("Balance at Retirement (Move 2030)") !== null,
      balances: screen.getByText(/^\$1,500,000\.00 → /).textContent,
    });
    const { rerender } = render(card({}, null));
    expect(shown()).toEqual({
      earliest: true,
      planned: false,
      balances: "$1,500,000.00 → $1,300,000.00",
    });
    rerender(card({ move: { year: 2030, source: "planned" } }, 2030));
    expect(shown()).toEqual({
      earliest: false,
      planned: true,
      balances: "$1,500,000.00 → $1,300,000.00",
    });
    rerender(card({ move: null, blended: null }, null));
    expect(shown()).toEqual({
      earliest: true,
      planned: false,
      balances: "$1,500,000.00 → $1,200,000.00",
    });
  });

  it("shows each calculator warning", () => {
    render(
      <RelocationMetricsAndBanner
        result={result}
        engineResult={engineResult}
        moveYear={null}
      />,
    );
    expect(screen.getByText("A calculator warning")).toBeInTheDocument();
  });

  it("adds what the engine runs left out to the warnings", () => {
    render(
      <RelocationMetricsAndBanner
        result={result}
        engineResult={{ ...engineResult, notes: ["An engine note"] }}
        moveYear={null}
      />,
    );
    expect(screen.getByText("A calculator warning")).toBeInTheDocument();
    expect(screen.getByText("An engine note")).toBeInTheDocument();
  });

  it("judges a move year by whether the plan holds, not by a balance left at retirement", () => {
    const moved = (problem: MoveProblem | null) => (
      <RelocationMetricsAndBanner
        result={result}
        engineResult={{
          ...engineResult,
          blended: { rows: [], balanceAtRetirement: 400000, problem },
        }}
        moveYear={2030}
      />
    );
    const { rerender } = render(moved("plan-fails"));
    expect(screen.getByText("Move in 2030 falls short:")).toBeInTheDocument();
    expect(screen.getByText(/your money runs out or/)).toBeInTheDocument();
    rerender(moved("purchase-draws-locked-money"));
    expect(screen.getByText("Move in 2030 falls short:")).toBeInTheDocument();
    expect(
      screen.getByText(
        "On the relocation budget from 2030, a large purchase takes locked retirement money, with an early-withdrawal penalty. The earliest viable move year is 2036.",
      ),
    ).toBeInTheDocument();
    rerender(moved("living-costs-draw-locked-money"));
    expect(
      screen.getByText(
        "On the relocation budget from 2030, living costs after the move take locked retirement money, with an early-withdrawal penalty. The earliest viable move year is 2036.",
      ),
    ).toBeInTheDocument();
    rerender(moved(null));
    expect(screen.getByText("Move in 2030 works:")).toBeInTheDocument();
    // No working years (already retired): there is no balance at retirement to name.
    expect(screen.queryByText(/leaves you with/)).toBeNull();
    // Only that a working row exists matters to the banner.
    rerender(
      <RelocationMetricsAndBanner
        result={result}
        engineResult={{
          ...engineResult,
          blended: {
            rows: [{ year: 2030 } as never],
            balanceAtRetirement: 400000,
            problem: null,
          },
        }}
        moveYear={2030}
      />,
    );
    expect(screen.getByText(/leaves you with/)).toHaveTextContent(
      "at the start of 2051",
    );
  });

  it("words each reason once, though the card and the engine both send it", () => {
    const gap = {
      kind: "year-adjustment-gap",
      year: 2030,
      gap: "no-column",
    } as const;
    const typed = {
      kind: "typed-amount-below-zero",
      side: "relocation",
      monthly: -1,
    } as const;
    render(
      <RelocationMetricsAndBanner
        result={{ ...result, reasons: [gap] }}
        engineResult={{ ...engineResult, reasons: [{ ...gap }, typed] }}
        moveYear={null}
      />,
    );
    expect(
      screen.getAllByText(/^The 2030 year adjustment names a Budget Profile/),
    ).toHaveLength(1);
    expect(
      screen.getByText(/^The Relocation Budget's custom amount/),
    ).toBeInTheDocument();
    expect(screen.getByText("A calculator warning")).toBeInTheDocument();
  });

  it("lists every reason, then the card's notes in their order, then the engine's, each once", () => {
    const noTerm = {
      kind: "large-purchase-field-read",
      name: "Boat",
      field: "loanTermYears",
      stored: 51,
      read: 50,
    } as const;
    const { container } = render(
      <RelocationMetricsAndBanner
        result={{
          ...result,
          warnings: ["A raise note", noTerm, "A rate note"],
        }}
        engineResult={{
          ...engineResult,
          reasons: [{ kind: "fi-not-reached-by-retirement", moveYear: null }],
          notes: ["An engine note", { ...noTerm }],
        }}
        moveYear={null}
      />,
    );
    const notes = [...container.querySelectorAll(".text-amber-600")];
    expect(notes.map((n) => n.textContent?.slice(0, 20))).toEqual([
      "Moving now, the port",
      "A raise note",
      'Large purchase "Boat',
      "A rate note",
      "An engine note",
    ]);
  });
});
