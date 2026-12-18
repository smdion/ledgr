/** The Retirement page with nothing to project: a link to the tab that makes
 *  the first retirement settings. */

import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import {
  RETIREMENT_PROFILE_PLACE,
  profilesHref,
} from "@/lib/config/profile-tabs";

export function NoRetirementData() {
  return (
    <EmptyState
      message="No retirement data available."
      hint={
        <>
          Set up retirement settings on{" "}
          <Link href={profilesHref("retirement")} className="underline">
            {RETIREMENT_PROFILE_PLACE}
          </Link>{" "}
          to see projections.
        </>
      }
    />
  );
}
