"use client";

import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { useTapTip } from "./use-tap-tip";

/**
 * Always-dark tooltip surface in both themes (slate is not theme-remapped); custom tooltips (e.g.
 * Recharts) reuse it. Text inside must read on slate-900 and slate-700 without `--c-*` colors;
 * see retirement-projection/projection-display.ts's `tipColorClass`.
 */
export const TOOLTIP_SURFACE_CLASSES =
  "rounded-lg bg-slate-900 dark:bg-slate-700 px-3.5 py-2.5 text-label leading-relaxed text-slate-100 shadow-xl";

/** A tip's width: at most `maxWidth`, and never wider than the screen less the 12px collision
 *  padding each side. */
export const tipWidth = (maxWidth: number): React.CSSProperties => ({
  maxWidth: `min(${maxWidth}px, calc(100vw - 24px))`,
});

/** A tip's text box: no taller than the screen less the padding and the tip's own, else it
 *  scrolls. Inside the tip, so the arrow isn't clipped. */
export const TIP_BODY_CLASSES = "max-h-[calc(100vh-44px)] overflow-y-auto";

/** Radix-based tooltip: `content` (text or rich JSX) or `lines` (one line per string). It opens on
 *  hover and focus, and on a tap where the trigger isn't a control with a tap of its own. */
export function Tooltip({
  children,
  content,
  lines,
  side = "top",
  align = "center",
  delayDuration = 200,
  maxWidth = 320,
}: {
  children: React.ReactNode;
  content?: React.ReactNode;
  lines?: (string | React.ReactNode)[];
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  delayDuration?: number;
  maxWidth?: number;
}) {
  const tip = useTapTip();
  const resolvedContent =
    content ??
    (lines && lines.length > 0 ? (
      <div className="flex flex-col gap-0.5">
        {lines.map((line, i) => (
          <div key={typeof line === "string" ? line : `line-${i}`}>{line}</div>
        ))}
      </div>
    ) : null);

  if (!resolvedContent) return <>{children}</>;

  return (
    <TooltipPrimitive.Root
      delayDuration={delayDuration}
      open={tip.open}
      onOpenChange={tip.onOpenChange}
    >
      <TooltipPrimitive.Trigger asChild {...tip.trigger} onClick={tip.tap}>
        {children}
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          align={align}
          sideOffset={6}
          avoidCollisions
          collisionPadding={12}
          className={`z-[9999] ${TOOLTIP_SURFACE_CLASSES} animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95`}
          style={tipWidth(maxWidth)}
        >
          <div className={TIP_BODY_CLASSES}>{resolvedContent}</div>
          <TooltipPrimitive.Arrow className="fill-slate-900 dark:fill-slate-700" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/** Wrap the app with this provider to enable tooltips globally. */
export const TooltipProvider = TooltipPrimitive.Provider;
