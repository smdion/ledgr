"use client";

import type { ReactNode } from "react";
import { BalancedColumns } from "@/components/ui/balanced-columns";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { SectionHeading } from "@/components/ui/section-heading";
import { MILESTONE_GROUPS } from "@/lib/config/milestones";
import { useFocusReveal } from "@/lib/hooks/use-focus";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones.types";

/** Milestones there is nothing to show for yet: one line that names them and opens into their
 *  rows, by group. A link to one of them opens it. */
export function FoldedMilestones({
  title,
  rows,
  renderRow,
}: {
  title: string;
  rows: readonly MilestoneResult[];
  renderRow: (row: MilestoneResult) => ReactNode;
}) {
  const [open, setOpen] = useFocusReveal("milestone", ({ milestoneId }) =>
    rows.some((r) => r.id === milestoneId),
  );
  if (rows.length === 0) return null;
  return (
    <CollapsibleSection
      title={`${title} (${rows.length})`}
      meta={open ? null : rows.map((r) => r.title).join(", ")}
      open={open}
      onToggle={() => setOpen(!open)}
    >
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
                  <ul>{inGroup.map(renderRow)}</ul>
                </section>
              ),
            },
          ];
        })}
      />
    </CollapsibleSection>
  );
}
