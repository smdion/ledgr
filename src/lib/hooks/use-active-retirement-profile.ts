"use client";

import { trpc } from "@/lib/trpc";
import { WAITS_FOR_REFRESH } from "@/lib/refresh-after-save";
import {
  activeProfileChoice,
  type ActiveProfileChoice,
} from "./active-profile-choice";

/** The active Retirement Profile, from the profiles' list. */
export function useActiveRetirementProfile(): ActiveProfileChoice<number> {
  const setActive =
    trpc.retirement.retirementProfiles.setActive.useMutation(WAITS_FOR_REFRESH);
  const { data: profiles } = trpc.retirement.retirementProfiles.list.useQuery();
  return activeProfileChoice(profiles, setActive);
}
