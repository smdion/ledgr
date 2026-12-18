import type { PushPreviewItem } from "@/components/ui/push-preview-modal";

/** A linked fund's category figures in the budget app's last sync. */
export type SyncedFundFigures = {
  balance: number;
  budgeted: number;
  activity: number;
  goalTarget: number | null;
};

/** The last sync's figures by fund id, or why there are none: still loading, or the read
 *  failed ("notRead"). */
export type SyncedBalances =
  ReadonlyMap<number, SyncedFundFigures> | "loading" | "notRead";

/** One linked fund in the last sync: still loading, not read, not listed, or its figures. */
export type SyncedFund =
  | { state: "loading" }
  | { state: "notRead" }
  | { state: "notListed" }
  | { state: "listed"; figures: SyncedFundFigures };

/** The savings.listApiBalances query as a map by fund id, or its loading or failed state. */
export function syncedBalancesByFund(query: {
  data?: { balances: ({ goalId: number } & SyncedFundFigures)[] };
  isError: boolean;
}): SyncedBalances {
  if (!query.data) return query.isError ? "notRead" : "loading";
  return new Map(
    query.data.balances.map(
      ({ goalId, balance, budgeted, activity, goalTarget }) => [
        goalId,
        { balance, budgeted, activity, goalTarget },
      ],
    ),
  );
}

export function syncedFund(
  balances: SyncedBalances,
  goalId: number,
): SyncedFund {
  if (typeof balances === "string") return { state: balances };
  const figures = balances.get(goalId);
  return figures ? { state: "listed", figures } : { state: "notListed" };
}

/** A linked fund's goal target in the budget app's last sync, for a push preview. A category
 *  with no goal has a target of none. Any other unknown target (loading, not read, not
 *  listed) is flagged by its reason, never read as $0. */
export function syncedGoalTarget(
  fund: SyncedFund,
): Pick<PushPreviewItem, "currentYnab" | "currentReason"> {
  if (fund.state === "loading")
    return { currentYnab: 0, currentReason: "notLoaded" };
  if (fund.state !== "listed")
    return { currentYnab: 0, currentReason: fund.state };
  return { currentYnab: fund.figures.goalTarget ?? 0 };
}

/** A single fund's push preview (its one item), opened while the last sync loaded, with its
 *  target read once the list is in. A push-all preview (no fund id) is built from a loaded list. */
export function settledPushPreview(
  items: PushPreviewItem[],
  balances: SyncedBalances,
  goalId: number | undefined,
): PushPreviewItem[] {
  if (goalId === undefined || balances === "loading") return items;
  return items.map((item) => {
    if (item.currentReason !== "notLoaded") return item;
    const { currentReason: _loading, ...rest } = item;
    return { ...rest, ...syncedGoalTarget(syncedFund(balances, goalId)) };
  });
}

/** Whether a push writes a fund's monthly target, as pushContributionsToApi decides: an amount
 *  to set, a target to clear, or a target the last sync doesn't list. */
export function writesMonthlyTarget(
  amount: number,
  current: ReturnType<typeof syncedGoalTarget>,
): boolean {
  return (
    amount > 0 || current.currentReason !== undefined || current.currentYnab > 0
  );
}
