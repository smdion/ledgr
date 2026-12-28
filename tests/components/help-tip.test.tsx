import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { HelpTip } from "@/components/ui/help-tip";
import { pressKey } from "./keyboard";

function mount() {
  render(
    <TooltipProvider>
      <HelpTip text="Deducted before taxes." />
    </TooltipProvider>,
  );
  return screen.getByRole("button", { name: "Deducted before taxes." });
}
const tip = () => screen.queryByRole("tooltip");

describe("HelpTip", () => {
  it("is a tab stop that still shows only its ?", () => {
    const trigger = mount();
    expect(trigger).toHaveAttribute("tabindex", "0");
    expect(trigger.textContent).toBe("?");
  });

  it("keyboard focus shows the tip; blur hides it", () => {
    const trigger = mount();
    act(() => trigger.focus());
    expect(tip()).toHaveTextContent("Deducted before taxes.");
    act(() => trigger.blur());
    expect(tip()).toBeNull();
  });

  it("Escape hides the tip", () => {
    const trigger = mount();
    act(() => trigger.focus());
    expect(tip()).not.toBeNull();
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(tip()).toBeNull();
  });

  it.each([["Enter" as const], [" " as const]])(
    "%j toggles the tip, as a click does",
    (key) => {
      const trigger = mount();
      pressKey(trigger, key);
      expect(tip()).not.toBeNull();
      pressKey(trigger, key);
      expect(tip()).toBeNull();
    },
  );
});

describe("HelpTip inside another control", () => {
  it("isn't a tab stop of its own, and its click still toggles the tip", () => {
    render(
      <TooltipProvider>
        <button type="button">
          Section <HelpTip text="Inside a button." />
        </button>
      </TooltipProvider>,
    );
    const trigger = screen.getByLabelText("Inside a button.");
    expect(trigger).not.toHaveAttribute("tabindex");
    expect(trigger).not.toHaveAttribute("role");
    fireEvent.click(trigger);
    expect(tip()).not.toBeNull();
  });
});

/** One tap or click, in the order a browser fires it: focus comes with the compat mousedown,
 *  after pointerup on touch and before it with a mouse. */
function press(target: HTMLElement, pointerType: "touch" | "mouse") {
  fireEvent.pointerDown(target, { pointerType, button: 0 });
  if (pointerType === "mouse") act(() => target.focus());
  fireEvent.pointerUp(target, { pointerType, button: 0 });
  if (pointerType === "touch") act(() => target.focus());
  fireEvent.click(target);
}

describe("HelpTip on touch", () => {
  it("one tap opens it, a tap again closes it, a third opens it", () => {
    const trigger = mount();
    press(trigger, "touch");
    expect(tip()).not.toBeNull();
    press(trigger, "touch");
    expect(tip()).toBeNull();
    press(trigger, "touch");
    expect(tip()).not.toBeNull();
  });

  it("a tap outside closes it", async () => {
    const trigger = mount();
    press(trigger, "touch");
    expect(tip()).not.toBeNull();
    // The tip listens for a press outside from the tick after it opens.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    fireEvent.pointerDown(document.body, { pointerType: "touch", button: 0 });
    expect(tip()).toBeNull();
  });

  it("a mouse click still opens it", () => {
    const trigger = mount();
    press(trigger, "mouse");
    expect(tip()).not.toBeNull();
  });
});

describe("HelpTip's size", () => {
  it("is held to the screen's width and height, whatever width it asks for", () => {
    render(
      <TooltipProvider>
        <HelpTip text="A wide tip." maxWidth={460} />
      </TooltipProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "A wide tip." }));
    const body = screen
      .getAllByText("A wide tip.")
      .find((el) => el.classList.contains("overflow-y-auto"))!;
    expect(body).toHaveClass("max-h-[calc(100vh-44px)]");
    const content = body.parentElement!;
    expect(content.style.maxWidth).toBe("min(460px, calc(100vw - 24px))");
  });
});
