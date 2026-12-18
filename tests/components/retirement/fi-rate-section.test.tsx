import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FiRateSection } from "@/components/retirement/sections/fi-rate";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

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

describe("FiRateSection", () => {
  it("shows the profile's FI rate, marked when it is the default", () => {
    const { unmount } = render(
      <FiRateSection
        fiRate={{ rate: 0.035, isDefault: false }}
        setFiRate={() => {}}
        isEditable
      />,
    );
    expect(screen.getByText("3.50%")).toBeInTheDocument();
    unmount();
    render(
      <FiRateSection
        fiRate={{ rate: 0.04, isDefault: true }}
        setFiRate={() => {}}
        isEditable
      />,
    );
    expect(screen.getByText("4.00% (default)")).toBeInTheDocument();
  });

  it("saves at most 100%, the router's bound", () => {
    const setFiRate = vi.fn();
    render(
      <FiRateSection
        fiRate={{ rate: 0.04, isDefault: false }}
        setFiRate={setFiRate}
        isEditable
      />,
    );
    saveEdit("150");
    expect(setFiRate).not.toHaveBeenCalled();
    saveEdit("100");
    expect(setFiRate).toHaveBeenCalledWith("1");
  });

  it("saves a whole percent as a decimal, and never an empty or zero rate", () => {
    const setFiRate = vi.fn();
    render(
      <FiRateSection
        fiRate={{ rate: 0.04, isDefault: false }}
        setFiRate={setFiRate}
        isEditable
      />,
    );
    saveEdit("3.5");
    expect(setFiRate).toHaveBeenCalledWith("0.035");
    saveEdit("");
    saveEdit("0");
    expect(setFiRate).toHaveBeenCalledTimes(1);
  });

  it("shows nothing until the profile loads", () => {
    const { container } = render(
      <FiRateSection fiRate={null} setFiRate={() => {}} isEditable />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
