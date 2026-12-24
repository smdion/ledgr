import React from "react";
import { SectionHeading } from "@/components/ui/section-heading";

/** A Paycheck card section title; `note` says where the section's edits
 *  save (from resolvePaycheckEditTarget), on a line of its own. */
export function SectionHeader({
  children,
  note,
}: {
  children: React.ReactNode;
  note?: string;
}) {
  return (
    <div className="space-y-0.5">
      <SectionHeading className="flex items-center gap-2">
        <span className="bg-surface-strong h-px flex-1" />
        <span className="shrink-0">{children}</span>
        <span className="bg-surface-strong h-px flex-1" />
      </SectionHeading>
      {note && (
        <p className="text-caption text-faint text-center normal-case">
          {note}
        </p>
      )}
    </div>
  );
}
