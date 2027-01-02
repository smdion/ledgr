"use client";

import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { OpeningLadderRow } from "@/components/milestones/ladder-row";
import type { MilestoneExtras } from "@/components/milestones/milestone-detail";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones.types";
import {
  earlyGapWords,
  FOO_SOURCE,
  FOO_STEPS,
  stepCell,
  stepsHeadline,
  type CardFacts,
} from "@/lib/pure/advice/milestones/wealth-level-words";

/** Money Guy's nine steps in order: the habits kept today, and where the next dollar goes. */
export function OrderOfOperationsCard({
  facts,
  extrasOf,
}: {
  facts: CardFacts;
  extrasOf: (result: MilestoneResult) => MilestoneExtras;
}) {
  const { done, nextDollar } = stepsHeadline(facts);
  const gap = earlyGapWords(facts);
  return (
    <Card
      title="Financial Order of Operations"
      subtitle="Habits you keep today, in Money Guy's order"
      titleAs="h2"
      className="flex flex-col"
    >
      <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
        <p className="text-primary text-2xl font-semibold">{done}</p>
        {nextDollar && <p className="text-secondary text-sm">{nextDollar}</p>}
      </div>
      {gap && (
        <Callout tone="warn" className="mb-3">
          {gap}
        </Callout>
      )}
      <ol aria-label="Steps" className="space-y-0.5">
        {FOO_STEPS.map((step) => {
          const { result, title, state, text, isCurrent } = stepCell(
            step,
            facts,
          );
          return (
            <OpeningLadderRow
              key={step}
              result={result}
              extras={extrasOf(result)}
              label={`Step ${step}`}
              name={title}
              figure={text}
              isMet={state === "done"}
              current={
                isCurrent ? { text: "Next dollar", color: "blue" } : null
              }
            />
          );
        })}
      </ol>
      <p className="text-muted mt-auto pt-3 text-xs">{FOO_SOURCE}</p>
    </Card>
  );
}
