"use client";

import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import type { BasicQuestionId } from "@/lib/config/display-labels/basic-dashboard";
import { useMilestones } from "@/lib/hooks/use-milestones";
import { NetWorthLine } from "./net-worth-line";
import { QuestionRow } from "./question-row";
import { useBasicAnswers } from "./use-basic-answers";

const GROUPS: { title: string; ids: BasicQuestionId[] }[] = [
  { title: "Now", ids: ["takeHome", "budget", "surprise"] },
  { title: "This year", ids: ["saving", "goals"] },
  { title: "Later", ids: ["moneyLasts", "independence"] },
];

/** Net worth, then each question with its answer. The ones with nothing to answer them yet go
 *  last, each with what it needs. */
export function WhereYouStandCard() {
  const milestones = useMilestones();
  const answers = useBasicAnswers(milestones);
  const needsSomething = (id: BasicQuestionId) => answers[id].kind === "needs";
  const shown = [
    ...GROUPS.map(({ title, ids }) => ({
      title,
      ids: ids.filter((id) => !needsSomething(id)),
    })),
    {
      title: "Not answered yet",
      ids: GROUPS.flatMap((g) => g.ids).filter(needsSomething),
    },
  ].filter((g) => g.ids.length > 0);

  return (
    <Card title="Where You Stand" titleAs="h2">
      <NetWorthLine milestones={milestones} />
      {shown.map(({ title, ids }) => (
        <div key={title} className="mt-4">
          <SectionHeading as="h3" className="mb-1">
            {title}
          </SectionHeading>
          {ids.map((id) => (
            <QuestionRow key={id} id={id} state={answers[id]} />
          ))}
        </div>
      ))}
    </Card>
  );
}
