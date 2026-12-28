"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/**
 * A button that shows or hides the content after it: aria-expanded, and a
 * chevron that turns down while open. `chevron="none"` leaves the chevron to
 * the caller (`DisclosureChevron`), for a header with its own layout.
 */
export function DisclosureButton({
  open,
  onToggle,
  chevron = "end",
  className = "",
  children,
}: {
  open: boolean;
  onToggle: () => void;
  chevron?: "end" | "none";
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={`text-left ${className}`}
    >
      {children}
      {chevron === "end" && (
        <>
          {" "}
          <DisclosureChevron open={open} />
        </>
      )}
    </button>
  );
}

/** The disclosure's chevron: right while closed, down while open. */
export function DisclosureChevron({
  open,
  className = "",
}: {
  open: boolean;
  className?: string;
}) {
  return (
    <ChevronRight
      aria-hidden="true"
      className={`inline h-3.5 w-3.5 shrink-0 align-[-0.125em] transition-transform ${open ? "rotate-90" : ""} ${className}`}
    />
  );
}
