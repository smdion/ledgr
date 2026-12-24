"use client";

/** The House page's Property Taxes card: each year's record, its add form and its edit row. */
import { useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import { EDIT_LOCK_WORDS } from "@/lib/config/display-labels/edit-lock";
import { DeleteRowButton } from "./delete-row-button";
import { useCardEdits } from "./use-card-edits";

/** The card's form, edit row, lock and saves. The page calls it, so they outlast a reload of
 *  its data. */
export function usePropertyTaxEdits(
  thisYear: string,
  invalidateAll: () => void,
) {
  const blank = { assessed: "", amount: "", note: "" };
  // A record's row is named by its year.
  const edits = useCardEdits({ year: thisYear, ...blank });
  const [locked, setLocked] = useState(true);
  const save = trpc.assets.upsertPropertyTax.useMutation({
    onSuccess: () => {
      invalidateAll();
      edits.setAdding(false);
      edits.setEditing(null);
      edits.changeForm(blank);
    },
  });
  const remove = trpc.assets.deletePropertyTax.useMutation({
    onSuccess: invalidateAll,
  });
  return { ...edits, locked, setLocked, save, remove };
}

type Records = RouterOutputs["assets"]["listPropertyTaxes"];
type EditsProps = { edits: ReturnType<typeof usePropertyTaxEdits> };

export function PropertyTaxesCard({
  records,
  edits,
}: EditsProps & { records: Records | undefined }) {
  const { adding, setAdding, form, changeForm, locked, setLocked } = edits;
  return (
    <Card
      title="Property Taxes"
      headerRight={
        <span className="inline-flex items-center gap-2">
          <button
            onClick={() => setLocked((l) => !l)}
            className="text-faint hover:text-primary p-1 transition-colors"
            title={EDIT_LOCK_WORDS.own[locked ? "unlock" : "lock"]}
          >
            {locked ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <LockOpen className="h-3.5 w-3.5" />
            )}
          </button>
          {!locked && (
            <button
              onClick={() => setAdding((p) => !p)}
              className="text-caption bg-surface-elevated text-muted hover:bg-surface-strong rounded px-2 py-1 font-medium transition-colors"
            >
              {adding ? "Cancel" : "+ Add"}
            </button>
          )}
        </span>
      }
    >
      {adding && (
        <div className="mb-2 flex items-center gap-2 border-b py-2">
          <input
            aria-label="Year"
            type="number"
            value={form.year}
            onChange={(e) => changeForm({ year: e.target.value })}
            className="border-strong bg-surface-primary w-16 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
            placeholder="Year"
          />
          <input
            aria-label="Assessed Value"
            type="number"
            value={form.assessed}
            onChange={(e) => changeForm({ assessed: e.target.value })}
            placeholder="Assessed Value"
            className="border-strong bg-surface-primary w-28 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
          />
          <input
            aria-label="Tax Amount"
            type="number"
            value={form.amount}
            onChange={(e) => changeForm({ amount: e.target.value })}
            placeholder="Tax Amount"
            className="border-strong bg-surface-primary w-24 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
            autoFocus
          />
          <input
            aria-label="Note"
            type="text"
            value={form.note}
            onChange={(e) => changeForm({ note: e.target.value })}
            placeholder="Note"
            className="border-strong bg-surface-primary flex-1 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
          />
          <Button
            size="xs"
            onClick={() => {
              if (form.amount && form.year) {
                edits.save.mutate({
                  year: Number(form.year),
                  assessedValue: form.assessed ? Number(form.assessed) : null,
                  taxAmount: Number(form.amount),
                  note: form.note || null,
                });
              }
            }}
            disabled={!form.amount || !form.year}
          >
            Save
          </Button>
        </div>
      )}

      {!records || records.length === 0 ? (
        <p className="text-faint text-sm">No property tax records yet.</p>
      ) : (
        <PropertyTaxTable records={records} edits={edits} />
      )}
    </Card>
  );
}

function PropertyTaxTable({
  records,
  edits,
}: EditsProps & { records: Records }) {
  const { editing, setEditing, locked, drafts, setDraft } = edits;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-muted border-b text-left">
          <th className="py-1 font-medium">Year</th>
          <th className="py-1 text-right font-medium">Assessed Value</th>
          <th className="py-1 text-right font-medium">Tax Amount</th>
          <th className="py-1 text-right font-medium">Eff. Rate</th>
          <th className="py-1 pl-4 font-medium">Note</th>
          <th className="w-8 py-1" />
        </tr>
      </thead>
      <tbody>
        {records.map((pt) =>
          editing === pt.year ? (
            <tr key={pt.year} className="border-subtle border-b bg-blue-50/30">
              <td className="py-1.5 font-medium">{pt.year}</td>
              <td className="py-1.5 text-right">
                <input
                  aria-label="Assessed Value"
                  type="number"
                  value={drafts.assessed ?? ""}
                  onChange={(e) => setDraft("assessed", e.target.value)}
                  className="border-strong bg-surface-primary w-28 rounded border px-2 py-0.5 text-right text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
                  placeholder="Assessed Value"
                />
              </td>
              <td className="py-1.5 text-right">
                <input
                  aria-label="Tax Amount"
                  type="number"
                  value={drafts.amount ?? ""}
                  onChange={(e) => setDraft("amount", e.target.value)}
                  className="border-strong bg-surface-primary w-24 rounded border px-2 py-0.5 text-right text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
                  autoFocus
                />
              </td>
              <td className="py-1.5" />
              <td className="py-1.5 pl-4">
                <input
                  aria-label="Note"
                  type="text"
                  value={drafts.note ?? ""}
                  onChange={(e) => setDraft("note", e.target.value)}
                  className="border-strong bg-surface-primary w-full rounded border px-2 py-0.5 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
                  placeholder="Note"
                />
              </td>
              <td className="py-1.5 whitespace-nowrap">
                <Button
                  size="xs"
                  onClick={() => {
                    const amount = drafts.amount ?? "";
                    if (amount) {
                      edits.save.mutate({
                        year: pt.year,
                        replace: true,
                        assessedValue: drafts.assessed
                          ? Number(drafts.assessed)
                          : null,
                        taxAmount: Number(amount),
                        note: drafts.note || null,
                      });
                    }
                  }}
                  disabled={!drafts.amount}
                >
                  Save
                </Button>
                <button
                  onClick={() => setEditing(null)}
                  className="text-caption bg-surface-elevated text-muted hover:bg-surface-strong ml-1 rounded px-1.5 py-0.5 font-medium transition-colors"
                >
                  Cancel
                </button>
              </td>
            </tr>
          ) : (
            <tr
              key={pt.year}
              className={`group border-subtle hover:bg-surface-sunken border-b ${locked ? "" : "cursor-pointer"}`}
              onClick={() => {
                if (locked) return;
                setEditing(pt.year);
                setDraft(
                  "assessed",
                  pt.assessedValue != null ? String(pt.assessedValue) : "",
                );
                setDraft("amount", String(pt.taxAmount));
                setDraft("note", pt.note ?? "");
              }}
            >
              <td className="py-1.5 font-medium">{pt.year}</td>
              <td className="py-1.5 text-right tabular-nums">
                {pt.assessedValue != null
                  ? formatCurrency(pt.assessedValue)
                  : "—"}
              </td>
              <td className="py-1.5 text-right font-medium tabular-nums">
                {formatCurrency(pt.taxAmount)}
              </td>
              <td className="text-muted py-1.5 text-right tabular-nums">
                {pt.assessedValue != null && pt.assessedValue > 0
                  ? formatPercent(
                      safeDivide(pt.taxAmount, pt.assessedValue, 0)!,
                      2,
                    )
                  : "—"}
              </td>
              <td className="text-muted max-w-xs min-w-[120px] py-1.5 pl-4 text-xs break-words">
                {pt.note ?? ""}
              </td>
              <td className="py-1.5">
                {!locked && pt.id != null && (
                  <DeleteRowButton
                    onDelete={() => edits.remove.mutate({ id: pt.id! })}
                  />
                )}
              </td>
            </tr>
          ),
        )}
      </tbody>
    </table>
  );
}
