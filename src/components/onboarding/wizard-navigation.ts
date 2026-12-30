import type { UseTRPCQueryResult } from "@trpc/react-query/shared";
import type { trpc, RouterError, RouterOutputs } from "@/lib/trpc";
import {
  firstRetirementProblem,
  type FirstRetirementValues,
} from "@/components/retirement/first-retirement-settings";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import {
  addTypedAccount,
  type PersonDraft,
  type AdminDraft,
  type SavingsDraft,
  type Step,
} from "./wizard-state";
import type { Dispatch, SetStateAction } from "react";

type WizardNavigationParts = {
  adminNeeded: boolean;
  admin: AdminDraft;
  isAdminValid: () => boolean;
  createLocalAdmin: ReturnType<
    typeof trpc.settings.createLocalAdmin.useMutation
  >;
  firstRun: UseTRPCQueryResult<
    RouterOutputs["settings"]["getFirstRunState"],
    RouterError
  >;
  utils: ReturnType<typeof trpc.useUtils>;
  people: PersonDraft[];
  filingStatus: ReturnFilingStatus | null;
  savings: SavingsDraft;
  setSavings: Dispatch<SetStateAction<SavingsDraft>>;
  retirement: FirstRetirementValues;
  /** Saves everything entered, with or without the retirement answers, then calls `onSaved`. */
  saveHousehold: (
    retirement: FirstRetirementValues | null,
    onSaved: () => void | Promise<void>,
  ) => Promise<void>;
  onComplete: () => void | Promise<void>;
  currentStep: Step;
  steps: readonly Step[];
  step: number;
  setCurrentStep: Dispatch<SetStateAction<Step>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setStepError: Dispatch<SetStateAction<string | null>>;
};

/** The wizard's Next, Back and skip actions. Next on Admin creates the admin before any
 *  household data is saved; Next on Retiring, the last question, saves the household. */
export function wizardNavigation({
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
  saveHousehold,
  onComplete,
  currentStep,
  steps,
  step,
  setCurrentStep,
  setError,
  setStepError,
}: WizardNavigationParts) {
  const handleAdminCreate = async () => {
    if (!adminNeeded) return true;
    setError(null);
    try {
      await createLocalAdmin.mutateAsync({
        setupCode: admin.setupCode,
        name: admin.name.trim(),
        email: admin.email.trim(),
        password: admin.password,
      });
      await utils.settings.getFirstRunState.invalidate();
      return true;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to create admin account.",
      );
      // Refused because an admin exists already: move past the step.
      const { data } = await firstRun.refetch();
      if (data?.adminNeeded === false) {
        setError(null);
        setCurrentStep("People");
      }
      return false;
    }
  };

  /** What keeps the current step from being left, in words. */
  const stepProblem = (): string | null => {
    if (currentStep === "Admin" && !isAdminValid())
      return "Complete all fields to continue";
    if (currentStep === "People" && people.length === 0)
      return "Add at least one household member to continue";
    if (currentStep === "People" && filingStatus === null)
      return "Choose how your household files its tax return to continue";
    if (currentStep === "Retiring") return firstRetirementProblem(retirement);
    return null;
  };

  /** Puts the account in the fields in the list; false, and says why, when it can't yet. */
  const addAccount = (): boolean => {
    const result = addTypedAccount(savings, people);
    setStepError("problem" in result ? result.problem : null);
    if ("problem" in result) return false;
    setSavings(result.savings);
    return true;
  };

  const goNext = async () => {
    // Whether there is an Admin step isn't known until the server answers. Going on without
    // the answer would skip it and leave creating the first admin open for longer.
    if (firstRun.isPending) return;
    if (!firstRun.data) {
      setStepError("Couldn't check your sign-in setup. Try again.");
      await firstRun.refetch();
      return;
    }
    const problem = stepProblem();
    setStepError(problem);
    if (problem) return;
    // A balance left in the fields counts without "Add account": it would be lost unseen.
    if (currentStep === "Savings" && savings.typing.balance !== "")
      if (!addAccount()) return;

    if (currentStep === "Answer") {
      await onComplete();
      return;
    }
    if (currentStep === "Admin" && !(await handleAdminCreate())) return;
    if (currentStep === "Admin") {
      // Named, not steps[step + 1]: the Admin step is gone from the list by now.
      setCurrentStep("People");
      return;
    }
    if (currentStep === "Retiring") {
      await saveHousehold(retirement, () => setCurrentStep("Answer"));
      return;
    }
    setCurrentStep(steps[step + 1] ?? "Answer");
  };

  const goBack = () => {
    setStepError(null);
    setCurrentStep(steps[step - 1] ?? "Welcome");
  };

  const skipIncome = () => setCurrentStep("Savings");
  /** Without these there is no answer to show: save the rest and go to the Dashboard. */
  const skipRetirement = async () => {
    setStepError(null);
    await saveHousehold(null, onComplete);
  };

  return { addAccount, goNext, goBack, skipIncome, skipRetirement };
}
