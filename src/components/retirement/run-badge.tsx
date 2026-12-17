import { Badge } from "@/components/ui/badge";
import { FIXED_RETURN_PLAN } from "@/lib/config/display-labels/retirement-projection";

/** Which runs a settings group feeds: the fixed-return plan, alone or with the Simulation, or
 *  the Simulation alone. */
export function RunBadge({
  both = false,
  simulationOnly = false,
}: {
  both?: boolean;
  simulationOnly?: boolean;
}) {
  let runs = both ? `${FIXED_RETURN_PLAN} + Simulation` : FIXED_RETURN_PLAN;
  if (simulationOnly) runs = "Simulation";
  return <Badge color="indigo">{runs}</Badge>;
}
