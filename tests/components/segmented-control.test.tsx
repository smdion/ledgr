/**
 * Tests for SegmentedControl: each size renders its class set, and the group
 * works from the keyboard.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import {
  SegmentedControl,
  segmentedClasses,
  type SegmentedLook,
} from "@/components/ui/segmented-control";

const STANDARD_ON = "bg-surface-primary text-primary font-medium shadow-sm";

// Each look's strings (group, option base, chosen, other).
const EXPECTED: Record<SegmentedLook, [string, string, string, string]> = {
  "tray-sm": [
    "bg-surface-elevated flex rounded p-0.5",
    "text-caption rounded px-2 py-0.5 transition-colors disabled:cursor-not-allowed disabled:opacity-60",
    STANDARD_ON,
    "text-muted hover:text-secondary",
  ],
  "tray-md": [
    "bg-surface-elevated inline-flex max-w-full flex-wrap gap-0.5 rounded p-0.5",
    "rounded px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-60",
    STANDARD_ON,
    "text-muted hover:text-secondary",
  ],
};

const OPTIONS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma" },
] as const;

function Group({ look }: { look?: SegmentedLook }) {
  const [value, setValue] = useState<"a" | "b" | "c">("a");
  return (
    <SegmentedControl
      look={look}
      ariaLabel="Letters"
      value={value}
      onChange={setValue}
      options={OPTIONS}
    />
  );
}

describe("SegmentedControl", () => {
  it.each(Object.entries(EXPECTED))(
    "look %s renders its classes",
    (look, [group, option, on, off]) => {
      render(<Group look={look as SegmentedLook} />);
      expect(screen.getByRole("radiogroup").className).toBe(group);
      const [chosen, other] = screen.getAllByRole("radio");
      expect(chosen!.className).toBe(`${option} ${on}`);
      expect(other!.className).toBe(`${option} ${off}`);
    },
  );

  it("spreads the options over the width with fill", () => {
    render(
      <SegmentedControl
        look="tray-md"
        fill
        ariaLabel="x"
        value="a"
        onChange={() => {}}
        options={OPTIONS}
      />,
    );
    expect(screen.getByRole("radiogroup")).toHaveClass("w-full");
    for (const radio of screen.getAllByRole("radio"))
      expect(radio).toHaveClass("flex-1");
  });

  it("is the larger tray when no look is given", () => {
    render(<Group />);
    expect(screen.getByRole("radiogroup").className).toBe(
      segmentedClasses("tray-md", false).group,
    );
  });

  it("calls onChange only for another option, unless reselect is set", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SegmentedControl
        ariaLabel="x"
        value="a"
        onChange={onChange}
        options={OPTIONS}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Alpha" }));
    expect(onChange).not.toHaveBeenCalled();
    rerender(
      <SegmentedControl
        ariaLabel="x"
        value="a"
        onChange={onChange}
        options={OPTIONS}
        reselect
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Alpha" }));
    expect(onChange).toHaveBeenCalledWith("a");
  });

  it("moves the choice and focus with the arrow keys, Home and End", () => {
    render(<Group look="tray-md" />);
    const radio = (name: string) => screen.getByRole("radio", { name });
    fireEvent.keyDown(radio("Alpha"), { key: "ArrowRight" });
    expect(radio("Beta")).toHaveAttribute("aria-checked", "true");
    expect(radio("Beta")).toHaveFocus();
    fireEvent.keyDown(radio("Beta"), { key: "ArrowDown" });
    expect(radio("Gamma")).toHaveFocus();
    fireEvent.keyDown(radio("Gamma"), { key: "ArrowDown" });
    expect(radio("Alpha")).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(radio("Alpha"), { key: "ArrowUp" });
    expect(radio("Gamma")).toHaveFocus();
    fireEvent.keyDown(radio("Gamma"), { key: "Home" });
    expect(radio("Alpha")).toHaveFocus();
    fireEvent.keyDown(radio("Alpha"), { key: "End" });
    expect(radio("Gamma")).toHaveAttribute("aria-checked", "true");
  });

  it("ignores the keys when disabled", () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        ariaLabel="x"
        value="a"
        onChange={onChange}
        options={OPTIONS}
        disabled
      />,
    );
    fireEvent.keyDown(screen.getByRole("radio", { name: "Alpha" }), {
      key: "ArrowRight",
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("lets Tab reach only the chosen option, or the first when none is", () => {
    const { rerender } = render(<Group />);
    expect(
      screen.getAllByRole("radio").map((r) => r.getAttribute("tabindex")),
    ).toEqual(["0", "-1", "-1"]);
    rerender(
      <SegmentedControl
        ariaLabel="x"
        value={7}
        onChange={vi.fn()}
        options={[
          { value: 1, label: "1" },
          { value: 2, label: "2" },
        ]}
      />,
    );
    expect(
      screen.getAllByRole("radio").map((r) => r.getAttribute("tabindex")),
    ).toEqual(["0", "-1"]);
  });
});
