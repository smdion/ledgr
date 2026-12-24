import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderTooltip } from "@/components/retirement-projection/tooltip-renderer";
import { UNMET_PART_LINE } from "@/lib/config/display-labels";
import { formatCurrency } from "@/lib/utils/format";

describe("the unmet need's name in a tooltip", () => {
  it("says before tax only when the year counts it before tax", () => {
    const tip = (basis: "before_tax" | "after_tax") =>
      renderTooltip({
        kind: "money",
        header: "Total Withdrawals",
        shortfall: { amount: 12000, basis },
      });
    const { unmount } = render(<>{tip("before_tax")}</>);
    expect(screen.getByText("⚠ Unmet need (before tax)")).toBeTruthy();
    unmount();
    render(<>{tip("after_tax")}</>);
    expect(screen.getByText("⚠ Unmet need")).toBeTruthy();
  });
});

describe("the unmet need's parts in a tooltip", () => {
  it("each reads as what its money could cover, unsigned, beside the whole", () => {
    // Both parts can each be the whole unmet need: they overlap, never add.
    render(
      <>
        {renderTooltip({
          kind: "money",
          header: "Total Withdrawals",
          shortfall: {
            amount: 24055.56,
            penaltyAvoidedAmount: 24055.56,
            nonRetirementAmount: 24055.56,
          },
        })}
      </>,
    );
    expect(screen.getByText(UNMET_PART_LINE.penaltyAvoided)).toBeTruthy();
    expect(screen.getByText(UNMET_PART_LINE.nonRetirement)).toBeTruthy();
    expect(screen.getByText(`-${formatCurrency(24055.56)}`)).toBeTruthy();
    expect(screen.getAllByText(formatCurrency(24055.56))).toHaveLength(2);
  });
});
