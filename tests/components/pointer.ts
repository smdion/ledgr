import { act, fireEvent } from "@testing-library/react";

/**
 * One tap or click, in the order a browser fires it: focus comes with the
 * compat mousedown, after pointerup on touch and before it with a mouse.
 */
export function press(target: HTMLElement, pointerType: "touch" | "mouse") {
  fireEvent.pointerDown(target, { pointerType, button: 0 });
  if (pointerType === "mouse") act(() => target.focus());
  fireEvent.pointerUp(target, { pointerType, button: 0 });
  if (pointerType === "touch") act(() => target.focus());
  fireEvent.click(target);
}
