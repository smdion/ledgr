"use client";

import { trpc } from "@/lib/trpc";
import {
  activeProfileChoice,
  type ActiveProfileChoice,
} from "./active-profile-choice";

/** The active Contribution Profile, from the profiles' list; null clears it. */
export function useActiveContributionProfile(): ActiveProfileChoice<
  number | null
> {
  const utils = trpc.useUtils();
  const setActive = trpc.contributionProfile.setActive.useMutation({
    // Switching the active profile changes input data for every router below,
    // so their cached results are stale; the list mirrors
    // ContributionProfileManager's invalidateProfileDeps plus budget's.
    onSuccess: () =>
      Promise.all([
        utils.contributionProfile.invalidate(),
        utils.contribution.invalidate(),
        utils.paycheck.invalidate(),
        utils.projection.invalidate(),
        utils.netWorth.invalidate(),
        utils.retirement.invalidate(),
        utils.brokerage.invalidate(),
        utils.budget.invalidate(),
        utils.savings.invalidate(),
        utils.contribution.accounts.invalidate(),
      ]),
  });
  const { data: profiles } = trpc.contributionProfile.list.useQuery();
  return activeProfileChoice(profiles, setActive);
}
