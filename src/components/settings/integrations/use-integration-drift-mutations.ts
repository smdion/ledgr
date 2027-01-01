"use client";

/**
 * Mutations for the preview panel header: bulk name-drift reconciliation and the profile/column
 * selectors. A separate hook so a pending flip doesn't re-render other sections.
 */
import { trpc } from "@/lib/trpc";

export function useIntegrationDriftMutations() {
  const syncAllNames = trpc.sync.syncAllNames.useMutation();
  const setLinkedProfile = trpc.sync.setLinkedProfile.useMutation();
  const setLinkedColumn = trpc.sync.setLinkedColumn.useMutation();

  return { syncAllNames, setLinkedProfile, setLinkedColumn };
}
