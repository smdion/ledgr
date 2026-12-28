import type { RouterOutputs } from "@/lib/trpc";
import { STATUS_COLORS } from "@/lib/utils/colors";
import { formatRelativeTime, formatSuccessPercent } from "@/lib/utils/format";
import { COAST_FIRE_RUN_LABELS } from "@/lib/config/display-labels/coast-fire-run";

type CoastFireReading = RouterOutputs["projection"]["readings"]["getCoastFire"];

/** One simulated rate: its lead, the rate in its tone, and a tail. */
function RateLine({
  lead,
  rate,
  tone,
  tail,
}: {
  lead: string;
  rate: number;
  tone: "green" | "amber" | "red";
  tail: string;
}) {
  return (
    <div>
      <span className="text-faint">{lead}</span>
      <span className={`font-semibold ${STATUS_COLORS[tone].text}`}>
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
  // The run's status decides passing: a rate can reach the bar while the first-year need fails.
  const passes = simulated.status === "already_coast";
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
          tone="green"
          tail="✓"
        />
      )}
      <RateLine
        lead={retired ? leads.retired : leads.today}
        rate={simulated.stopNowSuccessRate}
        tone={simulated.stopNowTone}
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
