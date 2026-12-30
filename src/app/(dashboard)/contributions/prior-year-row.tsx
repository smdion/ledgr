import type { RouterOutputs, trpc } from "@/lib/trpc";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";
import { TABLE_FIXED_CELL } from "@/components/ui/table-frame";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";

type FieldAccount = Pick<
  AccountTypeSnapshot,
  "groupKey" | "accountType" | "parentCategory"
>;

/**
 * A prior-year field's name: its owner and account, so two people's same-type fields read apart.
 * The parent (Retirement, Portfolio) joins it when the owner holds that account type under both.
 */
export function priorYearFieldName(
  owner: string,
  a: FieldAccount,
  ownersAccounts: readonly FieldAccount[],
) {
  const twice = ownersAccounts.some(
    (b) => b.groupKey !== a.groupKey && b.accountType === a.accountType,
  );
  const account = twice
    ? `${a.accountType} (${a.parentCategory})`
    : a.accountType;
  return `${owner} ${account} prior-year amount`;
}

export type PriorYearRowProps = {
  a: AccountTypeSnapshot;
  /** The field's name (priorYearFieldName). */
  fieldName: string;
  priorYearWindow: RouterOutputs["contribution"]["computeSummary"]["priorYearWindow"];
  canEditPriorYear: boolean;
  setPriorYear: ReturnType<
    typeof trpc.contribution.accounts.setPriorYearAmount.useMutation
  >;
};

/** An account's prior-year money: a field when one contribution holds it and you can edit. */
export function PriorYearRow({
  a,
  fieldName,
  priorYearWindow,
  canEditPriorYear,
  setPriorYear,
}: PriorYearRowProps) {
  return (
    <>
      {a.priorYear && (
        <tr className="border-subtle bg-surface-elevated border-b">
          <td
            className={`text-secondary max-md:bg-surface-elevated py-1.5 pl-6 text-xs max-md:z-10 max-md:pl-4 ${TABLE_FIXED_CELL}`}
          >
            Prior year ({priorYearWindow?.priorYear})
          </td>
          <td className="py-1.5 pl-3 text-right">
            {canEditPriorYear && a.priorYear.contribs.length === 1 ? (
              <input
                aria-label={fieldName}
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
          <td className="text-muted py-1.5 pl-3 text-right text-xs">
            {formatCurrency(a.priorYear.remaining)} left
          </td>
          <td className="text-muted py-1.5 pl-3 text-right text-xs">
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
