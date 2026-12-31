/** The first-run wizard's Back, skip and Next buttons. */
import { Button } from "@/components/ui/button";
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
            <Button
              variant="secondary"
              onClick={goBack}
              disabled={isSaving}
              className="min-h-11"
            >
              Back
            </Button>
          )}
          <div className="ml-auto flex gap-3">
            {skip && (
              <Button
                variant="ghost"
                onClick={skip}
                disabled={isSaving}
                className="min-h-11"
              >
                Skip
              </Button>
            )}
            <Button onClick={goNext} disabled={isSaving} className="min-h-11">
              {isSaving
                ? "Saving..."
                : nextLabel({ currentStep, steps, retirementSkipped })}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
