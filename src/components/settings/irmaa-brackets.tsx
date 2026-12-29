"use client";

/** Settings tab for managing Medicare IRMAA surcharge brackets by tax year and filing status, with inline threshold/surcharge editing. */
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { formatCurrency } from "@/lib/utils/format";
import {
  BracketTableEditor,
  numericCell,
  type BracketRow,
} from "./bracket-table-editor";

/** A tier as listed; its Part B/Part D split goes back with a save (the server keeps it while
 *  the parts still sum to the surcharge). */
type IrmaaEntry = {
  magiThreshold: number;
  annualSurcharge: number;
  partB?: number;
  partD?: number;
};

export function IrmaaBracketsSettings({ year }: { year: number }) {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  const query = trpc.settings.irmaaBrackets.list.useQuery();
  const invalidate = () => utils.settings.irmaaBrackets.invalidate();
  const updateMutation = trpc.settings.irmaaBrackets.update.useMutation({
    onSuccess: invalidate,
  });
  const resetMutation = trpc.settings.irmaaBrackets.resetToShipped.useMutation({
    onSuccess: invalidate,
  });

  const rows = (query.data ?? []) as BracketRow<IrmaaEntry>[];

  return (
    <BracketTableEditor<IrmaaEntry>
      title="IRMAA Tables"
      noun="IRMAA"
      year={year}
      admin={admin}
      query={query}
      rows={rows}
      entryKey={(e) => e.magiThreshold}
      intro={
        <>
          IRMAA uses a 2-year MAGI lookback — {year} premiums are based on{" "}
          {year - 2} MAGI. Surcharges are per-person (Part B + Part D combined,
          above the standard premium). Brackets are cliff-based — going $1 over
          triggers the full surcharge.
        </>
      }
      sourceNote="Source: CMS Medicare Part B/D premium adjustments. Surcharges are per person per year."
      columns={[
        {
          header: "MAGI Over",
          cell: numericCell<IrmaaEntry>({
            value: (e) => e.magiThreshold,
            display: (e) => formatCurrency(e.magiThreshold),
            field: "magiThreshold",
          }),
        },
        {
          header: "Annual",
          align: "right",
          cell: numericCell<IrmaaEntry>({
            value: (e) => e.annualSurcharge,
            display: (e) => formatCurrency(e.annualSurcharge),
            field: "annualSurcharge",
          }),
        },
        {
          header: "Monthly",
          align: "right",
          cell: (e) => (
            <span className="text-muted text-xs">
              {formatCurrency(e.annualSurcharge / 12)}/mo
            </span>
          ),
        },
      ]}
      onUpdateRow={(id, brackets) => updateMutation.mutate({ id, brackets })}
      onResetRow={(id) => resetMutation.mutateAsync({ id })}
    />
  );
}
