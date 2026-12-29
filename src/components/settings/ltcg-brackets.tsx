"use client";

/** Settings tab for managing long-term capital gains tax brackets by tax year and filing status, with inline threshold/rate editing. */
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { InlineEdit } from "@/components/ui/inline-edit";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { percentForForm, rateNumberToStore } from "@/lib/utils/match-rate";
import {
  BracketTableEditor,
  numericCell,
  type BracketRow,
} from "./bracket-table-editor";

type LtcgEntry = { threshold: number | null; rate: number };

export function LtcgBracketsSettings({ year }: { year: number }) {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  const query = trpc.settings.ltcgBrackets.list.useQuery();
  const invalidate = () => utils.settings.ltcgBrackets.invalidate();
  const updateMutation = trpc.settings.ltcgBrackets.update.useMutation({
    onSuccess: invalidate,
  });
  const resetMutation = trpc.settings.ltcgBrackets.resetToShipped.useMutation({
    onSuccess: invalidate,
  });

  const rows = (query.data ?? []) as BracketRow<LtcgEntry>[];

  return (
    <BracketTableEditor<LtcgEntry>
      title="Long-Term Capital Gains Brackets"
      noun="LTCG"
      year={year}
      admin={admin}
      query={query}
      rows={rows}
      // Index prefix, not just `threshold`: two rows can share one (thresholds only never go
      // down), and a duplicate React key lets an edit stick to the wrong row.
      entryKey={(e, i) => `${i}-${e.threshold}`}
      sourceNote="Source: IRS Revenue Procedure (adjusted annually for inflation). Rates apply to long-term gains based on total taxable income. Edit rates as percentages (e.g., enter 15 for 15%)."
      columns={[
        {
          header: "Up To",
          cell: (entry, { onSave, isEditable }) =>
            entry.threshold === null ? (
              <span className="text-muted text-sm">Above</span>
            ) : (
              <InlineEdit
                value={entry.threshold.toString()}
                formatDisplay={() => formatCurrency(entry.threshold as number)}
                parseInput={(raw) => raw.replace(/[$,\s]/g, "")}
                onSave={(v) => {
                  const n = parseFloat(v);
                  if (!isNaN(n)) onSave({ threshold: n });
                }}
                type="number"
                className="text-sm"
                isEditable={isEditable}
              />
            ),
        },
        {
          header: "Rate",
          align: "right",
          cell: numericCell<LtcgEntry>({
            value: (e) => Number(percentForForm(e.rate)),
            display: (e) => formatPercent(e.rate, 1),
            field: "rate",
            strip: (raw) => raw.replace(/%/g, "").trim(),
            transform: (n) => rateNumberToStore(n),
          }),
        },
      ]}
      onUpdateRow={(id, brackets) => updateMutation.mutate({ id, brackets })}
      onResetRow={(id) => resetMutation.mutateAsync({ id })}
    />
  );
}
