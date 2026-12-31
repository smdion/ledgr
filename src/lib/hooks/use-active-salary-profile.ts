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
    // Every query may be stale (see useActiveContributionProfile).
    onSuccess: () => utils.invalidate(),
  });
  const { data: profiles } = trpc.salaryProfile.list.useQuery();
  return activeProfileChoice(profiles, setActive);
}
