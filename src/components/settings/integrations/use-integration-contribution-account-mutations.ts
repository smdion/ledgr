"use client";

/**
 * Mutations linking a budget item to a non-payroll contribution account for push sync.
 * A separate hook so a pending flip doesn't re-render other sections.
 */
import { trpc } from "@/lib/trpc";

export function useIntegrationContributionAccountMutations() {
  const linkContrib = trpc.budget.linkContributionAccount.useMutation();
  const unlinkContrib = trpc.budget.unlinkContributionAccount.useMutation();

  return { linkContrib, unlinkContrib };
}
