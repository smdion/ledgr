"use client";

import { trpc, type RouterOutputs } from "@/lib/trpc";
import { useUser, hasPermission } from "@/lib/context/user-context";
import { formatCurrency, formatDate } from "@/lib/utils/format";

type CostBasis = NonNullable<
  RouterOutputs["investments"]["computeAccountInsights"][number]["costBasis"]
>;

/** Stored cost basis vs what the institution's average cost says; one click to use it. */
export function CostBasisSuggestion({
  performanceAccountId,
  c,
}: {
  performanceAccountId: number;
  c: CostBasis;
}) {
  const utils = trpc.useUtils();
  const canSave = hasPermission(useUser(), "performance");
  const save = trpc.performance.updateCostBasis.useMutation({
    onSuccess: () =>
      Promise.all([
        utils.investments.computeAccountInsights.invalidate(),
        utils.performance.invalidate(),
      ]),
  });
  const differs = Math.abs(c.suggested - c.stored) >= 1;
  const costBasis = c.suggested.toFixed(2);
  return (
    <div className="text-xs">
      <p className="text-muted">
        Cost basis recorded:{" "}
        <span className="text-primary">{formatCurrency(c.stored)}</span>
        {differs || !c.complete ? (
          <>
            . From the institution&apos;s average cost
            {c.asOf ? ` (${formatDate(c.asOf, "medium")})` : ""}:{" "}
            <span className="text-primary font-medium">
              {formatCurrency(c.suggested)}
            </span>
            {c.unknownValue > 0 &&
              ` — not counting ${formatCurrency(c.unknownValue)} of holdings with no reported cost`}
            {c.unvalued > 0 &&
              ` — not counting ${c.unvalued} holding${c.unvalued === 1 ? "" : "s"} with no price and no reported value`}
            .{" "}
            {canSave && differs && (
              <button
                type="button"
                className="hover:text-primary underline"
                disabled={save.isPending}
                onClick={() => save.mutate({ performanceAccountId, costBasis })}
              >
                {save.isPending ? "Saving…" : "Use it"}
              </button>
            )}
          </>
        ) : (
          " — matches the institution's average cost."
        )}
      </p>
      {save.isError && (
        <p className="text-red-600">Couldn&apos;t save: {save.error.message}</p>
      )}
    </div>
  );
}
