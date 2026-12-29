/** The first-run wizard's Back, skip and Next buttons. */
import type { Step } from "./wizard-state";

export type WizardNavProps = {
  currentStep: Step;
  goBack: () => void;
  isSaving: boolean;
  skipIncome: () => void;
  skipRetirement: () => void;
  goNext: () => void;
};

const NEXT_LABEL: Partial<Record<Step, string>> = {
  Retiring: "See your first answer",
  Answer: "Go to Dashboard",
};

/** Back, the step's skip, and Next (Welcome has its own buttons). The answer has no Back: the
 *  household is saved by then. */
export function WizardNav({
  currentStep,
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
              {isSaving ? "Saving..." : (NEXT_LABEL[currentStep] ?? "Next")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
