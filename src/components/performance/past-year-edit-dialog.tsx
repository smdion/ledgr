"use client";

import React, { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Modal } from "@/components/ui/modal";
import {
  accountDisplayName,
  formatCurrency,
  formatPercent,
} from "@/lib/utils/format";
import {
  describeCheck,
  PERF_STORED_FIELD_LABELS,
} from "@/lib/config/performance-help";
import { performanceCategoryLabel } from "@/lib/config/display-labels";
import { openChecks } from "@/lib/pure/investments/performance-checks";
import { RowDifference } from "./row-difference";
import type { AccountRow } from "./types";

type Change = { field: string; from: number | null; to: number | null };

const show = (field: string, v: number | null) =>
  v == null
    ? "—"
    : field === "annualReturnPct"
      ? formatPercent(v, 2)
      : formatCurrency(v);

function ChangeList({ changes }: { changes: Change[] }) {
  return (
    <ul className="text-muted text-xs">
      {changes.map((c) => (
        <li key={c.field}>
          {PERF_STORED_FIELD_LABELS[c.field] ?? c.field}:{" "}
          {show(c.field, c.from)} →{" "}
          <span className="text-primary">{show(c.field, c.to)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Saving a past-year figure: before writing, shows everything it moves (the row, next year's
 * beginning, this and later years' totals) and any check the edit leaves.
 */
export function PastYearEditDialog({
  account,
  field,
  value,
  onClose,
  onSaved,
}: {
  account: AccountRow;
  field: string;
  value: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [chain, setChain] = useState(true);
  // The dialog asks for it by itself, and a dry run saves nothing.
  const preview = trpc.performance.updateAccount.useMutation({
    meta: { movesNoFigure: true },
  });
  const save = trpc.performance.updateAccount.useMutation({
    onSuccess: onSaved,
  });
  const { mutate } = preview;
  useEffect(() => {
    mutate({
      id: account.id,
      [field]: value,
      chainNextYear: chain,
      dryRun: true,
    });
  }, [mutate, account.id, field, value, chain]);

  const p = preview.data?.preview ?? null;
  const name = accountDisplayName({
    ...account,
    accountType: account.accountType ?? undefined,
  });
  const after = p?.checks[account.id] ?? [];

  return (
    <Modal
      onClose={onClose}
      label={`Change ${account.year}`}
      className="bg-surface-primary mx-4 max-h-[85vh] w-full max-w-xl overflow-auto rounded-lg border p-5 shadow-xl"
    >
      <h2 className="text-primary text-lg font-semibold">
        Change {name} — {account.year}
      </h2>
      {preview.isPending && !p && (
        <p className="text-muted mt-3 text-sm">Working out what changes…</p>
      )}
      {preview.isError && (
        <p className="mt-3 text-sm text-red-600">{preview.error.message}</p>
      )}
      {p && (
        <div className="mt-3 space-y-3 text-sm">
          {p.chainable && (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={chain}
                onChange={(e) => setChain(e.target.checked)}
                className="mt-1 accent-blue-600"
              />
              <span>
                {p.chainable.nextYear} started at this year&apos;s old ending —
                start it at the new one too (keeps the years continuous).
              </span>
            </label>
          )}
          {p.accounts
            .filter((a) => a.changes.length > 0)
            .map((a) => (
              <div key={a.id}>
                <div className="font-medium">
                  {a.id === account.id ? `${account.year} (this row)` : a.year}
                </div>
                <ChangeList changes={a.changes} />
              </div>
            ))}
          {p.rollups.length > 0 && (
            <div>
              <div className="font-medium">Totals that move with it</div>
              {p.rollups.map((r) => (
                <div key={`${r.year}-${r.category}`} className="mt-1">
                  <div className="text-xs font-medium">
                    {r.year} {performanceCategoryLabel(r.category)}
                  </div>
                  <ChangeList changes={r.changes} />
                </div>
              ))}
            </div>
          )}
          <RowDifference checks={after} />
          {openChecks(after).length > 0 && (
            <Callout tone="warn">
              After this change:{" "}
              {openChecks(after)
                .map((c) => describeCheck(c).title)
                .join("; ")}
            </Callout>
          )}
        </div>
      )}
      {save.isError && (
        <p className="mt-2 text-sm text-red-600">{save.error.message}</p>
      )}
      <div className="mt-4 flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={!p || save.isPending}
          onClick={() =>
            save.mutate({
              id: account.id,
              [field]: value,
              chainNextYear: chain,
            })
          }
        >
          {save.isPending ? "Saving…" : "Save change"}
        </Button>
      </div>
    </Modal>
  );
}
