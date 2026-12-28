import { OVER_LIMIT_THRESHOLD } from "@/lib/constants";
import type { AccountViewMetrics } from "@/lib/pure/contributions/view-metrics";
import { maskAmountsInText } from "@/lib/utils/format";

/**
 * How far the pay deferred is from the IRS limit: the whole percent of pay still
 * needed, or, under 1%, that the plan reaches it ("Nearly" while some is left).
 * Nothing over the limit, or where no percent of pay applies.
 */
export function ToMaxNote({
  metrics,
  blended,
}: {
  metrics: AccountViewMetrics;
  blended: boolean;
}) {
  const { fundingPct, fundingMissing, pctOfSalaryToMax } = metrics;
  if (fundingPct > OVER_LIMIT_THRESHOLD || pctOfSalaryToMax === null)
    return null;
  const needed = Math.floor(pctOfSalaryToMax);
  if (needed > 0)
    return (
      <p className="text-caption mt-0.5 text-amber-600">
        Need +{needed}% to max
      </p>
    );
  const plan = blended ? "on track to max" : "set to max";
  return (
    <p className="text-caption mt-0.5 text-green-600">
      {fundingMissing > 0
        ? `Nearly ${plan}`
        : plan[0]!.toUpperCase() + plan.slice(1)}
    </p>
  );
}

/** What to fix on a contribution (capMessage), its amounts masked in privacy mode. */
export function CapNote({
  message,
  className,
}: {
  message: string | null;
  className: string;
}) {
  if (!message) return null;
  return (
    <p className={`text-caption ${className}`}>{maskAmountsInText(message)}</p>
  );
}
