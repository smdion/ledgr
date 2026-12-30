"use client";

import { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Modal } from "@/components/ui/modal";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import {
  FIRST_RETIREMENT_VALUES,
  type FirstRetirementValues,
} from "@/components/retirement/first-retirement-settings";
import {
  type PersonDraft,
  type JobDraft,
  type AdminDraft,
  type SavingsDraft,
  NO_SAVINGS,
  STEPS,
  type Step,
} from "./wizard-state";
import { WizardNav } from "./wizard-nav";
import { restoreFromBackup, useHouseholdSave } from "./wizard-saves";
import { wizardNavigation } from "./wizard-navigation";
import { WizardBody } from "./wizard-body";
import { WizardProgress } from "./wizard-body";

interface OnboardingWizardProps {
  /** The household is about to be saved. Setup counts as done from the first person on, so
   *  the page keeps the wizard open from here until `onComplete`. */
  onSaveStart: () => void;
  /** Closes the wizard; settles once it has. */
  onComplete: () => void | Promise<void>;
}

// --- Main wizard ---

export function OnboardingWizard({
  onSaveStart,
  onComplete,
}: OnboardingWizardProps) {
  const [currentStep, setCurrentStep] = useState<Step>("Welcome");
  const [admin, setAdmin] = useState<AdminDraft>({
    setupCode: "",
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [people, setPeople] = useState<PersonDraft[]>([]);
  const [filingStatus, setFilingStatus] = useState<ReturnFilingStatus | null>(
    null,
  );
  const [jobs, setJobs] = useState<JobDraft[]>([]);
  const [savings, setSavings] = useState<SavingsDraft>(NO_SAVINGS);
  const [retirement, setRetirement] = useState<FirstRetirementValues>(
    FIRST_RETIREMENT_VALUES,
  );
  const [retirementSkipped, setRetirementSkipped] = useState(false);
  const [taxDataSync, setTaxDataSync] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // The server says whether an admin is still needed: a reload or another
  // tab can't bring back an Admin step the server would refuse.
  const firstRun = trpc.settings.getFirstRunState.useQuery();
  const adminNeeded = firstRun.data?.adminNeeded === true;
  const createLocalAdmin = trpc.settings.createLocalAdmin.useMutation();
  const syncAll = trpc.sync.syncAll.useMutation();
  const utils = trpc.useUtils();
  const { save, isSaving } = useHouseholdSave(setError);

  const handleRestore = () => {
    fileInputRef.current?.click();
  };

  const { handleFileSelected } = restoreFromBackup(
    setIsRestoring,
    setError,
    utils,
    syncAll,
  );

  // Kept while it shows, since the admin can exist before the household's save has finished, and
  // on the answer after it, so the step count doesn't drop on the last screen.
  const steps: readonly Step[] =
    adminNeeded ||
    currentStep === "Admin" ||
    (currentStep === "Answer" && createLocalAdmin.isSuccess)
      ? STEPS
      : STEPS.filter((s) => s !== "Admin");
  const step = Math.max(steps.indexOf(currentStep), 0);

  /** Validate whether the current step allows proceeding */
  function isAdminValid(): boolean {
    return (
      admin.setupCode.trim().length > 0 &&
      admin.name.trim().length > 0 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(admin.email) &&
      admin.password.length >= 12 &&
      admin.password === admin.confirmPassword
    );
  }

  const { addAccount, goNext, goBack, skipIncome, skipRetirement } =
    wizardNavigation({
      adminNeeded,
      admin,
      isAdminValid,
      createLocalAdmin,
      firstRun,
      utils,
      people,
      filingStatus,
      savings,
      setSavings,
      retirement,
      retirementSkipped,
      setRetirementSkipped,
      saveHousehold: async (answers, onSaved) => {
        // The People step can't be left without one.
        if (filingStatus === null) return false;
        onSaveStart();
        return save(
          {
            people,
            filingStatus,
            jobs,
            savings,
            taxDataSync,
            retirement: answers,
          },
          onSaved,
        );
      },
      onComplete,
      currentStep,
      steps,
      step,
      setCurrentStep,
      setError,
      setStepError,
    });

  return (
    <Modal
      onClose={() => {}}
      label="Set up Ledgr"
      closeOnEscape={false}
      closeOnBackdrop={false}
      layer="firstRun"
      className="bg-surface-primary border-default mx-4 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-6 shadow-2xl sm:p-8"
    >
      <WizardProgress step={step} steps={steps} />

      {/* Hidden file input for restore */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleFileSelected}
      />

      <WizardBody
        addAccount={addAccount}
        admin={admin}
        currentStep={currentStep}
        error={error}
        filingStatus={filingStatus}
        goNext={goNext}
        handleRestore={handleRestore}
        isRestoring={isRestoring}
        jobs={jobs}
        people={people}
        retirement={retirement}
        savings={savings}
        setAdmin={setAdmin}
        setFilingStatus={setFilingStatus}
        setJobs={setJobs}
        setPeople={setPeople}
        setRetirement={setRetirement}
        setSavings={setSavings}
        setTaxDataSync={setTaxDataSync}
        stepError={stepError}
        taxDataSync={taxDataSync}
      />

      {/* Navigation buttons (Welcome has its own CTA) */}
      <WizardNav
        currentStep={currentStep}
        steps={steps}
        retirementSkipped={retirementSkipped}
        goBack={goBack}
        isSaving={isSaving || createLocalAdmin.isPending}
        skipIncome={skipIncome}
        skipRetirement={skipRetirement}
        goNext={goNext}
      />
    </Modal>
  );
}
