import type { RouterOutputs } from "@/lib/trpc";
import { STATUS_COLORS } from "@/lib/utils/colors";
import { formatRelativeTime, formatSuccessPercent } from "@/lib/utils/format";
import { COAST_FIRE_RUN_LABELS } from "@/lib/config/display-labels/coast-fire-run";

type CoastFireReading = RouterOutputs["projection"]["readings"]["getCoastFire"];

/** One simulated rate: its lead, the rate coloured by whether it passes, and a tail. */
function RateLine({
  lead,
  rate,
  passes,
  tail,
}: {
  lead: string;
  rate: number;
  passes: boolean;
  tail: string;
}) {
  const color = passes
    ? STATUS_COLORS.green.text
    : rate >= 0.7
      ? STATUS_COLORS.amber.text
      : STATUS_COLORS.red.text;
  return (
    <div>
      <span className="text-faint">{lead}</span>
      <span className={`font-semibold ${color}`}>
        {formatSuccessPercent(rate)} simulated
      </span>
      <span className="text-faint ml-1">{tail}</span>
    </div>
  );
}

/** The simulated detail: a found year's simulated rate first, then stopping today's
 *  (retired: the plan's) rate. */
export function SimulatedDetail({
  simulated,
  answer,
}: {
  simulated: Extract<CoastFireReading["simulated"], { ranAt: unknown }>;
  answer: CoastFireReading["simulatedAnswer"];
}) {
  // The answer decides passing: a rate can reach the bar while the first-year need fails.
  const passes = answer === "today" || answer === "retiredPlanHolds";
  const retired =
    answer === "retiredPlanHolds" || answer === "retiredPlanFails";
  // A found year leads with its own rate (it passed the search), then today's.
  const found = answer && typeof answer !== "string" ? answer : null;
  const leads = COAST_FIRE_RUN_LABELS.rateLeads;
  let tail = passes ? "✓" : "";
  if (answer === "retiredPlanFails") tail = "— plan doesn't pass";
  else if (answer === "unreachable") tail = "— not reachable";

  return (
    <div className="text-caption leading-tight">
      {found && (
        <RateLine
          lead={leads.year(found.label)}
          rate={simulated.successRate}
          passes
          tail="✓"
        />
      )}
      <RateLine
        lead={retired ? leads.retired : leads.today}
        rate={simulated.stopNowSuccessRate}
        passes={passes}
        tail={tail}
      />
      {simulated.ranAt && (
        <div className="text-faint mt-0.5">
          {COAST_FIRE_RUN_LABELS.lastRun(formatRelativeTime(simulated.ranAt))}
        </div>
      )}
    </div>
  );
}
