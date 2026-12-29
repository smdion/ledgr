import type { ContributionCardProps } from "../paycheck/types";
import { Toggle } from "@/components/ui/toggle";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import {
  autoMaxView,
  type AutoMaxTarget,
} from "@/lib/pure/contributions/auto-max";

type AutoMaxProps = {
  contribution: ContributionCardProps["contrib"];
  annualLimit: ContributionCardProps["annualLimit"];
  readOnly: ContributionCardProps["readOnly"];
  onToggleAutoMax: NonNullable<ContributionCardProps["onToggleAutoMax"]>;
};

type Preview = {
  label: string;
  current: string;
  target: string;
  wouldChange: boolean;
};

/** The preview's text for a contribution that fills the room left. */
function targetPreview(t: AutoMaxTarget): Preview {
  const { wouldChange } = t;
  const yearly = (perUnit: string, thisYear: number) =>
    `${perUnit} (${formatCurrency(thisYear, 0)} this year)`;
  // Whole percents round down: say what the target leaves under the limit.
  const under =
    t.underLimitThisYear >= 1
      ? `, ${formatCurrency(t.underLimitThisYear, 0)} under the limit`
      : "";
  switch (t.method) {
    case "percent_of_salary":
      return {
        label: `${t.target}% of salary`,
        current: yearly(`${t.current}%`, t.currentThisYear),
        target: `${yearly(`${t.target}%`, t.targetThisYear)}${under}`,
        wouldChange,
      };
    case "fixed_per_period":
      return {
        label: `${formatCurrency(t.target)}/paycheck`,
        current: yearly(
          `${formatCurrency(t.current)}/paycheck`,
          t.currentThisYear,
        ),
        target: yearly(
          `${formatCurrency(t.target)}/paycheck`,
          t.targetThisYear,
        ),
        wouldChange,
      };
    case "fixed_monthly":
      return {
        label: `${formatCurrency(t.target)}/month`,
        current: yearly(
          `${formatCurrency(t.current)}/month`,
          t.currentThisYear,
        ),
        target: yearly(`${formatCurrency(t.target)}/month`, t.targetThisYear),
        wouldChange,
      };
    case "fixed_annual":
      return {
        label: formatCurrency(t.target),
        current: `${formatCurrency(t.currentThisYear, 0)} this year`,
        target: `${formatCurrency(t.targetThisYear, 0)} this year`,
        wouldChange,
      };
  }
}

/** The line under an auto-maxed contribution: its value, what it puts in this
 *  year, and the limit when the caller gives one. */
function autoMaxedLine(
  method: string,
  currentValue: number,
  currentThisYear: number | undefined,
  annualLimit: ContributionCardProps["annualLimit"],
): string {
  const toward =
    annualLimit === undefined
      ? ""
      : ` toward ${formatCurrency(annualLimit, 0)} limit`;
  // Without the cap pass's unit the money this year is unknown: the line names the value only.
  const thisYear =
    currentThisYear === undefined
      ? ""
      : ` (${formatCurrency(currentThisYear, 0)} this year${toward})`;
  if (method === "percent_of_salary")
    return `Set to ${formatPercent(currentValue / 100)} of salary${thisYear}`;
  if (method === "fixed_per_period")
    return `Set to ${formatCurrency(currentValue)}/paycheck${thisYear}`;
  if (method === "fixed_monthly")
    return `Set to ${formatCurrency(currentValue)}/month${thisYear}`;
  return `Set to ${formatCurrency(currentValue, 0)}${thisYear}`;
}

/** The IRS-limit card's auto-max toggle and its preview. */
export function AutoMax({
  contribution: c,
  annualLimit,
  readOnly,
  onToggleAutoMax,
}: AutoMaxProps) {
  const currentValue = Number(c.contributionValue);
  const view = autoMaxView({ row: c });
  if (!view.hasIrsLimit) return null;
  const automaxPreview: Preview | null = view.target
    ? targetPreview(view.target)
    : view.limitUsedByOthers
      ? {
          label: "$0",
          current:
            c.contributionMethod === "percent_of_salary"
              ? `${currentValue}%`
              : formatCurrency(currentValue),
          target: "$0 (limit fully used by other account)",
          wouldChange: currentValue > 0,
        }
      : null;

  return (
    <div className="border-subtle mt-2 border-t pt-2">
      <div className="flex items-center gap-2">
        <Toggle
          isChecked={c.autoMaximize}
          onChange={(v) =>
            onToggleAutoMax(c.id, v, v ? view.target?.target : undefined)
          }
          label="Auto-max"
          size="xs"
          disabled={readOnly}
        />
        {automaxPreview && !c.autoMaximize && (
          <span className="text-caption text-faint">
            &rarr; {automaxPreview.label}
          </span>
        )}
      </div>
      {!c.autoMaximize && automaxPreview && automaxPreview.wouldChange && (
        <div className="text-caption mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1">
          <div className="flex justify-between">
            <span className="text-muted">Current:</span>
            <span className="text-secondary">{automaxPreview.current}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium text-amber-600">Auto-max:</span>
            <span className="font-medium text-amber-700">
              {automaxPreview.target}
            </span>
          </div>
          {annualLimit !== undefined && (
            <p className="text-faint mt-0.5">
              IRS limit: {formatCurrency(annualLimit)}/yr
            </p>
          )}
        </div>
      )}
      {!c.autoMaximize && automaxPreview && !automaxPreview.wouldChange && (
        <p className="text-caption mt-1 text-green-600">
          Already at max — no change needed
        </p>
      )}
      {c.autoMaximize && c.yearUnit !== 0 && (
        <p className="text-caption mt-1 text-green-600">
          {autoMaxedLine(
            c.contributionMethod,
            currentValue,
            view.currentThisYear,
            annualLimit,
          )}
        </p>
      )}
    </div>
  );
}
