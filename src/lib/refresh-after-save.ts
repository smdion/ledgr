/**
 * The one rule for what a save refreshes: every loaded figure. Most figures read the household's
 * data without naming what they read, so a list of the queries a save touches leaves some out.
 * The queries on screen are asked for again now; the others when their page next opens.
 * The server keeps the plan's and the Simulation's results by their input, so a save that changes
 * neither doesn't run them again.
 */
import type { MutationMeta, QueryClient } from "@tanstack/react-query";

interface SaveMeta extends Record<string, unknown> {
  /** The save stays pending, and its `onSuccess` waits, until the figures on screen are fresh.
   *  Without it both go ahead while the figures load. */
  waitsForRefresh?: true;
  /** Opts out: it saves nothing (a preview), or something no figure reads (a tab, a dismissed
   *  card, a milestone's date). The caller then refreshes the one query that holds it. */
  movesNoFigure?: true;
}

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: SaveMeta;
  }
}

/** Options for a mutation whose controls stay busy until the new figures are in. */
export const WAITS_FOR_REFRESH = {
  meta: { waitsForRefresh: true },
} as const;

/** For a caller that waits on one query of the refresh: joins the read the save started, instead
 *  of starting it again. */
export const JOIN_REFRESH = { cancelRefetch: false } as const;

/** Runs after every successful mutation, before the mutation's own `onSuccess`. */
export function refreshAfterSave(
  client: Pick<QueryClient, "invalidateQueries">,
  meta: MutationMeta | undefined,
): Promise<void> | undefined {
  if (meta?.movesNoFigure) return undefined;
  const refreshed = client.invalidateQueries();
  return meta?.waitsForRefresh ? refreshed : undefined;
}
