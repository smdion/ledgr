"use client";

import { trpc } from "@/lib/trpc";
import { WAITS_FOR_REFRESH } from "@/lib/refresh-after-save";
import {
  activeProfileChoice,
  type ActiveProfileChoice,
} from "./active-profile-choice";

/** The active Contribution Profile, from the profiles' list; null clears it. */
export function useActiveContributionProfile(): ActiveProfileChoice<
  number | null
> {
  const setActive =
    trpc.contributionProfile.setActive.useMutation(WAITS_FOR_REFRESH);
  const { data: profiles } = trpc.contributionProfile.list.useQuery();
  return activeProfileChoice(profiles, setActive);
}
