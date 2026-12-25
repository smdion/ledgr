import type { RouterOutputs, trpc } from "@/lib/trpc";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";

export type PriorYearRowProps = {
  a: AccountTypeSnapshot;
  /** The account owner's name, so two people's same-type fields read apart. */
  owner: string;
  priorYearWindow: RouterOutputs["contribution"]["computeSummary"]["priorYearWindow"];
  canEditPriorYear: boolean;
  setPriorYear: ReturnType<
    typeof trpc.contribution.accounts.setPriorYearAmount.useMutation
  >;
};

/** An account's prior-year money: a field when one contribution holds it and you can edit. */
export function PriorYearRow({
  a,
  owner,
  priorYearWindow,
  canEditPriorYear,
  setPriorYear,
}: PriorYearRowProps) {
  return (
    <>
      {a.priorYear && (
        <tr className="border-subtle bg-surface-elevated border-b">
          <td className="text-secondary py-1.5 pl-6 text-xs">
            Prior year ({priorYearWindow?.priorYear})
          </td>
          <td className="py-1.5 text-right">
            {canEditPriorYear && a.priorYear.contribs.length === 1 ? (
              <input
                aria-label={`${owner} ${a.accountType} prior-year amount`}
                type="number"
                step="0.01"
                min="0"
                max={a.priorYear.limit}
                defaultValue={a.priorYear.amount || ""}
                placeholder="0"
                className="bg-surface-primary text-primary border-subtle w-24 rounded border px-1.5 py-0.5 text-right text-xs"
                onBlur={(e) => {
                  const val = e.target.value || "0";
                  if (Number(val) !== a.priorYear!.amount) {
                    const contribId = a.priorYear!.contribs[0]?.id;
                    if (contribId != null) {
                      setPriorYear.mutate({
                        id: contribId,
                        priorYearContribAmount: val,
                      });
                    }
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            ) : canEditPriorYear && a.priorYear.contribs.length > 1 ? (
              <span className="text-muted text-xs">
                {formatCurrency(a.priorYear.amount)} (split)
              </span>
            ) : (
              <span className="text-muted text-xs">
                {formatCurrency(a.priorYear.amount)}
              </span>
            )}
          </td>
          <td className="text-muted py-1.5 text-right text-xs">
            {formatCurrency(a.priorYear.remaining)} left
          </td>
          <td className="text-muted py-1.5 text-right text-xs">
            {formatCurrency(a.priorYear.limit)}
          </td>
          <td className="py-1.5 pl-4">
            <div className="flex items-center gap-2">
              <div className="bg-surface-sunken h-1.5 flex-1 overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-blue-500"
                  style={{
                    width: `${Math.min(100, safeDivide(a.priorYear.amount, a.priorYear.limit, 0) * 100)}%`,
                  }}
                />
              </div>
              <span className="text-caption text-muted w-10 text-right">
                {renderPriorYearShare(a.priorYear)}
              </span>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** A prior-year row's share of its limit, or a dash when it has none. */
function renderPriorYearShare(priorYear: { amount: number; limit: number }) {
  const priorYearRatio = safeDivide(priorYear.amount, priorYear.limit, null);
  return priorYearRatio === null ? "—" : formatPercent(priorYearRatio, 0);
}
