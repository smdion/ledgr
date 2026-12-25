"use client";

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { Card } from "@/components/ui/card";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils/format";
import { HelpTip } from "@/components/ui/help-tip";
import { LOAN_TIPS } from "@/lib/config/display-labels/debt-help";
import { confirm } from "@/components/ui/confirm-dialog";
import { Button, IconButton } from "@/components/ui/button";
import { TextAction } from "@/components/ui/text-action";
import { FormInput } from "@/components/forms";
import type { WhatIfResultRow, WhatIfScenarioRow } from "./types";

export function WhatIfSection({
  whatIfResults,
  whatIfScenarios,
}: {
  whatIfResults: WhatIfResultRow[];
  whatIfScenarios: WhatIfScenarioRow[];
}) {
  const utils = trpc.useUtils();
  const canEdit = isAdmin(useUser()); // every scenario save is admin-only
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [oneTimeAmount, setOneTimeAmount] = useState("");

  const createMut = trpc.mortgage.mortgageWhatIfScenarios.create.useMutation({
    onSuccess: () => {
      utils.mortgage.computeActiveSummary.invalidate();
      setAdding(false);
      resetForm();
    },
  });

  const updateMut = trpc.mortgage.mortgageWhatIfScenarios.update.useMutation({
    onSuccess: () => {
      utils.mortgage.computeActiveSummary.invalidate();
      setEditingId(null);
      resetForm();
    },
  });

  const deleteMut = trpc.mortgage.mortgageWhatIfScenarios.delete.useMutation({
    onSuccess: () => utils.mortgage.computeActiveSummary.invalidate(),
  });

  const reorderMut = trpc.mortgage.mortgageWhatIfScenarios.update.useMutation({
    onSuccess: () => utils.mortgage.computeActiveSummary.invalidate(),
  });

  function resetForm() {
    setLabel("");
    setAmount("");
    setOneTimeAmount("");
  }

  function startEdit(s: WhatIfScenarioRow) {
    setEditingId(s.id);
    setLabel(s.label);
    setAmount(s.extraMonthlyPrincipal);
    setOneTimeAmount(
      s.extraOneTimePayment !== "0" ? s.extraOneTimePayment : "",
    );
    setAdding(false);
  }

  function cancelEdit() {
    setEditingId(null);
    setAdding(false);
    resetForm();
  }

  async function handleSwap(indexA: number, indexB: number) {
    const a = whatIfScenarios[indexA];
    const b = whatIfScenarios[indexB];
    if (!a || !b) return;
    // Swap sortOrder values — sequenced (not fired concurrently) so the
    // server can't process the pair out of order.
    await reorderMut.mutateAsync({
      id: a.id,
      label: a.label,
      extraMonthlyPrincipal: a.extraMonthlyPrincipal,
      extraOneTimePayment: a.extraOneTimePayment,
      sortOrder: b.sortOrder,
    });
    await reorderMut.mutateAsync({
      id: b.id,
      label: b.label,
      extraMonthlyPrincipal: b.extraMonthlyPrincipal,
      extraOneTimePayment: b.extraOneTimePayment,
      sortOrder: a.sortOrder,
    });
  }

  function handleSave() {
    if (!label.trim() || !amount.trim()) return;
    if (editingId !== null) {
      const existing = whatIfScenarios.find((s) => s.id === editingId);
      updateMut.mutate({
        id: editingId,
        label: label.trim(),
        extraMonthlyPrincipal: amount.trim(),
        extraOneTimePayment: oneTimeAmount.trim() || "0",
        sortOrder: existing?.sortOrder ?? 0,
      });
    } else {
      const maxSort = whatIfScenarios.reduce(
        (m, s) => Math.max(m, s.sortOrder),
        0,
      );
      createMut.mutate({
        label: label.trim(),
        extraMonthlyPrincipal: amount.trim(),
        extraOneTimePayment: oneTimeAmount.trim() || "0",
        sortOrder: maxSort + 1,
      });
    }
  }

  return (
    <Card
      title={
        <>
          What-If Scenarios
          <HelpTip text={LOAN_TIPS.whatIf} />
        </>
      }
      className="mb-6"
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="text-muted py-2 pr-4 text-left font-medium">
                Scenario
              </th>
              <th className="text-muted px-4 py-2 text-right font-medium">
                Payoff Date
              </th>
              <th className="text-muted px-4 py-2 text-right font-medium">
                Total Interest
              </th>
              <th className="text-muted px-4 py-2 text-right font-medium">
                Interest Saved
              </th>
              <th className="text-muted px-4 py-2 text-right font-medium">
                Months Saved
              </th>
              {canEdit && (
                <>
                  <th className="text-muted w-16 px-2 py-2 text-center font-medium">
                    Order
                  </th>
                  <th className="text-muted w-20 py-2 pl-4 text-right font-medium" />
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {whatIfResults.map((s) => {
              const scenarioRow = s.scenarioId
                ? whatIfScenarios.find((sc) => sc.id === s.scenarioId)
                : whatIfScenarios.find((sc) => s.label.endsWith(sc.label));
              return (
                <tr key={s.label} className="border-subtle border-b">
                  <td className="py-2 pr-4 font-medium">{s.label}</td>
                  <td className="px-4 py-2 text-right">
                    {formatDate(s.payoffDate, "short")}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {formatCurrency(s.totalInterest)}
                  </td>
                  <td className="px-4 py-2 text-right text-green-700">
                    {formatCurrency(s.interestSaved)}
                  </td>
                  <td className="px-4 py-2 text-right text-green-700">
                    {formatNumber(s.monthsSaved)}
                  </td>
                  {canEdit && (
                    <ScenarioActionCells
                      scenarioRow={scenarioRow}
                      whatIfScenarios={whatIfScenarios}
                      handleSwap={handleSwap}
                      reorderMut={reorderMut}
                      onEdit={startEdit}
                      onDelete={(id) => deleteMut.mutate({ id })}
                    />
                  )}
                </tr>
              );
            })}

            {/* Inline add / edit form */}
            {(adding || editingId !== null) && (
              <tr className="border-subtle bg-surface-sunken border-b">
                <td className="py-2 pr-4" colSpan={3}>
                  <div className="grid gap-2 sm:grid-cols-[9rem_7rem_9rem]">
                    <FormInput
                      aria-label="Scenario label"
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="Label (e.g. +$200/mo)"
                    />
                    <FormInput
                      aria-label="Scenario extra payment per month"
                      type="number"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="Extra $/mo"
                      step="50"
                      min="0"
                    />
                    <FormInput
                      aria-label="Scenario one-time payment"
                      type="number"
                      value={oneTimeAmount}
                      onChange={(e) => setOneTimeAmount(e.target.value)}
                      placeholder="One-time $ (optional)"
                      step="1000"
                      min="0"
                    />
                  </div>
                </td>
                <td colSpan={3} />
                <td className="py-2 pl-4 text-right">
                  <div className="flex justify-end gap-1">
                    <Button
                      size="xs"
                      onClick={handleSave}
                      disabled={createMut.isPending || updateMut.isPending}
                    >
                      {editingId !== null ? "Save" : "Add"}
                    </Button>
                    <Button variant="ghost" size="xs" onClick={cancelEdit}>
                      Cancel
                    </Button>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {canEdit && !adding && editingId === null && (
        <TextAction
          tone="link"
          className="mt-3"
          onClick={() => {
            setAdding(true);
            resetForm();
          }}
        >
          + Add scenario
        </TextAction>
      )}

      {whatIfResults.length === 0 && !adding && (
        <p className="text-faint mt-2 text-sm">
          No scenarios configured.{canEdit && " Add one above."}
        </p>
      )}
    </Card>
  );
}

/** A scenario row's Order and Edit/Delete cells, for a viewer who can save. */
function ScenarioActionCells({
  scenarioRow,
  whatIfScenarios,
  handleSwap,
  reorderMut,
  onEdit,
  onDelete,
}: {
  scenarioRow: WhatIfScenarioRow | undefined;
  whatIfScenarios: WhatIfScenarioRow[];
  handleSwap: (indexA: number, indexB: number) => Promise<void>;
  reorderMut: { isPending: boolean };
  onEdit: (row: WhatIfScenarioRow) => void;
  onDelete: (id: number) => void;
}) {
  return (
    <>
      <td className="px-2 py-2 text-center">
        {scenarioRow &&
          renderReorderButtons(
            handleSwap,
            reorderMut,
            scenarioRow,
            whatIfScenarios,
          )}
      </td>
      <td className="py-2 pl-4 text-right">
        {scenarioRow && (
          <div className="flex justify-end gap-2">
            <TextAction tone="link" onClick={() => onEdit(scenarioRow)}>
              Edit
            </TextAction>
            <TextAction
              tone="danger"
              onClick={async () => {
                if (
                  await confirm(
                    `Delete scenario "${scenarioRow.label}"?`,
                    "Delete scenario",
                  )
                )
                  onDelete(scenarioRow.id);
              }}
              title="Delete"
            >
              Delete
            </TextAction>
          </div>
        )}
      </td>
    </>
  );
}

/** A scenario row's move up and move down buttons. */
function renderReorderButtons(
  handleSwap: (indexA: number, indexB: number) => Promise<void>,
  reorderMut: { isPending: boolean },
  scenarioRow: WhatIfScenarioRow,
  whatIfScenarios: WhatIfScenarioRow[],
) {
  const index = whatIfScenarios.findIndex((sc) => sc.id === scenarioRow.id);
  return (
    <div className="flex justify-center gap-0.5">
      <IconButton
        size="xs"
        aria-label="Move up"
        onClick={() => handleSwap(index, index - 1)}
        disabled={index <= 0 || reorderMut.isPending}
      >
        &#9650;
      </IconButton>
      <IconButton
        size="xs"
        aria-label="Move down"
        onClick={() => handleSwap(index, index + 1)}
        disabled={index >= whatIfScenarios.length - 1 || reorderMut.isPending}
      >
        &#9660;
      </IconButton>
    </div>
  );
}
