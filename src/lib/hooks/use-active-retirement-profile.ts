"use client";

import { trpc } from "@/lib/trpc";
import { useRefreshRetirementPlan } from "@/lib/hooks/use-refresh-mix";
import {
  activeProfileChoice,
  type ActiveProfileChoice,
} from "./active-profile-choice";

/** The active Retirement Profile, from the profiles' list. */
export function useActiveRetirementProfile(): ActiveProfileChoice<number> {
  const utils = trpc.useUtils();
  const refreshPlan = useRefreshRetirementPlan();
  const setActive = trpc.retirement.retirementProfiles.setActive.useMutation({
    // Every query that reads the active Retirement Profile is stale after a
    // switch (see useActiveContributionProfile).
    onSuccess: () =>
      Promise.all([
        refreshPlan(),
        utils.netWorth.invalidate(),
        utils.brokerage.invalidate(),
        utils.budget.invalidate(),
        utils.savings.invalidate(),
      ]),
  });
  const { data: profiles } = trpc.retirement.retirementProfiles.list.useQuery();
  return activeProfileChoice(profiles, setActive);
}
