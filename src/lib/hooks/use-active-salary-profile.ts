"use client";

import { trpc } from "@/lib/trpc";
import {
  activeProfileChoice,
  type ActiveProfileChoice,
} from "./active-profile-choice";

/** The active Salary Profile, from the profiles' list; null clears it. Independent of the
 *  contribution axis (useActiveContributionProfile). */
export function useActiveSalaryProfile(): ActiveProfileChoice<number | null> {
  const utils = trpc.useUtils();
  const setActive = trpc.salaryProfile.setActive.useMutation({
    // Switching the active Salary Profile changes input data for all of these,
    // not just which one is active (see useActiveContributionProfile).
    onSuccess: () =>
      Promise.all([
        utils.salaryProfile.invalidate(),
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
  const { data: profiles } = trpc.salaryProfile.list.useQuery();
  return activeProfileChoice(profiles, setActive);
}
