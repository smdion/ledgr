import { useState, type SetStateAction, type Dispatch } from "react";
import { trpc } from "@/lib/trpc";
import {
  firstRetirementAnswers,
  type FirstRetirementValues,
} from "@/components/retirement/first-retirement-settings";
import { typedAccountOf } from "@/components/accounts/account-balance-draft";
import {
  ownersOf,
  type PersonDraft,
  type JobDraft,
  type SavingsDraft,
} from "./wizard-state";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";

type HouseholdDraft = {
  people: PersonDraft[];
  filingStatus: ReturnFilingStatus;
  jobs: JobDraft[];
  savings: SavingsDraft;
  taxDataSync: boolean;
  /** Null: that step was skipped, so no Retirement Profile is made. */
  retirement: FirstRetirementValues | null;
};

/** The savings as setup's save sends them; null when no balance is typed. */
function savingsAnswer(savings: SavingsDraft, people: PersonDraft[]) {
  const account = typedAccountOf(savings, ownersOf(people));
  if (!account) return null;
  const { accountType, taxType, institution, owner, balance } = account;
  return { accountType, taxType, institution, ownerIndex: owner, balance };
}

/** Saves the household the wizard collected in one call, which also completes first run. `save`
 *  calls `onSaved`, or gives `setError` the reason it failed; then nothing was stored. */
export function useHouseholdSave(
  setError: Dispatch<SetStateAction<string | null>>,
) {
  const [isSaving, setIsSaving] = useState(false);
  const utils = trpc.useUtils();
  const saveSetup = trpc.settings.saveSetup.useMutation();

  const save = async (
    { jobs, savings, retirement, ...draft }: HouseholdDraft,
    onSaved: () => void | Promise<void>,
  ) => {
    setIsSaving(true);
    setError(null);
    try {
      try {
        await saveSetup.mutateAsync({
          ...draft,
          jobs: jobs.map(({ annualSalary, ...job }) => ({
            ...job,
            salary: Number(annualSalary),
          })),
          savings: savingsAnswer(savings, draft.people),
          retirement: retirement && firstRetirementAnswers(retirement),
        });
      } catch (e) {
        // The save can finish on the server and its answer be lost on the way back. Sending it
        // again is refused, so setup asks whether it is stored before it calls this a failure.
        const { complete } = await utils.settings.getOnboardingStatus.fetch(
          undefined,
          { staleTime: 0 },
        );
        if (!complete) throw e;
      }
      // The Dashboard under the wizard loaded an empty household. Not awaited: the answer
      // step runs its own query.
      void utils.invalidate();
      // Awaited: the buttons stay off until the wizard has moved on.
      await onSaved();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Something went wrong. Please try again.",
      );
    }
    setIsSaving(false);
  };

  return { save, isSaving };
}

/** Restores a backup file picked on the Welcome step, then reloads the page. */
export function restoreFromBackup(
  setIsRestoring: Dispatch<SetStateAction<boolean>>,
  setError: Dispatch<SetStateAction<string | null>>,
  utils: ReturnType<typeof trpc.useUtils>,
  syncAll: ReturnType<typeof trpc.sync.syncAll.useMutation>,
) {
  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setIsRestoring(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/versions/import", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Import failed");
      }

      // Sync budget API after restore (silently — may not be configured)
      try {
        const activeService = await utils.sync.getActiveBudgetApi.fetch();
        if (activeService !== "none") {
          await syncAll.mutateAsync({ service: activeService });
        }
      } catch {
        // No API connection configured or sync failed — not critical
      }

      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to restore backup");
      setIsRestoring(false);
    }
  };

  return { handleFileSelected };
}
