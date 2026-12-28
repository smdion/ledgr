/* eslint-disable no-restricted-syntax -- as unknown as builds a year row from only the facts the notice reads */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Worded } from "@/lib/config/display-labels/projection-notes";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import {
  unmetNeedNotice,
  yearNotices,
} from "@/components/retirement-projection/table/year-notices.model";
import { YearNoticesBadge } from "@/components/retirement-projection/table/year-notices-badge";
import { renderTooltip } from "@/components/retirement-projection/tooltip-renderer";
import { calculateProjection } from "@/lib/pure/engine";
import { retiree } from "../../fixtures/answer-key-simulation";

const asIs = (amount: number) => amount;

function retirementYear(facts: {
  unmetNeed?: number;
  unmetNeedMaterial?: boolean;
  penaltyAvoidedShortfall?: number;
  nonRetirementShortfall?: number;
  retirementBalance?: number;
  payLeftOut?: true;
  warnings?: string[];
}): Worded<EngineYearProjection> {
  return {
    year: 2027,
    phase: "decumulation",
    shortfallMaterialityFloor: 412,
    retirementBalance: 2_200_000,
    warnings: [],
    ...facts,
  } as unknown as Worded<EngineYearProjection>;
}

function gapYear(gapDraw: { need: number; unmetNeed: number }) {
  return {
    year: 2031,
    phase: "accumulation",
    gapDraw,
    warnings: ["Traditional withdrawal cap hit"],
  } as unknown as Worded<EngineYearProjection>;
}

describe("a year's unmet need in the table row's notices", () => {
  it("states the unmet need alone when no part explains it and money remains", () => {
    expect(
      unmetNeedNotice(
        retirementYear({ unmetNeed: 41200, unmetNeedMaterial: true }),
        asIs,
      ),
    ).toBe("$41,200.00 of this year's spending can't be funded.");
  });

  it("names an unmet need counted before tax, and words one after tax as before", () => {
    const year = (unmetNeedBasis: "before_tax" | "after_tax") =>
      unmetNeedNotice(
        {
          ...retirementYear({ unmetNeed: 12000, unmetNeedMaterial: true }),
          unmetNeedBasis,
        } as Worded<EngineYearProjection>,
        asIs,
      );
    expect(year("before_tax")).toBe(
      "$12,000.00 (before tax) of this year's spending can't be funded.",
    );
    expect(year("after_tax")).toBe(
      "$12,000.00 of this year's spending can't be funded.",
    );
  });

  it("states what penalty-locked money could cover, of it", () => {
    expect(
      unmetNeedNotice(
        retirementYear({
          unmetNeed: 24055.56,
          unmetNeedMaterial: true,
          penaltyAvoidedShortfall: 24055.56,
        }),
        asIs,
      ),
    ).toBe(
      "$24,055.56 of this year's spending can't be funded. Penalty-locked money could cover $24,055.56 of it.",
    );
  });

  it("states what Portfolio money could cover, of it", () => {
    expect(
      unmetNeedNotice(
        retirementYear({
          unmetNeed: 30000,
          unmetNeedMaterial: true,
          nonRetirementShortfall: 12000,
        }),
        asIs,
      ),
    ).toBe(
      "$30,000.00 of this year's spending can't be funded. Portfolio money could cover $12,000.00 of it.",
    );
  });

  it("states both parts, locked first, each of the whole, never added", () => {
    expect(
      unmetNeedNotice(
        retirementYear({
          unmetNeed: 5000,
          unmetNeedMaterial: true,
          penaltyAvoidedShortfall: 5000,
          nonRetirementShortfall: 5000,
        }),
        asIs,
      ),
    ).toBe(
      "$5,000.00 of this year's spending can't be funded. Penalty-locked money could cover $5,000.00 of it. Portfolio money could cover $5,000.00 of it.",
    );
  });

  it("says retirement money has run out when the plan judge would call it gone", () => {
    expect(
      unmetNeedNotice(
        retirementYear({
          unmetNeed: 98000,
          unmetNeedMaterial: true,
          retirementBalance: 0,
        }),
        asIs,
      ),
    ).toBe(
      "$98,000.00 of this year's spending can't be funded: retirement money has run out.",
    );
  });

  // Invented retiree with no retirement money and a 40,000 budget, under Constant Percentage:
  // 4% of 0 is a need of 0, yet the budget is due and nothing can be drawn.
  it("a strategy that sizes its amount from a balance of 0: the budget can't be funded", () => {
    const base = retiree({ start: 0, spend: 40_000, years: 2, inflation: 0 });
    const [first] = calculateProjection({
      ...base,
      decumulationDefaults: {
        ...base.decumulationDefaults,
        withdrawalStrategy: "constant_percentage",
      },
    }).projectionByYear;
    expect(unmetNeedNotice(first!, asIs)).toBe(
      "$40,000.00 of this year's spending can't be funded: retirement money has run out.",
    );
  });

  it("says nothing for an unmet need under the materiality floor", () => {
    expect(
      unmetNeedNotice(
        retirementYear({ unmetNeed: 0.18, unmetNeedMaterial: false }),
        asIs,
      ),
    ).toBeUndefined();
  });

  it("states a gap year's unmet need, with no cause", () => {
    expect(
      unmetNeedNotice(gapYear({ need: 60000, unmetNeed: 20000 }), asIs),
    ).toBe(
      "$20,000.00 of this year's spending can't be funded by pay or your accounts.",
    );
    expect(
      unmetNeedNotice(gapYear({ need: 60000, unmetNeed: 30 }), asIs),
    ).toBeUndefined();
  });

  it("deflates the amount as the tooltip does", () => {
    expect(
      unmetNeedNotice(
        retirementYear({ unmetNeed: 41200, unmetNeedMaterial: true }),
        (amount) => amount / 2,
      ),
    ).toBe("$20,600.00 of this year's spending can't be funded.");
  });

  it("puts the unmet need first, then the engine's warnings, in the row's badge", () => {
    const notices = yearNotices(
      gapYear({ need: 60000, unmetNeed: 20000 }),
      asIs,
    );
    expect(notices).toEqual([
      "$20,000.00 of this year's spending can't be funded by pay or your accounts.",
      "Traditional withdrawal cap hit",
    ]);
    render(
      <TooltipProvider>
        <YearNoticesBadge notices={notices} renderTooltip={renderTooltip} />
      </TooltipProvider>,
    );
    expect(screen.getByText(/2 warning/)).toBeTruthy();
  });

  it("tells a year 0 with its pay left out to set the job's end date, after the unmet need", () => {
    const year = retirementYear({
      unmetNeed: 41200,
      unmetNeedMaterial: true,
      payLeftOut: true,
      warnings: ["RMD drawn"],
    });
    expect(yearNotices(year, asIs)).toEqual([
      "$41,200.00 of this year's spending can't be funded.",
      "No job ends this year, so Ledgr treats this whole year as retired and leaves out this year's pay. To split the year, set the job's end date.",
      "RMD drawn",
    ]);
  });

  it("shows no badge for a year with no notices", () => {
    const { container } = render(
      <TooltipProvider>
        <YearNoticesBadge
          notices={yearNotices(retirementYear({}), asIs)}
          renderTooltip={renderTooltip}
        />
      </TooltipProvider>,
    );
    expect(container.textContent).toBe("");
  });
});
