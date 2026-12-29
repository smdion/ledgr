import { WelcomeStep } from "@/components/onboarding/welcome-step";
import {
  withoutPerson,
  type PersonDraft,
  type JobDraft,
  type AdminDraft,
  type SavingsDraft,
  type Step,
} from "./wizard-state";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import { typedTotal } from "@/lib/pure/accounts/typed-account";
import type { FirstRetirementValues } from "@/components/retirement/first-retirement-settings";
import { AdminStep } from "./admin-step";
import { PeopleStep } from "./people-step";
import { SavingsStep } from "./savings-step";
import { IncomeStep } from "./income-step";
import { RetirementStep } from "./retirement-step";
import { AnswerStep } from "./answer-step";
import type { Dispatch, SetStateAction } from "react";
import { StepIndicator } from "@/components/onboarding/step-indicator";

export type WizardBodyProps = {
  /** Puts the account typed in the Savings step in its list. */
  addAccount: () => void;
  admin: AdminDraft;
  currentStep: Step;
  demoAvailable: boolean;
  error: string | null;
  filingStatus: ReturnFilingStatus | null;
  goNext: () => Promise<void>;
  handleRestore: () => void;
  isRestoring: boolean;
  jobs: JobDraft[];
  people: PersonDraft[];
  retirement: FirstRetirementValues;
  savings: SavingsDraft;
  setAdmin: Dispatch<SetStateAction<AdminDraft>>;
  setFilingStatus: Dispatch<SetStateAction<ReturnFilingStatus | null>>;
  setJobs: Dispatch<SetStateAction<JobDraft[]>>;
  setPeople: Dispatch<SetStateAction<PersonDraft[]>>;
  setRetirement: Dispatch<SetStateAction<FirstRetirementValues>>;
  setSavings: Dispatch<SetStateAction<SavingsDraft>>;
  setTaxDataSync: Dispatch<SetStateAction<boolean>>;
  stepError: string | null;
  taxDataSync: boolean;
};

/** The current step's content and the wizard's messages. */
export function WizardBody({
  addAccount,
  admin,
  currentStep,
  demoAvailable,
  error,
  filingStatus,
  goNext,
  handleRestore,
  isRestoring,
  jobs,
  people,
  retirement,
  savings,
  setAdmin,
  setFilingStatus,
  setJobs,
  setPeople,
  setRetirement,
  setSavings,
  setTaxDataSync,
  stepError,
  taxDataSync,
}: WizardBodyProps) {
  return (
    <>
      {/* Step content */}
      {currentStep === "Welcome" && (
        <WelcomeStep
          onNext={goNext}
          onRestore={handleRestore}
          demoAvailable={demoAvailable}
        />
      )}
      {currentStep === "Admin" && (
        <AdminStep admin={admin} setAdmin={setAdmin} />
      )}
      {currentStep === "People" && (
        <PeopleStep
          people={people}
          setPeople={setPeople}
          removePerson={(index) => {
            const left = withoutPerson({ people, jobs, savings }, index);
            setPeople(left.people);
            setJobs(left.jobs);
            setSavings(left.savings);
          }}
          filingStatus={filingStatus}
          setFilingStatus={setFilingStatus}
        />
      )}
      {currentStep === "Income" && (
        <IncomeStep people={people} jobs={jobs} setJobs={setJobs} />
      )}
      {currentStep === "Savings" && (
        <SavingsStep
          people={people}
          savings={savings}
          setSavings={setSavings}
          addAccount={addAccount}
        />
      )}
      {currentStep === "Retiring" && (
        <RetirementStep
          // The People step always leaves one person primary.
          primaryName={people.find((p) => p.isPrimaryUser)!.name}
          retirement={retirement}
          setRetirement={setRetirement}
          taxDataSync={taxDataSync}
          setTaxDataSync={setTaxDataSync}
        />
      )}
      {currentStep === "Answer" && (
        <AnswerStep savings={typedTotal(savings.added)} />
      )}

      {/* Restoring overlay */}
      {isRestoring && (
        <div className="flex flex-col items-center justify-center gap-4 py-8 text-center">
          <div className="text-primary text-lg font-medium">
            Restoring backup...
          </div>
          <p className="text-muted text-sm">
            This may take a moment. Please don&apos;t close this page.
          </p>
        </div>
      )}

      {/* Error display */}
      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {stepError && (
        <div
          className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700"
          role="alert"
        >
          {stepError}
        </div>
      )}
    </>
  );
}

export type WizardProgressProps = {
  step: number;
  steps: readonly Step[];
};

/** The step dots and the step count. */
export function WizardProgress({ step, steps }: WizardProgressProps) {
  return (
    <>
      <StepIndicator currentStep={step} steps={steps} />
      <div className="text-secondary mb-4 flex items-center justify-center gap-2 text-sm">
        Step {step + 1} of {steps.length}
      </div>
    </>
  );
}
