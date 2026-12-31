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
    // Most queries read the active profile without naming it, so each may be stale.
    onSuccess: () => utils.invalidate(),
  });
  const { data: profiles } = trpc.contributionProfile.list.useQuery();
  return activeProfileChoice(profiles, setActive);
}
