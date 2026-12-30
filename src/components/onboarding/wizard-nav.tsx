/** The first-run wizard's Back, skip and Next buttons. */
import type { Step } from "./wizard-state";

export type WizardNavProps = {
  currentStep: Step;
  steps: readonly Step[];
  /** The retirement questions were skipped, so the save ends on the Dashboard. */
  retirementSkipped: boolean;
  goBack: () => void;
  isSaving: boolean;
  skipIncome: () => void;
  skipRetirement: () => void;
  goNext: () => void;
};

/** What Next does: the last step before the answer saves the household. */
function nextLabel({
  currentStep,
  steps,
  retirementSkipped,
}: Pick<
  WizardNavProps,
  "currentStep" | "steps" | "retirementSkipped"
>): string {
  if (currentStep === "Answer") return "Go to Dashboard";
  if (currentStep !== steps.at(-2)) return "Next";
  return currentStep === "Admin" && retirementSkipped
    ? "Go to Dashboard"
    : "See your first answer";
}

/** Back, the step's skip, and Next (Welcome has its own buttons). The answer has no Back: the
 *  household is saved by then. */
export function WizardNav({
  currentStep,
  steps,
  retirementSkipped,
  goBack,
  isSaving,
  skipIncome,
  skipRetirement,
  goNext,
}: WizardNavProps) {
  const skip =
    currentStep === "Income"
      ? skipIncome
      : currentStep === "Retiring"
        ? skipRetirement
        : null;
  return (
    <>
      {currentStep !== "Welcome" && (
        <div className="border-default mt-8 flex items-center justify-between border-t pt-4">
          {currentStep !== "Answer" && (
            <button
              onClick={goBack}
              disabled={isSaving}
              className="text-muted hover:text-primary hover:bg-surface-elevated rounded-lg px-4 py-2 transition-colors disabled:cursor-not-allowed disabled:opacity-30"
            >
              Back
            </button>
          )}
          <div className="ml-auto flex gap-3">
            {skip && (
              <button
                onClick={skip}
                disabled={isSaving}
                className="text-muted hover:text-primary hover:bg-surface-elevated rounded-lg px-4 py-2 transition-colors disabled:cursor-not-allowed disabled:opacity-30"
              >
                Skip
              </button>
            )}
            <button
              onClick={goNext}
              disabled={isSaving}
              className="rounded-lg bg-blue-600 px-6 py-2 font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving
                ? "Saving..."
                : nextLabel({ currentStep, steps, retirementSkipped })}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
