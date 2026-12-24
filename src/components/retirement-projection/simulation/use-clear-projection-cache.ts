import { trpc } from "@/lib/trpc";
import { toast } from "@/lib/hooks/use-toast";
import type { ProjectionState } from "../projection-table-types";

/** The Clear Cache button's handler: after a confirm, wipes the server's cached projections and
 *  refetches this tab's projection queries. */
export function useClearProjectionCache(
  mutation: ProjectionState["clearProjectionCacheMutation"],
) {
  const utils = trpc.useUtils();
  return () => {
    // Whole-table wipe (no per-household scoping column exists) — confirm
    // since it affects every cached projection, not just this page's.
    if (
      !window.confirm(
        "Clear all cached projection results? Every projection page will recompute on next load.",
      )
    ) {
      return;
    }
    mutation.mutate(undefined, {
      onSuccess: (data) => {
        toast(`Cleared ${data.cleared} cached row(s).`, "success");
        // Clearing the server-side projection_cache doesn't touch this tab's
        // client query cache; invalidate so the page refetches and shows
        // fresh results.
        void utils.projection.invalidate();
      },
      onError: (err) => {
        toast(`Failed to clear cache: ${err.message}`, "error");
      },
    });
  };
}
