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
  retirementSkipped: boolean;
  setRetirementSkipped: Dispatch<SetStateAction<boolean>>;
  /** Saves everything entered, with or without the retirement answers, then calls `onSaved`.
   *  False: nothing was stored, and the wizard says why. */
  saveHousehold: (
    retirement: FirstRetirementValues | null,
    onSaved: () => void | Promise<void>,
  ) => Promise<boolean>;
  onComplete: () => void | Promise<void>;
  currentStep: Step;
  steps: readonly Step[];
  step: number;
  setCurrentStep: Dispatch<SetStateAction<Step>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setStepError: Dispatch<SetStateAction<string | null>>;
};

/** The wizard's Next, Back and skip actions. Leaving Retiring, the last question, saves the
 *  household. While an admin is needed the Admin step comes in between: its Next creates the
 *  admin, then saves. */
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
  retirementSkipped,
  setRetirementSkipped,
  saveHousehold,
  onComplete,
  currentStep,
  steps,
  step,
  setCurrentStep,
  setError,
  setStepError,
}: WizardNavigationParts) {
  /** True once the install has its admin; false, and says why, when it was refused. */
  const createAdmin = async (): Promise<boolean> => {
    setError(null);
    try {
      await createLocalAdmin.mutateAsync({
        setupCode: admin.setupCode,
        name: admin.name.trim(),
        email: admin.email.trim(),
        password: admin.password,
      });
      return true;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to create admin account.",
      );
      // An admin exists already: made in another tab, or made here and its answer lost.
      const { data } = await firstRun.refetch();
      return data?.adminNeeded === false;
    }
  };

  /** Setup's one save. It ends on the first answer; with the retirement questions skipped there
   *  is none to show, so it ends on the Dashboard. */
  const saveAll = (skipped: boolean): Promise<boolean> =>
    skipped
      ? saveHousehold(null, onComplete)
      : saveHousehold(retirement, () => setCurrentStep("Answer"));

  /** Leaves the last question: to the Admin step while an admin is needed, else to the save. */
  const leaveRetirement = async (skipped: boolean) => {
    setRetirementSkipped(skipped);
    if (adminNeeded) setCurrentStep("Admin");
    else await saveAll(skipped);
  };

  /** The admin, then the save. When the save fails, the admin stays and the wizard goes back to
   *  the last question with the reason: sending it again saves the household alone. */
  const leaveAdmin = async () => {
    if (!(await createAdmin()) || (await saveAll(retirementSkipped))) return;
    setCurrentStep("Retiring");
    await utils.settings.getFirstRunState.invalidate();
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
    // the answer would skip it, and once the household is saved it can't be asked again.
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
    if (currentStep === "Admin") {
      await leaveAdmin();
      return;
    }
    if (currentStep === "Retiring") {
      await leaveRetirement(false);
      return;
    }
    setCurrentStep(steps[step + 1] ?? "Answer");
  };

  const goBack = () => {
    setError(null);
    setStepError(null);
    setCurrentStep(steps[step - 1] ?? "Welcome");
  };

  const skipIncome = () => setCurrentStep("Savings");
  const skipRetirement = async () => {
    setStepError(null);
    await leaveRetirement(true);
  };

  return { addAccount, goNext, goBack, skipIncome, skipRetirement };
}
