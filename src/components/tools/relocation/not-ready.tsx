import {
  QueryBoundary,
  queryPending,
  type BoundaryQuery,
} from "@/components/ui/query-boundary";
import { Skeleton, SkeletonChart } from "@/components/ui/skeleton";
import type { RouterOutputs } from "@/lib/trpc";

/** Why the relocation analysis has nothing to show: still loading or failed (with Retry), else what
 *  it needs. */
export function RelocationNotReady({
  query,
}: {
  query: BoundaryQuery & {
    data: RouterOutputs["projection"]["computeRelocationAnalysis"] | undefined;
  };
}) {
  if (queryPending(query))
    return (
      <QueryBoundary
        query={query}
        what="the relocation analysis"
        fallback={
          <div className="space-y-3">
            <Skeleton className="h-8 w-1/2" />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <SkeletonChart height={80} />
              <SkeletonChart height={80} />
              <SkeletonChart height={80} />
              <SkeletonChart height={80} />
            </div>
          </div>
        }
      />
    );
  return (
    <p className="text-muted text-sm">
      This needs a budget profile and retirement settings (Profiles page).
    </p>
  );
}
