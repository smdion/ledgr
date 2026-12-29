import {
  PROJECTION_NOT_CONFIGURED_MESSAGE,
  type ProjectionNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import Link from "next/link";
import {
  CHOOSE_GROWTH,
  TYPE_RATES,
} from "@/lib/config/display-labels/growth-choice";
import { profilesHref } from "@/lib/config/profile-tabs";

/** The reasons the household fixes on a Retirement profile, each with its link's words. */
const FIXED_ON_PROFILE: Partial<Record<ProjectionNotConfigured, string>> = {
  no_growth_choice: CHOOSE_GROWTH,
  no_typed_rates: TYPE_RATES,
  no_retirement_budget: "Set the amount",
};

/** Why a projection or Simulation can't run, as a procedure's
 *  `notConfigured` names it; what a projection misses links to where it's set. */
export function NotConfiguredNotice({
  reason,
}: {
  reason: ProjectionNotConfigured;
}) {
  const link = FIXED_ON_PROFILE[reason];
  return (
    <div className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-600">
      {PROJECTION_NOT_CONFIGURED_MESSAGE[reason]}
      {link && (
        <>
          {" "}
          <Link href={profilesHref("retirement")} className="underline">
            {link}
          </Link>
        </>
      )}
    </div>
  );
}
