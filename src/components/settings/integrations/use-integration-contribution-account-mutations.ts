"use client";

/**
 * Mutations linking a budget item to a non-payroll contribution account for push sync.
 * A separate hook so a pending flip doesn't re-render other sections. A linked item takes its
 * account's amount, so the budget and the plan's spending can move: every query is refreshed.
 */
import { trpc } from "@/lib/trpc";

export function useIntegrationContributionAccountMutations() {
  const utils = trpc.useUtils();
  const refresh = { onSuccess: () => void utils.invalidate() };

  const linkContrib = trpc.budget.linkContributionAccount.useMutation(refresh);
  const unlinkContrib =
    trpc.budget.unlinkContributionAccount.useMutation(refresh);

  return { linkContrib, unlinkContrib };
}
