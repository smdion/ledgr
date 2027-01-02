"use client";

import type { ReactNode } from "react";
import { BalancedColumns } from "@/components/ui/balanced-columns";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { SectionHeading } from "@/components/ui/section-heading";
import { MILESTONE_GROUPS } from "@/lib/config/milestones";
import { useFocusReveal } from "@/lib/hooks/use-focus";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones";

/** Milestones that need no work now: one line that opens into their rows, by group. A link to one
 *  of them opens it. */
export function FoldedMilestones({
  title,
  summary,
  rows,
  renderRow,
  children,
}: {
  title: string;
  /** What the closed line says after the count. */
  summary: string | null;
  rows: readonly MilestoneResult[];
  renderRow: (row: MilestoneResult) => ReactNode;
  /** Shown above the rows. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useFocusReveal("milestone", ({ milestoneId }) =>
    rows.some((r) => r.id === milestoneId),
  );
  if (rows.length === 0 && !children) return null;
  return (
    <CollapsibleSection
      title={`${title} (${rows.length})`}
      meta={open ? null : summary}
      open={open}
      onToggle={() => setOpen(!open)}
    >
      {children}
      <BalancedColumns
        items={MILESTONE_GROUPS.flatMap((group) => {
          const inGroup = rows.filter((r) => r.group === group.key);
          if (inGroup.length === 0) return [];
          return [
            {
              key: group.key,
              weight: 1 + inGroup.length,
              node: (
                <section>
                  <SectionHeading className="mb-1">
                    {group.title}
                  </SectionHeading>
                  {inGroup.map(renderRow)}
                </section>
              ),
            },
          ];
        })}
      />
    </CollapsibleSection>
  );
}
