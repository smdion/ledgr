"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormInput } from "@/components/forms";
import { formatPercent } from "@/lib/utils/format";
import type { GrowthRates } from "@/lib/config/growth-model.schema";
import { EditBar, ResetToShipped, profileCount } from "./edit-controls";
import {
  nextRateId,
  rateDraft,
  rateDraftRows,
  type RateDraft,
} from "./growth-draft";

export type GrowthRatesEditorProps = {
  rates: GrowthRates;
  editable: boolean;
  /** The editor stays open until the returned save settles, so a failed save keeps the typing. */
  onSave: (rows: { age: number; rate: string }[]) => void | Promise<unknown>;
  onReset: () => void;
  pending: boolean;
};

/** The household's "Growth rate" table: a yearly rate from each age up to the next row. It
 *  names where the shipped rates come from and how many profiles read the table. */
export function GrowthRatesEditor({
  rates,
  editable,
  onSave,
  onReset,
  pending,
}: GrowthRatesEditorProps) {
  const [draft, setDraft] = useState<RateDraft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const save = () => {
    const result = draft && rateDraftRows(draft);
    if (!result) return;
    if ("problem" in result) return setProblem(result.problem);
    setProblem(null);
    void Promise.resolve(onSave(result.rows)).then(
      () => setDraft(null),
      () => undefined,
    );
  };
  const edit = (index: number, field: "age" | "percent", value: string) =>
    setDraft(
      (prev) =>
        prev?.map((d, i) => (i === index ? { ...d, [field]: value } : d)) ??
        null,
    );

  return (
    <section aria-label="Growth rate">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Growth rate</h3>
        <div className="flex items-center gap-2">
          <span className="text-caption text-muted">
            Used by {profileCount(rates.usedBy)}
          </span>
          <EditBar
            name="Growth rate"
            editing={draft !== null}
            editable={editable}
            pending={pending}
            onEdit={() => setDraft(rateDraft(rates.line))}
            onCancel={() => {
              setDraft(null);
              setProblem(null);
            }}
            onSave={save}
            extra={
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setDraft((prev) => [
                    ...(prev ?? []),
                    { id: nextRateId(prev ?? []), age: "", percent: "" },
                  ])
                }
              >
                Add age
              </Button>
            }
          />
        </div>
      </div>
      <table className="text-label w-full border-collapse">
        <thead>
          <tr className="border-b">
            <th className="text-muted py-1 pr-2 text-left font-medium">
              From age
            </th>
            <th className="text-muted px-1.5 py-1 text-right font-medium">
              Growth rate (%)
            </th>
          </tr>
        </thead>
        <tbody>
          {draft
            ? draft.map((row, i) => (
                <tr key={row.id} className="border-subtle border-b">
                  <td className="py-0.5 pr-2">
                    <FormInput
                      type="number"
                      aria-label={`Row ${i + 1} age`}
                      value={row.age}
                      onChange={(e) => edit(i, "age", e.target.value)}
                      className="w-20"
                    />
                  </td>
                  <td className="px-0.5 py-0.5 text-right">
                    <FormInput
                      type="number"
                      step="0.1"
                      aria-label={`Row ${i + 1} growth rate (%)`}
                      value={row.percent}
                      onChange={(e) => edit(i, "percent", e.target.value)}
                      className="w-24 text-right"
                    />
                  </td>
                </tr>
              ))
            : rates.line.map((row) => (
                <tr key={row.age} className="border-subtle border-b">
                  <td className="text-muted py-0.5 pr-2 font-medium">
                    {row.age}
                  </td>
                  <td className="px-1.5 py-0.5 text-right tabular-nums">
                    {formatPercent(Number(row.rate), 2)}
                  </td>
                </tr>
              ))}
        </tbody>
      </table>
      {problem && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {problem}
        </p>
      )}
      <p className="text-faint mt-2 text-xs">
        Shipped rates:{" "}
        <a
          href={rates.rule.url}
          className="underline"
          target="_blank"
          rel="noreferrer"
        >
          {rates.rule.name}
        </a>
        . Each row applies from its age to the next row.
      </p>
      {editable && !draft && (
        <div className="mt-1">
          <ResetToShipped
            what="the growth rates"
            usedBy={rates.usedBy}
            disabled={rates.source === "rule" || pending}
            pending={pending}
            onReset={onReset}
          />
        </div>
      )}
    </section>
  );
}
