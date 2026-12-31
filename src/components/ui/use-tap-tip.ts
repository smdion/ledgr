"use client";

import {
  useRef,
  useState,
  type PointerEvent,
  type SyntheticEvent,
} from "react";

/** A tap on one of these does its own work, so it opens no tip. */
const CONTROLS =
  "button, a, input, select, textarea, label, summary, [role='button']";

/**
 * A tip's open state, shared by `Tooltip` and `HelpTip`: hover and focus work as Radix does them,
 * and a tap on a touch screen opens or closes it.
 */
export function useTapTip() {
  const [open, setOpen] = useState(false);
  // On touch the tap's toggle alone opens and closes the tip: Radix's open on the tap's focus,
  // and its close on the trigger's pointerdown, would undo the toggle within the same tap.
  const touch = useRef(false);
  const pressing = useRef(false);

  const toggle = (e: SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen((was) => !was);
  };
  const release = () => {
    pressing.current = false;
  };

  return {
    open,
    setOpen,
    toggle,
    /** For a trigger that isn't a control itself: a tap toggles, a mouse click does nothing. */
    tap: (e: SyntheticEvent<HTMLElement>) => {
      const { target } = e;
      if (!touch.current || !(target instanceof Element)) return;
      // React also brings clicks here from a tip inside the trigger, which draws elsewhere.
      if (!e.currentTarget.contains(target)) return;
      if (!target.closest(CONTROLS)) toggle(e);
    },
    onOpenChange: (next: boolean) => {
      if (touch.current && (next || pressing.current)) return;
      setOpen(next);
    },
    trigger: {
      onPointerEnter: (e: PointerEvent) => {
        touch.current = e.pointerType === "touch";
      },
      onPointerDown: (e: PointerEvent) => {
        touch.current = e.pointerType === "touch";
        pressing.current = touch.current;
      },
      onPointerUp: release,
      onPointerCancel: release,
      onBlur: () => {
        touch.current = false;
      },
    },
  };
}
