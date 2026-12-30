import { Badge } from "@/components/ui/badge";
import { FIXED_RETURN_PLAN } from "@/lib/config/display-labels/retirement-projection";

/** Which runs a settings group feeds: the fixed-return plan, alone or with the Simulation. */
export function RunBadge({ both = false }: { both?: boolean }) {
  return (
    <Badge color="indigo">
      {both ? `${FIXED_RETURN_PLAN} + Simulation` : FIXED_RETURN_PLAN}
    </Badge>
  );
}
