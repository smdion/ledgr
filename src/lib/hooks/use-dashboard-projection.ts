"use client";

/**
 * The dashboard's live-plan projection. Every dashboard surface sends the same
 * engine input so they share one query entry and one projection-cache row.
 */
import { trpc } from "@/lib/trpc";
import { usePlanEngineInput } from "@/lib/hooks/use-plan-engine-input";
import { projectedFiYear } from "@/lib/pure/advice/milestones/milestones.shared";
import { milestoneProjectionYears } from "@/lib/pure/advice/milestones/input";
import type { PlanStart } from "@/lib/pure/household/household-timeline";

/** The plan's projection (usePlanEngineInput — the same input the
 *  Retirement page sends, so the dashboard reads the page's cached runs). */
export function useDashboardProjection() {
  const { input: engineInput, ready, gate } = usePlanEngineInput();
  const query = trpc.projection.computeProjection.useQuery(engineInput, {
    enabled: ready,
  });
  // Not ready = still loading (a disabled query reports isLoading false,
  // which would read as "no projection" for a moment).
  return {
    engineInput,
    ready,
    gate,
    ...query,
    isLoading: query.isLoading || !ready,
  };
}

/**
 * When the live plan reaches the FI number (in `asOf`'s dollars), with
 * today's cash held flat. `fi` is null when it never does; `hasProjection` is
 * false until a projection exists, with `notConfigured` naming what it waits for.
 */
export function useProjectedFiYear(
  fiTargetToday: number | null,
  cashToday: number,
  asOf: PlanStart,
) {
  const { data, isLoading } = useDashboardProjection();
  if (!data?.result)
    return {
      isLoading,
      hasProjection: false,
      notConfigured:
        data && "notConfigured" in data ? data.notConfigured : null,
      fi: null,
    } as const;
  const years = milestoneProjectionYears(
    data.result.projectionByYear,
    cashToday,
  );
  const { annualInflation } = data.settings;
  const prices = { planStart: asOf, annualInflation };
  return {
    isLoading,
    hasProjection: true,
    notConfigured: null,
    fi: projectedFiYear({ years, prices }, fiTargetToday),
  } as const;
}
