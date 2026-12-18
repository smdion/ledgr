"use client";

/** The viewed Retirement Profile's Retirement budget, FI rate and FI target spending, and
 *  their writes (`retirementProfiles.update`); each recalculates the projection and FI target. */
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { profileFiRate } from "@/lib/pure/net-worth/net-worth";
import type { FiSpendingMode } from "@/lib/config/fi-spending";

type Patch = {
  retirementBudgetProfileId?: number | null;
  retirementBudgetColumn?: number | null;
  retirementBudgetAmount?: number | null;
  fiRate?: string;
  fiSpending?: FiSpendingMode;
};

/** `metadata` is the viewed profile's projection metadata: its typed amount
 *  is the server's one read of the stored amount. */
export function useRetirementBudget(
  metadata: RouterOutputs["projection"]["getProjectionMetadata"] | undefined,
  onSaved: () => void,
) {
  const utils = trpc.useUtils();
  const profiles = trpc.retirement.retirementProfiles.list.useQuery();
  const update = trpc.retirement.retirementProfiles.update.useMutation({
    onSuccess: () => {
      utils.retirement.invalidate();
      utils.projection.invalidate();
      utils.netWorth.invalidate();
      onSaved();
    },
  });
  const viewed = metadata && "settings" in metadata ? metadata : undefined;
  const save = (patch: Patch) => {
    const id = viewed?.settings.profileId;
    if (id != null) update.mutate({ id, ...patch });
  };
  const typed = viewed?.decumulationExpenseOverride ?? null;
  const profile = profiles.data?.find(
    (p) => p.id === viewed?.settings.profileId,
  );
  return {
    /** The typed yearly amount as whole-dollar digits (the editor's form),
     *  or null for none or one that can't be read (the projection notes it). */
    amount: typed === null ? null : String(Math.round(typed)),
    setAmount: (value: string | null) =>
      save({ retirementBudgetAmount: value === null ? null : Number(value) }),
    setProfileId: (id: number | null) =>
      save({ retirementBudgetProfileId: id }),
    setColumn: (column: number | null) =>
      save({ retirementBudgetColumn: column }),
    /** The FI rate as the FI target reads it (none stored reads the default). */
    fiRate: profile ? profileFiRate(profile) : null,
    setFiRate: (decimal: string) => save({ fiRate: decimal }),
    /** The profile's FI target spending; undefined until its row loads. */
    fiSpending: profile?.fiSpending,
    setFiSpending: (fiSpending: FiSpendingMode) => save({ fiSpending }),
  };
}
