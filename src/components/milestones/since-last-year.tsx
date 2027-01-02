import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { sinceLastYear } from "@/lib/pure/advice/milestones/milestone-summaries";
import type { MilestoneInput } from "@/lib/pure/advice/milestones/milestones.types";
import {
  formatCurrency,
  formatNumber,
  formatWealthScore,
} from "@/lib/utils/format";

/** The last closed year's figures next to now's, on one line. */
export function SinceLastYear({ years }: Pick<MilestoneInput, "years">) {
  const since = sinceLastYear(years);
  if (!since)
    return (
      <p className="text-muted text-sm">
        Close a year on the Performance page to compare against it.
      </p>
    );
  const multiple = (value: number) => `${formatNumber(value, 1)}×`;
  const figures: [string, [string, string]][] = [
    [
      "Net worth",
      [
        formatCurrency(since.netWorth[0], 0),
        formatCurrency(since.netWorth[1], 0),
      ],
    ],
  ];
  if (since.liquidMultiple)
    figures.push([
      "Liquid ÷ income",
      [multiple(since.liquidMultiple[0]), multiple(since.liquidMultiple[1])],
    ]);
  if (since.wealthScore)
    figures.push([
      "Wealth Score",
      [
        formatWealthScore(since.wealthScore[0]),
        formatWealthScore(since.wealthScore[1]),
      ],
    ]);
  return (
    <Card>
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1">
        <SectionHeading as="h3">Since {since.fromYear}</SectionHeading>
        <dl className="flex flex-wrap gap-x-8 gap-y-1 text-sm">
          {figures.map(([name, [before, now]]) => (
            <div key={name} className="flex gap-2">
              <dt className="text-muted">{name}</dt>
              <dd className="tabular-nums">
                {before} →{" "}
                <span className="text-primary font-medium">{now}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Card>
  );
}
