"use client";

/** Settings' growth rates: the shipped rule or a typed table, as breakpoints (a rate applies from
 *  its age to the next row) with a bar of the whole line. On the rule the line is the active
 *  profile's, and an edit starts a typed table from it; a failed save shows above. */
import { useState } from "react";
import { InlineEdit } from "@/components/ui/inline-edit";
import { Button } from "@/components/ui/button";
import { FormInput } from "@/components/forms";
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import { formatPercent } from "@/lib/utils/format";
import { RATE_8_6, percentForForm, rateToStore } from "@/lib/utils/match-rate";
import { returnRateAtAge } from "@/lib/pure/simulation/return-rate-breakpoints";
import type { GrowthRates } from "@/lib/config/growth-model.schema";
import { GoBackToSource, profileCount } from "./edit-controls";

/** Display-only cap for the bar and the last breakpoint's open-ended range: a breakpoint's
 *  rate keeps applying past it. */
const DISPLAY_AGE_CAP = 100;

type RateRow = { age: number; rate: string };
/** A breakpoint with the last age it covers (null: the last, open-ended one). */
type Range = { age: number; rate: number; endAge: number | null };

/** Blue saturation scales with the rate on the bar; a display aid, not a status color. */
function barColorForRate(rate: number, minRate: number, maxRate: number) {
  if (maxRate === minRate) return "bg-blue-500";
  const t = (rate - minRate) / (maxRate - minRate);
  if (t < 0.2) return "bg-blue-300";
  if (t < 0.4) return "bg-blue-400";
  if (t < 0.6) return "bg-blue-500";
  if (t < 0.8) return "bg-blue-600";
  return "bg-blue-700";
}

function rangesOf(line: readonly RateRow[]): Range[] {
  return line.map((row, i) => {
    const next = line[i + 1];
    return {
      age: row.age,
      rate: Number(row.rate),
      endAge: next ? next.age - 1 : null,
    };
  });
}

const rangeText = (r: Range) =>
  r.endAge === null
    ? `${r.age}+`
    : r.endAge === r.age
      ? `${r.age}`
      : `${r.age}–${r.endAge}`;

const byAge = (rows: RateRow[]) => [...rows].sort((a, b) => a.age - b.age);

export type GrowthRatesSettingsProps = {
  rates: GrowthRates;
  editable: boolean;
  pending: boolean;
  /** Saves the whole table; a failed save rejects, so the form keeps the typing. */
  onSave: (rows: RateRow[]) => Promise<unknown>;
  onReset: () => void;
};

export function GrowthRatesSettings({
  rates,
  editable,
  pending,
  onSave,
  onReset,
}: GrowthRatesSettingsProps) {
  const [adding, setAdding] = useState(false);
  const ranges = rangesOf(rates.line);
  const edit = (change: (rows: RateRow[]) => RateRow[]) =>
    onSave(byAge(change(rates.line.map((r) => ({ ...r })))));

  return (
    <section aria-label="Growth rates">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Growth rates</h2>
        <div className="flex items-center gap-2">
          <span className="text-caption text-muted">
            Used by {profileCount(rates.usedBy)}
          </span>
          {editable && (
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full border border-blue-200 text-blue-600 hover:bg-blue-50 hover:text-blue-800"
              onClick={() => setAdding(!adding)}
            >
              + Age
            </Button>
          )}
        </div>
      </div>
      <SourceLine rates={rates} editable={editable} />
      {adding && (
        <AddAge
          line={rates.line}
          pending={pending}
          onAdd={(row) =>
            edit((rows) => [...rows, row]).then(
              () => setAdding(false),
              () => undefined,
            )
          }
          onCancel={() => setAdding(false)}
        />
      )}
      {ranges.length === 0 ? (
        <p className="text-muted text-sm">
          Set a retirement age on {RETIREMENT_PROFILE_PLACE} to see the line.
        </p>
      ) : (
        <>
          <RateBar ranges={ranges} />
          <RateTable
            ranges={ranges}
            editable={editable}
            pending={pending}
            onRate={(age, rate) =>
              void edit((rows) =>
                rows.map((r) => (r.age === age ? { age, rate } : r)),
              ).then(
                () => undefined,
                () => undefined,
              )
            }
            onDelete={(age) =>
              edit((rows) => rows.filter((r) => r.age !== age))
            }
          />
        </>
      )}
      <p className="text-faint mt-4 text-xs">
        Each row is a breakpoint, not a fixed single-age rate — its rate applies
        to every age from there up until the next breakpoint (the Age Range
        column). A row with the same rate as the one before it is merged into
        it. Click any rate to edit; enter 7 for 7%.
      </p>
      {editable && rates.source === "table" && (
        <div className="mt-2">
          <GoBackToSource
            what="the growth rates"
            label="Use Money Guy rule"
            to="the Money Guy rule"
            usedBy={rates.usedBy}
            disabled={pending}
            pending={pending}
            onReset={onReset}
          />
        </div>
      )}
    </section>
  );
}

/** Where the rates come from: the rule (with whose line is shown) or the typed table. */
function SourceLine({
  rates,
  editable,
}: {
  rates: GrowthRates;
  editable: boolean;
}) {
  const source = (
    <a
      href={rates.rule.url}
      className="underline"
      target="_blank"
      rel="noreferrer"
    >
      Money Guy
    </a>
  );
  if (rates.source === "table")
    return (
      <p className="text-muted mb-3 text-xs">
        A typed table, for every profile&apos;s Fixed-return plan. Use Money Guy
        rule goes back to the {source} rule, sliding to{" "}
        {formatPercent(Number(rates.rule.endRate), 1)} at each profile&apos;s
        retirement age.
      </p>
    );
  return (
    <p className="text-muted mb-3 text-xs">
      {source}, sliding to {formatPercent(Number(rates.rule.endRate), 1)} at
      each profile&apos;s retirement age.
      {rates.retirementAge !== null &&
        ` Shown for the active profile, retiring at ${rates.retirementAge}.`}
      {editable &&
        " Editing a rate starts a typed table from this line, for every profile's Fixed-return plan."}
    </p>
  );
}

/** The add-an-age form: refuses a taken age, or a rate already in effect there. */
function AddAge({
  line,
  pending,
  onAdd,
  onCancel,
}: {
  line: readonly RateRow[];
  pending: boolean;
  onAdd: (row: RateRow) => void;
  onCancel: () => void;
}) {
  const [age, setAge] = useState("");
  const [percent, setPercent] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const add = () => {
    const at = parseInt(age);
    if (isNaN(at) || at < 0 || at > 120 || isNaN(parseFloat(percent))) return;
    if (line.some((r) => r.age === at)) return;
    const typed = rateToStore(percent, RATE_8_6);
    const inEffect = returnRateAtAge(
      line.map((r) => [r.age, Number(r.rate)] as const),
      at,
    );
    if (inEffect !== null && Math.abs(inEffect - Number(typed)) < 5e-7)
      return setNote(
        `Age ${at} already gets ${formatPercent(inEffect, 2)} — nothing to add.`,
      );
    setNote(null);
    onAdd({ age: at, rate: typed });
  };

  return (
    <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3">
      <div className="flex items-center gap-3">
        <label className="text-secondary flex items-center text-sm">
          Age:
          <FormInput
            type="number"
            value={age}
            onChange={(e) => setAge(e.target.value)}
            className="ml-2 w-20"
            min={0}
            max={120}
          />
        </label>
        <label className="text-secondary flex items-center text-sm">
          Rate (%):
          <FormInput
            type="number"
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
            className="ml-2 w-24"
            step="0.1"
          />
        </label>
        <Button variant="primary" size="sm" onClick={add} disabled={pending}>
          Add
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {note && <p className="text-muted mt-2 text-xs">{note}</p>}
    </div>
  );
}

/** The whole line at a glance: one segment per breakpoint, sized by the ages it covers. */
function RateBar({ ranges }: { ranges: readonly Range[] }) {
  const rates = ranges.map((r) => r.rate);
  const minRate = Math.min(...rates);
  const maxRate = Math.max(...rates);
  const barStartAge = ranges[0]?.age ?? 0;
  const barSpan = Math.max(1, DISPLAY_AGE_CAP - barStartAge);
  return (
    <div className="mb-4 overflow-hidden rounded-lg border">
      <div className="flex h-8 w-full">
        {ranges.map((r) => {
          const span = (r.endAge ?? DISPLAY_AGE_CAP) - r.age + 1;
          const widthPercent = (span / barSpan) * 100;
          return (
            <div
              key={r.age}
              className={`text-caption flex items-center justify-center font-medium text-white ${barColorForRate(r.rate, minRate, maxRate)}`}
              style={{ width: `${widthPercent}%` }}
              title={`Age ${r.age}${r.endAge ? `–${r.endAge}` : "+"}: ${formatPercent(r.rate, 1)}`}
            >
              {widthPercent > 8 ? formatPercent(r.rate, 1) : ""}
            </div>
          );
        })}
      </div>
      <div className="text-caption text-faint bg-surface-sunken flex justify-between px-2 py-1">
        <span>Age {barStartAge}</span>
        <span>Age {DISPLAY_AGE_CAP}+</span>
      </div>
    </div>
  );
}

/** The breakpoints with the ages each covers; a rate edits in place, a row deletes after a
 *  confirm. The last row can't be deleted: a typed table keeps one row at least. */
function RateTable({
  ranges,
  editable,
  pending,
  onRate,
  onDelete,
}: {
  ranges: readonly Range[];
  editable: boolean;
  pending: boolean;
  onRate: (age: number, rate: string) => void;
  onDelete: (age: number) => Promise<unknown>;
}) {
  const [confirmAge, setConfirmAge] = useState<number | null>(null);
  const canDelete = editable && ranges.length > 1;
  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-surface-sunken border-b">
            <th className="text-secondary px-4 py-2 text-left font-medium">
              Age Range
            </th>
            <th className="text-secondary px-4 py-2 text-right font-medium">
              Growth Rate (%), including inflation
            </th>
            {canDelete && (
              <th className="text-secondary w-20 px-4 py-2 text-right font-medium">
                Actions
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {ranges.map((row) => (
            <tr key={row.age} className="border-subtle border-t">
              <td className="text-primary px-4 py-1.5">{rangeText(row)}</td>
              <td className="px-4 py-1.5 text-right">
                <InlineEdit
                  value={percentForForm(row.rate, RATE_8_6)}
                  onSave={(v) => {
                    if (!isNaN(parseFloat(v)))
                      onRate(row.age, rateToStore(v, RATE_8_6));
                  }}
                  formatDisplay={(v) => formatPercent(Number(v) / 100, 2)}
                  type="number"
                  className="font-medium"
                  isEditable={editable}
                  ariaLabel={`Growth rate from age ${row.age}`}
                />
              </td>
              {canDelete && (
                <td className="px-4 py-1.5 text-right">
                  {confirmAge === row.age ? (
                    <span className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="xs"
                        className="font-medium text-red-600 hover:text-red-800"
                        disabled={pending}
                        onClick={() =>
                          void onDelete(row.age).then(
                            () => setConfirmAge(null),
                            () => undefined,
                          )
                        }
                      >
                        Confirm
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => setConfirmAge(null)}
                      >
                        Cancel
                      </Button>
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="xs"
                      className="text-red-500 hover:text-red-700"
                      onClick={() => setConfirmAge(row.age)}
                    >
                      Delete
                    </Button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
