"use client";

import { trpc } from "@/lib/trpc";
import {
  activeProfileChoice,
  type ActiveProfileChoice,
} from "./active-profile-choice";

/** The active Retirement Profile, from the profiles' list. */
export function useActiveRetirementProfile(): ActiveProfileChoice<number> {
  const utils = trpc.useUtils();
  const setActive = trpc.retirement.retirementProfiles.setActive.useMutation({
    // Every query may be stale (see useActiveContributionProfile).
    onSuccess: () => utils.invalidate(),
  });
  const { data: profiles } = trpc.retirement.retirementProfiles.list.useQuery();
  return activeProfileChoice(profiles, setActive);
}
