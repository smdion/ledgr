import { BLANK_SALARY_ENTRY } from "@/lib/db/shapes/salary-entry-defaults";
import { useState, type SetStateAction, type Dispatch } from "react";
import { trpc } from "@/lib/trpc";
import {
  useFirstRetirementSave,
  type FirstRetirementValues,
} from "@/components/retirement/first-retirement-settings";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { type PersonDraft, type JobDraft } from "./wizard-state";
import { SK_TAX_FILING_STATUS } from "@/lib/constants/settings-keys";
import { w4BoxSetting } from "@/lib/pure/tax/filing-status";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";

type HouseholdDraft = {
  people: PersonDraft[];
  filingStatus: ReturnFilingStatus;
  jobs: JobDraft[];
  taxDataSync: boolean;
  /** Null: that step was skipped, so no Retirement Profile is made. */
  retirement: FirstRetirementValues | null;
};

/** Saves the household the wizard collected, then completes first run. `save` calls `onSaved`, or
 *  gives `setError` the reason it failed. */
export function useHouseholdSave(
  setError: Dispatch<SetStateAction<string | null>>,
) {
  const [isSaving, setIsSaving] = useState(false);
  const utils = trpc.useUtils();
  const saveSetting = trpc.settings.appSettings.upsert.useMutation();
  const createPerson = trpc.people.create.useMutation();
  const createJob = trpc.jobs.create.useMutation();
  const patchEntry = trpc.salaryProfile.patchEntry.useMutation();
  const setTaxDataSyncEnabled =
    trpc.settings.taxDataSync.setEnabled.useMutation();
  const completeOnboarding = trpc.settings.completeOnboarding.useMutation();
  const saveFirstRetirement = useFirstRetirementSave();

  const saveAll = async (draft: HouseholdDraft) => {
    const { people, filingStatus, jobs, taxDataSync, retirement } = draft;
    const statusSetting = { key: SK_TAX_FILING_STATUS, value: filingStatus };
    await saveSetting.mutateAsync(statusSetting);
    const createdPeopleIds: number[] = [];
    for (const person of people) {
      const created = await createPerson.mutateAsync(person);
      createdPeopleIds.push(created!.id);
    }

    // Jobs carry no salary: each one's goes into the Salary Profile below.
    const today = calendarDateOf(new Date());
    const jobEntries: Record<
      string,
      { salary: number; payPeriod: JobDraft["payPeriod"] }
    > = {};
    for (const job of jobs) {
      const personId = createdPeopleIds[job.personIndex];
      if (personId === undefined) continue;
      const created = await createJob.mutateAsync({
        personId,
        employerName: job.employerName,
        startDate: today,
      });
      if (created) {
        jobEntries[String(created.id)] = {
          salary: Number(job.annualSalary),
          payPeriod: job.payPeriod,
        };
      }
    }

    // Each new job's Salary Profile entry: no bonus, the return's W-4 box.
    if (Object.keys(jobEntries).length > 0) {
      const profiles = await utils.salaryProfile.list.fetch();
      const baseline = profiles[0];
      const w4Box = w4BoxSetting([statusSetting]);
      // One entry each: the profile's other entries stay as stored.
      if (baseline)
        for (const [jobId, entry] of Object.entries(jobEntries))
          await patchEntry.mutateAsync({
            id: baseline.id,
            jobId: Number(jobId),
            fields: {
              ...BLANK_SALARY_ENTRY,
              salary: entry.salary,
              payPeriod: entry.payPeriod,
              ...(w4Box ? { w4FilingStatus: w4Box } : {}),
            },
          });
    }

    const primaryId =
      createdPeopleIds[people.findIndex((person) => person.isPrimaryUser)];
    if (retirement && primaryId !== undefined)
      await saveFirstRetirement(primaryId, retirement);

    await setTaxDataSyncEnabled.mutateAsync({ enabled: taxDataSync });
    await completeOnboarding.mutateAsync();
  };

  const save = async (
    draft: HouseholdDraft,
    onSaved: () => void | Promise<void>,
  ) => {
    setIsSaving(true);
    setError(null);
    try {
      await saveAll(draft);
      // The Dashboard under the wizard loaded an empty household. Not awaited: the answer
      // step runs its own query.
      void utils.invalidate();
      // Awaited: the buttons stay off until the wizard has moved on, so a second click can't
      // save the household twice.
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
