"use client";

import type { ReactNode } from "react";
import { CARD_TITLE } from "./card-title";

/**
 * A page section in a card that opens from its title row ("> Title (count)  Click to expand"),
 * looking like a collapsible Card. The caller owns the open state, so a deep link can open it.
 */
export function CollapsibleSection({
  title,
  meta,
  help,
  open,
  onToggle,
  children,
  className = "",
}: {
  title: string;
  /** Small text after the title, e.g. "(327 snapshots)". */
  meta?: ReactNode;
  /** A HelpTip (or similar) after the title. */
  help?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-surface-primary border-default rounded-lg border shadow-sm ${className}`}
    >
      {/* The whole bar toggles; the title is the keyboard/screen-reader
          button, and the help icon (its own button) sits outside it. */}
      <div
        role="presentation"
        onClick={onToggle}
        className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 p-3 sm:p-4"
      >
        {/* On a phone each piece is the bar's own, so a long title keeps its line and the rest
            wraps under it. */}
        <span className="flex items-center gap-2 max-sm:contents">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            aria-expanded={open}
            className="flex items-center gap-2 text-left"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              className={`text-faint h-4 w-4 transition-transform ${open ? "rotate-90" : ""}`}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 5l7 7-7 7"
              />
            </svg>
            <span className={CARD_TITLE}>{title}</span>
          </button>
          {help && (
            <span role="presentation" onClick={(e) => e.stopPropagation()}>
              {help}
            </span>
          )}
          {meta && <span className="text-faint text-xs">{meta}</span>}
        </span>
        <span className="text-faint ml-auto text-xs" aria-hidden="true">
          {open ? "Click to collapse" : "Click to expand"}
        </span>
      </div>
      {open && <div className="px-3 pb-3 sm:px-4 sm:pb-4">{children}</div>}
    </div>
  );
}
