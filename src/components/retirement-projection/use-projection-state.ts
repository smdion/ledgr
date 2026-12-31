/** Projection state — composes form state, data-fetching queries, and derived computations into a single hook, with override setters that also save. */
import { useCallback } from "react";
import type { AccumOverride, DecumOverride } from "./types";
import { useProjectionFormState } from "./use-projection-form-state";
import { useProjectionQueries } from "./use-projection-queries";
import { useProjectionDerived } from "./use-projection-derived";
import { useAccountsWithoutContributions } from "./use-accounts-without-contributions";

import type { UseProjectionStateProps } from "./use-projection-state.types";

export function useProjectionState(props: UseProjectionStateProps) {
  const retirementProfileId = props.retirementProfileId ?? null;
  const form = useProjectionFormState(retirementProfileId);
  const queries = useProjectionQueries(form, props);
  const derived = useProjectionDerived(form, queries, props);
  const accountsWithoutContributions = useAccountsWithoutContributions(
    queries.engineQuery.data,
    props.parentCategoryFilter,
  );

  /** Saves one kind's rows on the Retirement Profile shown. */
  const save = useCallback(
    (
      overrideType: "accumulation" | "decumulation",
      rows: AccumOverride[] | DecumOverride[],
    ) => {
      if (retirementProfileId === null) return;
      const set = { overrideType, profileId: retirementProfileId };
      if (rows.length > 0)
        queries.saveProjectionOverrides.mutate({
          ...set,
          // eslint-disable-next-line no-restricted-syntax -- Drizzle JSONB requires Record<string, unknown>[]
          overrides: rows as unknown as Record<string, unknown>[],
        });
      else queries.clearProjectionOverrides.mutate(set);
    },
    [queries, retirementProfileId],
  );

  // Persistent override setters — update state AND save to DB
  const setAccumOverrides = useCallback(
    (
      updater: AccumOverride[] | ((prev: AccumOverride[]) => AccumOverride[]),
    ) => {
      form.setAccumOverrides((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        save("accumulation", next);
        return next;
      });
    },
    [form, save],
  );

  const setDecumOverrides = useCallback(
    (
      updater: DecumOverride[] | ((prev: DecumOverride[]) => DecumOverride[]),
    ) => {
      form.setDecumOverrides((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        save("decumulation", next);
        return next;
      });
    },
    [form, save],
  );

  return {
    // Form state (override setAccumOverrides/setDecumOverrides with persistent versions)
    ...form,
    setAccumOverrides,
    setDecumOverrides,
    dollarMode: props.dollarMode,
    retirementProfileId,

    // Queries + mutations
    ...queries,

    // Derived data
    ...derived,
    accountsWithoutContributions,
  };
}
