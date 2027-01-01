"use client";

import { trpc } from "@/lib/trpc";
import { WAITS_FOR_REFRESH } from "@/lib/refresh-after-save";
import {
  activeProfileChoice,
  type ActiveProfileChoice,
} from "./active-profile-choice";

/** The active Salary Profile, from the profiles' list; null clears it. Independent of the
 *  contribution axis (useActiveContributionProfile). */
export function useActiveSalaryProfile(): ActiveProfileChoice<number | null> {
  const setActive = trpc.salaryProfile.setActive.useMutation(WAITS_FOR_REFRESH);
  const { data: profiles } = trpc.salaryProfile.list.useQuery();
  return activeProfileChoice(profiles, setActive);
}
