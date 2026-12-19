import { trpc } from "@/lib/trpc";

/** Refreshes everything a change to a Retirement Profile itself can move. */
export function useInvalidateRetirement(): () => void {
  const utils = trpc.useUtils();
  return () => {
    utils.retirement.retirementProfiles.invalidate();
    utils.retirement.retirementSettings.invalidate();
    utils.retirement.retirementProfilePeople.invalidate();
    utils.projection.invalidate();
  };
}
