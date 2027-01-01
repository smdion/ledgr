"use client";

/**
 * The savings rate reading at this browser's switches, for every surface that shows the rate: in
 * the page's view, or on a full year at today's rate (`isFullYear`) whatever the view. The toggles
 * flip a switch from what the reading shows.
 */
import { trpc } from "@/lib/trpc";
import { useScenario } from "@/lib/context/scenario-context";
import { useContributionSummaryInput } from "@/lib/hooks/use-contribution-summary-input";
import { useSavingsRateChoices } from "@/lib/hooks/use-savings-rate-options";

export function useSavingsRateReading({ isFullYear = false } = {}) {
  const { viewMode } = useScenario();
  const choices = useSavingsRateChoices();
  const summaryInput = useContributionSummaryInput();
  const input = {
    ...summaryInput,
    ...(isFullYear
      ? { isFullYear, viewMode: "projected" as const }
      : { viewMode }),
    match: choices.match,
    includePortfolio: choices.includePortfolio,
  };
  // A switch change keeps the last reading on screen until the new one arrives.
  const reading = trpc.projection.readings.getSavingsRate.useQuery(input, {
    placeholderData: (prev) => prev,
  });
  const switches = reading.data?.switches;
  return {
    reading,
    input,
    toggleMatch: () => switches && choices.toggleMatch(switches.excludeMatch),
    togglePortfolio: () =>
      switches && choices.togglePortfolio(switches.includePortfolio),
  };
}
