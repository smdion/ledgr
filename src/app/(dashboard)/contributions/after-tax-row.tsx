/** A workplace plan's after-tax money this year, under its owner's accounts: a field an admin edits,
 *  the room left for more, and the limit both count against. */
import { FormInput } from "@/components/forms";
import { HelpTip } from "@/components/ui/help-tip";
import { TABLE_FIXED_CELL } from "@/components/ui/table-frame";
import { AFTER_TAX_ROW_TEXT } from "@/lib/config/after-tax-row-text";
import type { AfterTaxPlan } from "@/lib/pure/contributions/after-tax-room";
import { trpc } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils/format";

/** A row for each plan with an employer to enter it at. */
export function AfterTaxRows({
  plans,
  canEdit,
}: {
  plans: readonly AfterTaxPlan[];
  canEdit: boolean;
}) {
  const utils = trpc.useUtils();
  const setAfterTax = trpc.jobs.setAfterTaxContribution.useMutation({
    // Paycheck reads the amount too: each query may be stale.
    onSuccess: () => utils.invalidate(),
  });
  return plans.map(({ jobId, employer, afterTax, room, over, limit }) => {
    if (jobId === null || employer === null) return null;
    const label = AFTER_TAX_ROW_TEXT.label(employer);
    const stored = afterTax === null ? "" : String(afterTax);
    const save = (typed: string) => {
      const amount = typed === "" ? null : typed;
      if ((amount === null ? null : Number(amount)) !== afterTax)
        setAfterTax.mutate({ id: jobId, amount });
    };
    return (
      <tr
        key={jobId}
        className="border-subtle bg-surface-elevated border-b text-xs"
      >
        <td
          className={`text-secondary max-md:bg-surface-elevated py-1.5 pl-6 max-md:z-10 max-md:pl-4 ${TABLE_FIXED_CELL}`}
        >
          {label}
          <HelpTip text={AFTER_TAX_ROW_TEXT.help} />
        </td>
        <td className="py-1.5 pl-3 text-right">
          {canEdit ? (
            <span className="inline-block w-28">
              <FormInput
                key={stored}
                aria-label={label}
                type="number"
                step="0.01"
                min="0"
                defaultValue={stored}
                placeholder={AFTER_TAX_ROW_TEXT.notEntered}
                className="text-right"
                onBlur={(e) => {
                  if (e.target.validity.valid) save(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            </span>
          ) : (
            <span className="text-muted">
              {afterTax === null
                ? AFTER_TAX_ROW_TEXT.notEntered
                : formatCurrency(afterTax)}
            </span>
          )}
        </td>
        <td className="text-muted py-1.5 pl-3 text-right">
          {room === null
            ? "—"
            : over > 0
              ? AFTER_TAX_ROW_TEXT.over(formatCurrency(over))
              : AFTER_TAX_ROW_TEXT.left(
                  formatCurrency(room),
                  afterTax !== null,
                )}
        </td>
        <td className="text-muted py-1.5 pl-3 text-right">
          {limit === null ? "—" : formatCurrency(limit)}
        </td>
        <td />
      </tr>
    );
  });
}
