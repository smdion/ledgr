import { useState, type ReactNode } from "react";
import {
  DisclosureButton,
  DisclosureChevron,
} from "@/components/ui/disclosure-button";

/**
 * Numbered, collapsible card for one What-If step (Paycheck → Budget → Savings).
 * Not a wizard, so the cascade between steps stays visible; `headerExtra` shows
 * the step's key figure even when collapsed.
 */
export function WhatIfStep({
  number,
  title,
  description,
  headerExtra,
  defaultExpanded = true,
  children,
}: {
  number: number;
  title: string;
  description?: string;
  /** Right-aligned content in the header row (mode tabs, leftover figure).
   *  Rendered outside the collapse toggle, so it stays visible — and its
   *  own controls (e.g. the mode picker) stay clickable — when folded. */
  headerExtra?: ReactNode;
  defaultExpanded?: boolean;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  return (
    <section className="border-default bg-surface-sunken/40 rounded-lg border p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <DisclosureButton
          open={expanded}
          onToggle={() => setExpanded((e) => !e)}
          chevron="none"
          className="flex items-start gap-2.5"
        >
          <span className="text-micro bg-solid-accent text-on-solid mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full font-semibold">
            {number}
          </span>
          <div>
            <h3 className="text-primary flex items-center gap-1 text-sm leading-tight font-semibold">
              {title}
              <DisclosureChevron open={expanded} className="text-faint" />
            </h3>
            {description && (
              <p className="text-caption text-faint mt-0.5">{description}</p>
            )}
          </div>
        </DisclosureButton>
        {headerExtra}
      </div>
      {expanded && children}
    </section>
  );
}
