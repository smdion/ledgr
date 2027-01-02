import { confirm } from "@/components/ui/confirm-dialog";
import { toast } from "@/lib/hooks/use-toast";
import type { ProjectionState } from "../projection-table-types";

/** The Clear Cache button's handler: after a confirm, wipes the server's cached projections,
 *  so the page runs them again. */
export function useClearProjectionCache(
  mutation: ProjectionState["clearProjectionCacheMutation"],
) {
  return async () => {
    // Whole-table wipe (no per-household scoping column exists) — confirm
    // since it affects every cached projection, not just this page's.
    if (
      !(await confirm(
        "Clear all cached projection results? Every projection page will recompute on next load.",
      ))
    ) {
      return;
    }
    mutation.mutate(undefined, {
      onSuccess: (data) => {
        toast(`Cleared ${data.cleared} cached row(s).`, "success");
      },
      onError: (err) => {
        toast(`Failed to clear cache: ${err.message}`, "error");
      },
    });
  };
}
