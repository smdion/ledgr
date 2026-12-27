"use client";

import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "@/lib/hooks/use-toast";
import { CONTRIBUTION_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import { accountDisplayName } from "@/lib/utils/format";
import { type ContribAccountFormValues } from "@/components/contributions/contrib-account-form";
import type {
  ContributionAddition,
  DeductionAddition,
  StoredRow,
} from "./what-if-additions";
import type { useSandboxState } from "./use-what-if-sandbox";

/** One draft's Make real: its row, its amount, and what follows each save. */
type MakeReal = {
  draft: { localId: number; stored?: StoredRow };
  addRow: () => Promise<StoredRow>;
  /** The draft holds its row until the amount is saved. */
  keepRow: (localId: number, patch: { stored: StoredRow }) => void;
  saveAmount: (
    contributionProfileId: number,
    rowId: number,
  ) => Promise<unknown>;
  removeDraft: (localId: number) => void;
  success: (name: string) => string;
};

/** Null when the save fails: the app-wide mutation toast says why. */
const nullOnFailure = <T>(save: Promise<T>) =>
  save.then(
    (result) => ({ result }),
    () => null,
  );

/**
 * "Make real" turns a sandbox addition into a stored row. The row holds no amount: the
 * previewed one goes into the Contribution Profile's active fields, as a second save.
 */
export function useWhatIfMakeReal(
  sandbox: ReturnType<typeof useSandboxState>,
  contributionProfileId: number | null,
) {
  const utils = trpc.useUtils();
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [makeRealAddition, setMakeRealAddition] =
    useState<ContributionAddition | null>(null);
  /** Drafts being saved: a second click never adds a second row. */
  const running = useRef(new Set<number>());

  const createDeduction = trpc.paycheck.deductions.create.useMutation();
  const setDeductionActiveFields =
    trpc.contributionProfile.setDeductionActiveFields.useMutation();
  const createContributionAccount =
    trpc.contribution.accounts.create.useMutation();
  const updateContributionAccount =
    trpc.contribution.accounts.update.useMutation();
  const setAccountActiveFields =
    trpc.contributionProfile.setAccountActiveFields.useMutation();

  const saveBoth = async (step: MakeReal) => {
    const { localId, stored } = step.draft;
    const row = stored ?? (await nullOnFailure(step.addRow()))?.result;
    if (!row) return;
    step.keepRow(localId, { stored: row });
    setMakeRealAddition((open) => (open?.localId === localId ? null : open));
    if (contributionProfileId === null)
      toast.error(
        `"${row.name}" was added, but no Contribution Profile is picked to save its amount in. Pick one above, or create one on ${CONTRIBUTION_PROFILE_PLACE} and enter the amount there.`,
        10_000,
      );
    else if (
      await nullOnFailure(step.saveAmount(contributionProfileId, row.id))
    ) {
      step.removeDraft(localId);
      toast.success(step.success(row.name));
    } else
      toast.error(
        `"${row.name}" was added, but its amount wasn't saved. Your draft is still here: "Save amount" tries again.`,
        10_000,
      );
    utils.contribution.invalidate();
    utils.paycheck.invalidate();
    utils.contributionProfile.invalidate();
  };
  const makeReal = async (step: MakeReal) => {
    const { localId } = step.draft;
    if (running.current.has(localId)) return;
    running.current.add(localId);
    setPendingId(localId);
    await saveBoth(step);
    running.current.delete(localId);
    setPendingId((id) => (id === localId ? null : id));
  };

  const makeDeductionReal = (addition: DeductionAddition, jobId: number) =>
    void makeReal({
      draft: addition,
      addRow: async () => {
        const created = await createDeduction.mutateAsync({
          jobId,
          deductionName: addition.name,
          isPretax: addition.isPretax,
          ficaExempt: addition.ficaExempt,
        });
        return { id: created.id, name: created.deductionName };
      },
      keepRow: sandbox.updateDeductionAddition,
      saveAmount: (profileId, deductionId) =>
        setDeductionActiveFields.mutateAsync({
          profileId,
          deductionId,
          fields: { amountPerPeriod: addition.amountPerPeriod.toFixed(2) },
        }),
      removeDraft: sandbox.removeDeductionAddition,
      success: (name) => `Added "${name}" to the paycheck`,
    });

  const makeAccountReal = (
    addition: ContributionAddition,
    addRow: MakeReal["addRow"],
  ) =>
    void makeReal({
      draft: addition,
      addRow,
      keepRow: sandbox.updateContributionAddition,
      saveAmount: (profileId, accountId) =>
        setAccountActiveFields.mutateAsync({
          profileId,
          accountId,
          fields: {
            contributionValue: addition.contributionValue,
            contributionMethod: addition.contributionMethod,
          },
        }),
      removeDraft: sandbox.removeContributionAddition,
      success: (name) => `Added "${name}" account to Contribution Profiles`,
    });
  const saveAccount = async ({ id, ...rest }: ContribAccountFormValues) => {
    const saved =
      id != null
        ? await updateContributionAccount.mutateAsync({ id, ...rest })
        : await createContributionAccount.mutateAsync(rest);
    return { id: saved.id, name: accountDisplayName(saved) };
  };

  return {
    pendingId,
    makeDeductionReal,
    /** The account whose form is open. */
    makeRealAddition,
    closeForm: () => setMakeRealAddition(null),
    /** A new account asks for its details first; one already added saves its amount. */
    startAccount: (addition: ContributionAddition) => {
      const { stored } = addition;
      if (stored) makeAccountReal(addition, () => Promise.resolve(stored));
      else setMakeRealAddition(addition);
    },
    saveAccountForm: (values: ContribAccountFormValues) => {
      if (makeRealAddition)
        makeAccountReal(makeRealAddition, () => saveAccount(values));
    },
  };
}
