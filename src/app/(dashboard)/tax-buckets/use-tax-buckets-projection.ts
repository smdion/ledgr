import type { SetStateAction, Dispatch } from "react";
import { trpc } from "@/lib/trpc";
import { useEffectiveContributionProfileId } from "@/lib/hooks/use-effective-contrib-profile-id";
import { useEffectiveSalaryProfileId } from "@/lib/hooks/use-effective-salary-profile-id";
import { profileSelectionFrom } from "@/lib/pure/household/profile-selection";
import type { FocusStateValue } from "@/lib/config/focus-topics";

/** The At Retirement reading, its query and the basis mutations, in hook order. */
export function useTaxBucketsProjection(
  view: FocusStateValue<"taxBucketsView">,
  setShowBulkBasis: Dispatch<SetStateAction<boolean>>,
) {
  const utils = trpc.useUtils();
  const { queryInput: contributionPick } = useEffectiveContributionProfileId();
  const { queryInput: salaryPick } = useEffectiveSalaryProfileId();
  // Fetched only for "At Retirement", so "now" never pays for the projection.
  const atRetirementQuery =
    trpc.projection.readings.getTaxBucketsAtRetirement.useQuery(
      {
        selection: profileSelectionFrom({ ...contributionPick, ...salaryPick }),
      },
      { enabled: view === "atRetirement" },
    );
  // The plan reads the basis and the separation date.
  const refresh = { onSuccess: () => utils.invalidate() };
  const updateRothBasis = trpc.taxBuckets.updateRothBasis.useMutation(refresh);
  const updateSeparationDate =
    trpc.taxBuckets.updateSeparationDate.useMutation(refresh);
  const batchUpdateRothBasis = trpc.taxBuckets.batchUpdateRothBasis.useMutation(
    {
      onSuccess: () => {
        setShowBulkBasis(false);
        return utils.invalidate();
      },
    },
  );

  return {
    atRetirementQuery,
    updateRothBasis,
    updateSeparationDate,
    batchUpdateRothBasis,
  };
}
