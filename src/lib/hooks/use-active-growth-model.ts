"use client";

import { skipToken } from "@tanstack/react-query";
import { trpc } from "@/lib/trpc";
import { useActiveRetirementProfile } from "@/lib/hooks/use-active-retirement-profile";

/** The active Retirement Profile's growth model (its glide path, growth choice and rates), as
 *  the pages that follow the active profile read it; none while no profile exists. */
export function useActiveGrowthModel() {
  const [retirementProfileId] = useActiveRetirementProfile();
  return trpc.growthModel.get.useQuery(
    retirementProfileId === null ? skipToken : { retirementProfileId },
  );
}
