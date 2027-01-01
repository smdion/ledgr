/** A shared tip opens on a tap, and leaves a control's own tap and the mouse alone. */
import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Tooltip, TooltipProvider } from "@/components/ui/tooltip";
import { press } from "./pointer";

const tip = () => screen.queryByRole("tooltip");
const show = (node: React.ReactNode) =>
  render(<TooltipProvider>{node}</TooltipProvider>);

describe("Tooltip on touch", () => {
  it("a tap opens it, a tap again closes it, and the row under it doesn't act", () => {
    const onRow = vi.fn();
    show(
      <div onClick={onRow}>
        <Tooltip content="Cash and investments">
          <span>$1,000</span>
        </Tooltip>
      </div>,
    );
    const trigger = screen.getByText("$1,000");
    press(trigger, "touch");
    expect(tip()).toHaveTextContent("Cash and investments");
    press(trigger, "touch");
    expect(tip()).toBeNull();
    expect(onRow).not.toHaveBeenCalled();
  });

  it("a tap outside closes it", async () => {
    show(
      <Tooltip content="Cash and investments">
        <span>$1,000</span>
      </Tooltip>,
    );
    press(screen.getByText("$1,000"), "touch");
    // The tip listens for a press outside from the tick after it opens.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    fireEvent.pointerDown(document.body, { pointerType: "touch", button: 0 });
    expect(tip()).toBeNull();
  });

  it("a drag that starts on it doesn't hold it open", async () => {
    show(
      <Tooltip content="Cash and investments">
        <span>$1,000</span>
      </Tooltip>,
    );
    const trigger = screen.getByText("$1,000");
    press(trigger, "touch");
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    fireEvent.pointerDown(trigger, { pointerType: "touch", button: 0 });
    fireEvent.pointerCancel(trigger, { pointerType: "touch" });
    fireEvent.pointerDown(document.body, { pointerType: "touch", button: 0 });
    expect(tip()).toBeNull();
  });

  it("a tap on a button does the button's work and opens no tip", () => {
    const onClick = vi.fn();
    show(
      <Tooltip content="Opens the notes">
        <button type="button" onClick={onClick}>
          Notes
        </button>
      </Tooltip>,
    );
    press(screen.getByRole("button"), "touch");
    expect(onClick).toHaveBeenCalledOnce();
    expect(tip()).toBeNull();
  });

  it("of a tip inside another tip's trigger, only the inner one opens", () => {
    show(
      <Tooltip content="Ages that year">
        <div>
          2031
          <Tooltip content="Partial year">
            <span>*</span>
          </Tooltip>
        </div>
      </Tooltip>,
    );
    press(screen.getByText("*"), "touch");
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    expect(tip()).toHaveTextContent("Partial year");
  });
});

describe("Tooltip with a mouse", () => {
  it("a click opens nothing and reaches the row under it", () => {
    const onRow = vi.fn();
    show(
      <div onClick={onRow}>
        <Tooltip content="Cash and investments">
          <span>$1,000</span>
        </Tooltip>
      </div>,
    );
    press(screen.getByText("$1,000"), "mouse");
    expect(tip()).toBeNull();
    expect(onRow).toHaveBeenCalledOnce();
  });
});
