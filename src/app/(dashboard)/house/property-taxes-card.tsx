"use client";

/** The House page's Property Taxes card: each year's record, its add form and its edit row. */
import { useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { useDraftCommit } from "@/lib/hooks/use-draft-commit";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";

/** The card's form, edit row, lock and saves. The page calls it, so they outlast a reload of
 *  its data. */
export function usePropertyTaxEdits(
  thisYear: string,
  invalidateAll: () => void,
) {
  const [addingTax, setAddingTax] = useState(false);
  const [taxYear, setTaxYear] = useState(thisYear);
  const [taxAssessed, setTaxAssessed] = useState("");
  const [taxAmount, setTaxAmount] = useState("");
  const [taxNote, setTaxNote] = useState("");
  const [editingTax, setEditingTax] = useState<number | null>(null); // its year
  const [taxLocked, setTaxLocked] = useState(true);
  const { drafts: taxDraft, setDraft: setTaxDraft } = useDraftCommit();
  const upsertTaxMutation = trpc.assets.upsertPropertyTax.useMutation({
    onSuccess: () => {
      invalidateAll();
      setAddingTax(false);
      setEditingTax(null);
      setTaxAssessed("");
      setTaxAmount("");
      setTaxNote("");
    },
  });
  const deleteTaxMutation = trpc.assets.deletePropertyTax.useMutation({
    onSuccess: invalidateAll,
  });
  return {
    addingTax,
    setAddingTax,
    taxYear,
    setTaxYear,
    taxAssessed,
    setTaxAssessed,
    taxAmount,
    setTaxAmount,
    taxNote,
    setTaxNote,
    editingTax,
    setEditingTax,
    taxLocked,
    setTaxLocked,
    taxDraft,
    setTaxDraft,
    upsertTaxMutation,
    deleteTaxMutation,
  };
}

type Records = RouterOutputs["assets"]["listPropertyTaxes"];
type EditsProps = { edits: ReturnType<typeof usePropertyTaxEdits> };

export function PropertyTaxesCard({
  records,
  edits,
}: EditsProps & { records: Records | undefined }) {
  const { addingTax, setAddingTax, taxLocked, setTaxLocked } = edits;
  const { taxYear, taxAssessed, taxAmount } = edits;
  return (
    <Card
      title="Property Taxes"
      headerRight={
        <span className="inline-flex items-center gap-2">
          <button
            onClick={() => setTaxLocked((l) => !l)}
            className="text-faint hover:text-primary p-1 transition-colors"
            title={taxLocked ? "Unlock to edit" : "Lock editing"}
          >
            {taxLocked ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <LockOpen className="h-3.5 w-3.5" />
            )}
          </button>
          {!taxLocked && (
            <button
              onClick={() => setAddingTax((p) => !p)}
              className="text-caption bg-surface-elevated text-muted hover:bg-surface-strong rounded px-2 py-1 font-medium transition-colors"
            >
              {addingTax ? "Cancel" : "+ Add"}
            </button>
          )}
        </span>
      }
    >
      {addingTax && (
        <div className="mb-2 flex items-center gap-2 border-b py-2">
          <input
            aria-label="Year"
            type="number"
            value={taxYear}
            onChange={(e) => edits.setTaxYear(e.target.value)}
            className="border-strong bg-surface-primary w-16 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
            placeholder="Year"
          />
          <input
            aria-label="Assessed Value"
            type="number"
            value={taxAssessed}
            onChange={(e) => edits.setTaxAssessed(e.target.value)}
            placeholder="Assessed Value"
            className="border-strong bg-surface-primary w-28 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
          />
          <input
            aria-label="Tax Amount"
            type="number"
            value={taxAmount}
            onChange={(e) => edits.setTaxAmount(e.target.value)}
            placeholder="Tax Amount"
            className="border-strong bg-surface-primary w-24 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
            autoFocus
          />
          <input
            aria-label="Note"
            type="text"
            value={edits.taxNote}
            onChange={(e) => edits.setTaxNote(e.target.value)}
            placeholder="Note"
            className="border-strong bg-surface-primary flex-1 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
          />
          <Button
            size="xs"
            onClick={() => {
              if (taxAmount && taxYear) {
                edits.upsertTaxMutation.mutate({
                  year: Number(taxYear),
                  assessedValue: taxAssessed ? Number(taxAssessed) : null,
                  taxAmount: Number(taxAmount),
                  note: edits.taxNote || null,
                });
              }
            }}
            disabled={!taxAmount || !taxYear}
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

function PropertyTaxTable(props: EditsProps & { records: Records }) {
  const { editingTax, setEditingTax, taxLocked, taxDraft, setTaxDraft } =
    props.edits;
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
        {props.records.map((pt) =>
          editingTax === pt.year ? (
            <tr key={pt.year} className="border-subtle border-b bg-blue-50/30">
              <td className="py-1.5 font-medium">{pt.year}</td>
              <td className="py-1.5 text-right">
                <input
                  aria-label="Assessed Value"
                  type="number"
                  value={taxDraft.assessed ?? ""}
                  onChange={(e) => setTaxDraft("assessed", e.target.value)}
                  className="border-strong bg-surface-primary w-28 rounded border px-2 py-0.5 text-right text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
                  placeholder="Assessed Value"
                />
              </td>
              <td className="py-1.5 text-right">
                <input
                  aria-label="Tax Amount"
                  type="number"
                  value={taxDraft.amount ?? ""}
                  onChange={(e) => setTaxDraft("amount", e.target.value)}
                  className="border-strong bg-surface-primary w-24 rounded border px-2 py-0.5 text-right text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
                  autoFocus
                />
              </td>
              <td className="py-1.5" />
              <td className="py-1.5 pl-4">
                <input
                  aria-label="Note"
                  type="text"
                  value={taxDraft.note ?? ""}
                  onChange={(e) => setTaxDraft("note", e.target.value)}
                  className="border-strong bg-surface-primary w-full rounded border px-2 py-0.5 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
                  placeholder="Note"
                />
              </td>
              <td className="py-1.5 whitespace-nowrap">
                <Button
                  size="xs"
                  onClick={() => {
                    const amount = taxDraft.amount ?? "";
                    if (amount) {
                      props.edits.upsertTaxMutation.mutate({
                        year: pt.year,
                        replace: true,
                        assessedValue: taxDraft.assessed
                          ? Number(taxDraft.assessed)
                          : null,
                        taxAmount: Number(amount),
                        note: taxDraft.note || null,
                      });
                    }
                  }}
                  disabled={!taxDraft.amount}
                >
                  Save
                </Button>
                <button
                  onClick={() => setEditingTax(null)}
                  className="text-caption bg-surface-elevated text-muted hover:bg-surface-strong ml-1 rounded px-1.5 py-0.5 font-medium transition-colors"
                >
                  Cancel
                </button>
              </td>
            </tr>
          ) : (
            <tr
              key={pt.year}
              className={`group border-subtle hover:bg-surface-sunken border-b ${taxLocked ? "" : "cursor-pointer"}`}
              onClick={() => {
                if (taxLocked) return;
                setEditingTax(pt.year);
                setTaxDraft(
                  "assessed",
                  pt.assessedValue != null ? String(pt.assessedValue) : "",
                );
                setTaxDraft("amount", String(pt.taxAmount));
                setTaxDraft("note", pt.note ?? "");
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
                {!taxLocked && pt.id != null && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      props.edits.deleteTaxMutation.mutate({ id: pt.id! });
                    }}
                    className="text-faint p-0.5 transition-all hover:text-red-600 md:opacity-0 md:group-hover:opacity-100"
                    title="Delete"
                  >
                    <svg
                      aria-hidden="true"
                      className="h-3.5 w-3.5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                )}
              </td>
            </tr>
          ),
        )}
      </tbody>
    </table>
  );
}
