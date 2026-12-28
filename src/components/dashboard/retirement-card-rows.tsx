/** The retirement card's rows: fixed-return withdrawal, Coast FIRE, the last simulation run. */
import { coastFireLabel, coastFireSimulatedNote } from "./coast-fire-label";
import { RETIREMENT_CARD_TEXT } from "@/lib/config/display-labels/dashboard";
import { runningStrategyName } from "@/lib/config/withdrawal-strategy-names";
import { focusHref } from "@/lib/config/focus-topics";
import { FocusLink } from "@/components/ui/focus-link";
import { HelpTip } from "@/components/ui/help-tip";
import { formatCurrency, formatRelativeTime } from "@/lib/utils/format";
import type { RouterOutputs } from "@/lib/trpc";
import type { useDashboardProjection } from "@/lib/hooks/use-dashboard-projection";

type Readings = RouterOutputs["projection"]["readings"];

/** The fixed-return withdrawal row, with the active strategy's name. */
export function renderWithdrawalRow(
  settings: Extract<
    NonNullable<ReturnType<typeof useDashboardProjection>["data"]>,
    { settings: unknown }
  >["settings"],
  sustainableWithdrawal: number,
) {
  const strategyKey = settings.withdrawalStrategy as string | undefined;
  const strategy = runningStrategyName(strategyKey ?? "");
  const strategyLabel = strategy.label;
  const isDynamic = !strategy.noSpendingRule;
  return (
    <div className="flex justify-between" data-reading="withdrawal">
      <span className="text-muted">
        {RETIREMENT_CARD_TEXT.withdrawal}
        <HelpTip
          text={RETIREMENT_CARD_TEXT.withdrawalHelp(strategyLabel, isDynamic)}
          learnMoreHref="/retirement/decumulation-methodology"
        />
      </span>
      <span className="text-primary">
        {formatCurrency(sustainableWithdrawal)}/yr
        <span className="text-caption text-faint ml-1">
          ({strategyLabel}
          {isDynamic ? ", varies" : ""})
        </span>
      </span>
    </div>
  );
}

/** The Coast FIRE row: the Retirement card's headline, and the Simulation's own answer. */
export function renderCoastFireRow(reading: Readings["getCoastFire"]) {
  return (
    <div className="flex justify-between">
      <span className="text-muted">
        Coast FIRE
        <HelpTip
          text={RETIREMENT_CARD_TEXT.coastFireHelp}
          learnMoreHref={focusHref({ topic: "retirementProjection" })}
        />
      </span>
      <FocusLink
        focus={{ topic: "retirementProjection" }}
        className="text-primary hover:underline"
      >
        {coastFireLabel(reading)}
        <span className="text-caption text-faint ml-1">
          {coastFireSimulatedNote(reading)}
        </span>
      </FocusLink>
    </div>
  );
}

/** When the last simulation ran, when one has. */
export function renderLastRunRow(
  nestEgg: Readings["getNestEgg"] | undefined,
  coastFire: Readings["getCoastFire"] | undefined,
) {
  const lastRunAt = [nestEgg?.simulated, coastFire?.simulated]
    .map((run) => run && "ranAt" in run && run.ranAt)
    .filter((v): v is string => !!v)
    .sort()
    .at(-1);
  if (!lastRunAt) return null;
  return (
    <div className="flex justify-between">
      <span className="text-muted">{RETIREMENT_CARD_TEXT.lastRun}</span>
      <span className="text-faint">{formatRelativeTime(lastRunAt)}</span>
    </div>
  );
}
