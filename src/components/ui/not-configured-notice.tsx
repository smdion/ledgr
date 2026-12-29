import {
  PROJECTION_NOT_CONFIGURED_MESSAGE,
  SIMULATION_NOT_CONFIGURED_MESSAGE,
  type ProjectionNotConfigured,
  type SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import Link from "next/link";
import { profilesHref } from "@/lib/config/profile-tabs";
import { SettingsLink } from "./settings-link";

/** Why a projection or Simulation can't run, as a procedure's
 *  `notConfigured` names it; what a projection misses links to where it's set. */
export function NotConfiguredNotice({
  reason,
}: {
  reason: SimulationNotConfigured | ProjectionNotConfigured;
}) {
  return (
    <div className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-600">
      {reason === "no_return_rate" ? (
        <>
          {PROJECTION_NOT_CONFIGURED_MESSAGE.no_return_rate}{" "}
          <SettingsLink tab="taxdata" section="returns" className="underline">
            Set growth rates
          </SettingsLink>
        </>
      ) : reason === "no_retirement_budget" ? (
        <>
          {PROJECTION_NOT_CONFIGURED_MESSAGE.no_retirement_budget}{" "}
          <Link href={profilesHref("retirement")} className="underline">
            Set the amount
          </Link>
        </>
      ) : reason === "no_filing_status" ? (
        <>
          {PROJECTION_NOT_CONFIGURED_MESSAGE.no_filing_status}{" "}
          <Link href="/taxes" className="underline">
            Choose it on Taxes
          </Link>
        </>
      ) : (
        SIMULATION_NOT_CONFIGURED_MESSAGE[reason]
      )}
    </div>
  );
}
