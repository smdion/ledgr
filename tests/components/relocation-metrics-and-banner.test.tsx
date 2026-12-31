/**
 * The Relocation tool's three effects: the FI target and FI year cards, the
 * banner on whether the money lasts, and the notes under them.
 */
import { describe, it, expect, vi } from "vitest";
import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import { RelocationMetricsAndBanner } from "@/components/tools/relocation/metrics-and-banner";
import type { MoveProblem } from "@/lib/config/relocation-reasons";
import {
  RELOCATION_DOLLARS,
  RETIREMENT_SPENDS_ITS_BUDGET,
} from "@/lib/config/display-labels/relocation";
import { STATE_TAX_NOT_COVERED } from "@/lib/config/plan-exclusions";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

type Props = ComponentProps<typeof RelocationMetricsAndBanner>;
type Engine = NonNullable<Props["engineResult"]>;

const workingYear: Engine["projectionRows"][number] = {
  year: 2026,
  age: 40,
  currentContribution: 0,
  currentBalance: 0,
  relocationContribution: 0,
  relocationBalance: 0,
  delta: 0,
  relocationExpenses: 0,
  hasAdjustment: false,
  largePurchaseImpact: 0,
};

const engineResult: Engine = {
  relocationFiTarget: 1200000,
  currentFiTarget: 1000000,
  fiTargetAdded: 200000,
  isViableNow: false,
  earliestRelocateAge: 50,
  earliestRelocateYear: 2036,
  retirementYear: 2051,
  recommendedPortfolioToRelocate: 900000,
  projectionRows: [workingYear],
  blended: { rows: [], balanceAtRetirement: 1300000, problem: null },
  move: { year: 2036, source: "earliest" },
  currentFiYear: 2044,
  relocationFiYear: null,
  notes: [],
  reasons: [],
};

const page = (
  engine: Partial<Engine> | null | undefined = {},
  props: Partial<Props> = {},
) => (
  <RelocationMetricsAndBanner
    payNotes={["A raise note"]}
    engineResult={engine && { ...engineResult, ...engine }}
    moveYear={null}
    {...props}
  />
);

describe("RelocationMetricsAndBanner", () => {
  it("shows the move's effect on the FI target and the FI year, and says the dollars once", () => {
    render(page());
    expect(screen.getByText("+$200,000.00")).toBeInTheDocument();
    expect(
      screen.getByText("$1,000,000.00 → $1,200,000.00"),
    ).toBeInTheDocument();
    expect(screen.getByText("2044 → not before 2051")).toBeInTheDocument();
    expect(screen.getByText("You plan to retire in 2051.")).toBeInTheDocument();
    for (const line of [
      RELOCATION_DOLLARS,
      STATE_TAX_NOT_COVERED,
      RETIREMENT_SPENDS_ITS_BUDGET,
    ])
      expect(screen.getByText(line)).toBeInTheDocument();
  });

  it("a household already retired has no FI year to move", () => {
    render(page({ projectionRows: [] }));
    expect(screen.getByText("Already retired")).toBeInTheDocument();
    expect(screen.queryByText(/not before/)).toBeNull();
  });

  it("with no planned year, recommends the earliest move instead of judging a typed one", () => {
    render(page());
    expect(screen.getByText("Recommendation:")).toBeInTheDocument();
    expect(screen.getByText("$900,000.00")).toBeInTheDocument();
    expect(screen.queryByText(/^Move in /)).toBeNull();
  });

  it.each([
    {
      who: "still working",
      rows: [workingYear],
      ready:
        "Ready to relocate: With your current investments of $900,000.00 and the relocation budget, your money lasts through retirement, from 2051.",
      none: "Warning: No move year works. On the relocation budget, your money runs out, a year's spending goes unmet, or a large purchase or your living costs take locked retirement money. Spend less, save more, or retire later.",
    },
    {
      who: "already retired",
      rows: [],
      ready:
        "Ready to relocate: With your current investments of $900,000.00, your money lasts through retirement, from 2051.",
      none: "Warning: No move year works. Your money runs out, a year's spending goes unmet, or a large purchase or your living costs take locked retirement money. Spend less.",
    },
  ])(
    "with no planned year, words the answer for a household $who",
    ({ rows, ready, none }) => {
      const banner = (label: string) =>
        screen.getByText(label).parentElement!.textContent;
      const { rerender } = render(
        page({ projectionRows: rows, isViableNow: true }),
      );
      expect(banner("Ready to relocate:")).toBe(ready);
      rerender(
        page({
          projectionRows: rows,
          earliestRelocateAge: null,
          earliestRelocateYear: null,
        }),
      );
      expect(banner("Warning:")).toBe(none);
    },
  );

  it.each([
    {
      who: "still working",
      rows: [workingYear],
      help: "Spend less, save more, or retire later.",
    },
    { who: "already retired", rows: [], help: "Spend less." },
  ])(
    "when a planned move fails and no later year works, says what would help a household $who",
    ({ rows, help }) => {
      render(
        page(
          {
            projectionRows: rows,
            earliestRelocateAge: null,
            earliestRelocateYear: null,
            blended: {
              rows: [],
              balanceAtRetirement: 400000,
              problem: "plan-fails",
            },
          },
          { moveYear: 2030 },
        ),
      );
      expect(
        screen.getByText("Move in 2030 falls short:").parentElement!
          .textContent,
      ).toBe(
        `Move in 2030 falls short: After a move in 2030, your money runs out or a year's spending goes unmet. ${help}`,
      );
    },
  );

  it("a side Social Security covers shows no target", () => {
    render(page({ currentFiTarget: null, fiTargetAdded: 1200000 }));
    expect(screen.getByText("+$1,200,000.00")).toBeInTheDocument();
    expect(
      screen.getByText("covered by Social Security → $1,200,000.00"),
    ).toBeInTheDocument();
  });

  it("the cards wait for the projection; with none, they show no figure", () => {
    const { container, rerender } = render(page(null));
    rerender(
      <RelocationMetricsAndBanner
        payNotes={[]}
        engineResult={undefined}
        moveYear={null}
      />,
    );
    expect(screen.queryAllByText("—")).toHaveLength(0);
    rerender(page(null));
    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(container.textContent).not.toMatch(/→/);
  });

  it("adds what the engine runs left out to the notes", () => {
    render(page({ notes: ["An engine note"] }));
    expect(screen.getByText("A raise note")).toBeInTheDocument();
    expect(screen.getByText("An engine note")).toBeInTheDocument();
  });

  it("judges a move year by whether the plan holds, not by a balance left at retirement", () => {
    const moved = (
      problem: MoveProblem | null,
      rows: NonNullable<Engine["blended"]>["rows"] = [],
    ) =>
      page(
        { blended: { rows, balanceAtRetirement: 400000, problem } },
        { moveYear: 2030 },
      );
    const { rerender } = render(moved("plan-fails"));
    expect(screen.getByText("Move in 2030 falls short:")).toBeInTheDocument();
    expect(screen.getByText(/your money runs out or/)).toBeInTheDocument();
    rerender(moved("purchase-draws-locked-money"));
    expect(screen.getByText("Move in 2030 falls short:")).toBeInTheDocument();
    expect(
      screen.getByText(
        "After a move in 2030, a large purchase takes locked retirement money, with an early-withdrawal penalty. The earliest viable move year is 2036.",
      ),
    ).toBeInTheDocument();
    rerender(moved("living-costs-draw-locked-money"));
    expect(
      screen.getByText(
        "After a move in 2030, living costs after the move take locked retirement money, with an early-withdrawal penalty. The earliest viable move year is 2036.",
      ),
    ).toBeInTheDocument();
    rerender(moved(null));
    expect(screen.getByText("Move in 2030 works:")).toBeInTheDocument();
    // No working years (already retired): there is no balance at retirement to name.
    expect(screen.queryByText(/leaves you with/)).toBeNull();
    expect(
      screen.getByText(
        "your money lasts through retirement on your Retirement budget.",
      ),
    ).toBeInTheDocument();
    // Only that a working row exists matters to the banner.
    rerender(moved(null, [{ year: 2030 } as never]));
    expect(screen.getByText(/leaves you with/)).toHaveTextContent(
      "at the start of 2051",
    );
  });

  it("lists every reason, then the pay notes, then the engine's notes, each once", () => {
    const readTerm = {
      kind: "large-purchase-field-read",
      name: "Boat",
      field: "loanTermYears",
      stored: 51,
      read: 50,
    } as const;
    render(
      page(
        {
          reasons: [
            { kind: "fi-not-reached-by-retirement", moveYear: null },
            { kind: "fi-not-reached-by-retirement", moveYear: null },
          ],
          notes: ["An engine note", "A raise note", readTerm],
        },
        { payNotes: ["A raise note"] },
      ),
    );
    const notes = [
      ...screen
        .getByText("An engine note")
        .parentElement!.querySelectorAll("p"),
    ];
    expect(notes.map((n) => n.textContent?.slice(0, 20))).toEqual([
      "Moving now, your inv",
      "A raise note",
      "An engine note",
      'Large purchase "Boat',
    ]);
  });
});
