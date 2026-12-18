import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FiRateSection } from "@/components/retirement/sections/fi-rate";
import { FI_SPENDING_VALUES } from "@/lib/config/fi-spending";
import { FI_SPENDING_BASIS } from "@/lib/config/display-labels";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text: string }) => <span title={text} />,
}));

let saveEdit: (v: string) => void = () => {};
vi.mock("@/components/ui/inline-edit", () => ({
  InlineEdit: (props: {
    value: string;
    onSave: (v: string) => void;
    formatDisplay?: (v: string) => string;
  }) => {
    saveEdit = props.onSave;
    return <span>{props.formatDisplay?.(props.value) ?? props.value}</span>;
  },
}));

const renderSection = (
  props: Partial<ComponentProps<typeof FiRateSection>> = {},
) =>
  render(
    <FiRateSection
      fiRate={{ rate: 0.04, isDefault: false }}
      fiSpending="todays_budget"
      setFiRate={() => {}}
      isEditable
      {...props}
    />,
  );

describe("FiRateSection", () => {
  it("shows the profile's FI rate, marked when it is the default", () => {
    const { unmount } = renderSection({
      fiRate: { rate: 0.035, isDefault: false },
    });
    expect(screen.getByText("3.50%")).toBeInTheDocument();
    unmount();
    renderSection({ fiRate: { rate: 0.04, isDefault: true } });
    expect(screen.getByText("4.00% (default)")).toBeInTheDocument();
  });

  it.each(FI_SPENDING_VALUES)(
    "its help says what the target covers on %s, as the FI card does",
    (fiSpending) => {
      renderSection({ fiSpending });
      expect(
        screen.getByTitle((title) =>
          title.includes(FI_SPENDING_BASIS[fiSpending]),
        ),
      ).toBeInTheDocument();
    },
  );

  it("saves at most 100%, the router's bound", () => {
    const setFiRate = vi.fn();
    renderSection({ setFiRate });
    saveEdit("150");
    expect(setFiRate).not.toHaveBeenCalled();
    saveEdit("100");
    expect(setFiRate).toHaveBeenCalledWith("1");
  });

  it("saves a whole percent as a decimal, and never an empty or zero rate", () => {
    const setFiRate = vi.fn();
    renderSection({ setFiRate });
    saveEdit("3.5");
    expect(setFiRate).toHaveBeenCalledWith("0.035");
    saveEdit("");
    saveEdit("0");
    expect(setFiRate).toHaveBeenCalledTimes(1);
  });

  it("shows nothing until the profile loads", () => {
    const { container } = renderSection({
      fiRate: null,
      fiSpending: undefined,
    });
    expect(container).toBeEmptyDOMElement();
  });
});
