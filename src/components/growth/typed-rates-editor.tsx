"use client";

/** The household's typed growth rates as breakpoints: a rate applies from its age to the next row.
 *  Each change saves the whole table; a failed save rejects, so a form keeps the typing. */
import { useState } from "react";
import { InlineEdit } from "@/components/ui/inline-edit";
import { Button } from "@/components/ui/button";
import { FormInput } from "@/components/forms";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/glide-path-names";
import { TYPED_RATES_TEXT } from "@/lib/config/display-labels/growth";
import type {
  ProfileGrowthModel,
  TypedRate,
} from "@/lib/config/growth-model.schema";
import { returnRateAtAge } from "@/lib/pure/simulation/return-rate-breakpoints";
import { formatPercent } from "@/lib/utils/format";
import { RATE_8_6, percentForForm, rateToStore } from "@/lib/utils/match-rate";
import { profileCount } from "./edit-controls";

const TITLE = SIMULATION_PRESET_LABELS.typedRates;

/** The ages a row covers: to the year before the next row, or every age after it for the last. */
function agesText(rows: readonly TypedRate[], index: number): string {
  const { age } = rows[index]!;
  const next = rows[index + 1];
  if (!next) return `${age}+`;
  return next.age - 1 === age ? `${age}` : `${age}–${next.age - 1}`;
}

const byAge = (rows: TypedRate[]) => [...rows].sort((a, b) => a.age - b.age);

export type TypedRatesEditorProps = {
  rates: ProfileGrowthModel["typedRates"];
  editable: boolean;
  pending: boolean;
  onSave: (rows: TypedRate[]) => Promise<unknown>;
  /** Given while the choice isn't made: leaves without choosing it. */
  onCancel?: () => void;
};

export function TypedRatesEditor({
  rates: { rows, usedBy },
  editable,
  pending,
  onSave,
  onCancel,
}: TypedRatesEditorProps) {
  const [adding, setAdding] = useState(
    onCancel !== undefined || rows.length === 0,
  );
  const save = (next: TypedRate[]) => onSave(byAge(next));

  return (
    <section aria-label={TITLE}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{TITLE}</h3>
        <div className="flex items-center gap-2">
          <span className="text-caption text-muted">
            Used by {profileCount(usedBy)}
          </span>
          {editable && !adding && (
            <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
              + Age
            </Button>
          )}
          {onCancel && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Cancel choosing ${TITLE}`}
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
        </div>
      </div>
      <div className="text-secondary mb-2 max-w-3xl space-y-1 text-xs">
        <p>{TYPED_RATES_TEXT.uses}</p>
        <p>{TYPED_RATES_TEXT.swings}</p>
        <p>{TYPED_RATES_TEXT.shared}</p>
        {!editable && <p>{TYPED_RATES_TEXT.adminOnly}</p>}
      </div>
      {editable && adding && (
        <AddAge
          rows={rows}
          pending={pending}
          onAdd={(row) =>
            void save([...rows, row]).then(
              () => setAdding(false),
              () => undefined,
            )
          }
          onClose={() => setAdding(false)}
        />
      )}
      {rows.length === 0 ? (
        <p className="text-muted text-sm">{TYPED_RATES_TEXT.empty}</p>
      ) : (
        <RateTable
          rows={rows}
          editable={editable}
          pending={pending}
          onSave={save}
        />
      )}
      <p className="text-muted mt-2 max-w-3xl text-xs">
        {TYPED_RATES_TEXT.ranges}
        {editable && rows.length > 0 && ` ${TYPED_RATES_TEXT.edit}`}
      </p>
    </section>
  );
}

/** The add-an-age form: says why an age or a rate can't be added. */
function AddAge({
  rows,
  pending,
  onAdd,
  onClose,
}: {
  rows: readonly TypedRate[];
  pending: boolean;
  onAdd: (row: TypedRate) => void;
  onClose: () => void;
}) {
  const [age, setAge] = useState("");
  const [percent, setPercent] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const add = () => {
    const at = Number(age);
    if (age.trim() === "" || !Number.isInteger(at) || at < 0 || at > 120)
      return setNote("Enter an age from 0 to 120.");
    if (percent.trim() === "" || !Number.isFinite(Number(percent)))
      return setNote("Enter a rate; 7 is 7%.");
    if (rows.some((r) => r.age === at))
      return setNote(`Age ${at} has a rate already. Edit it in the table.`);
    const rate = rateToStore(percent, RATE_8_6);
    const inEffect = returnRateAtAge(
      rows.map((r) => [r.age, Number(r.rate)] as const),
      at,
    );
    if (inEffect !== null && inEffect === Number(rate))
      return setNote(
        `Age ${at} already gets ${formatPercent(inEffect, 2)}, so there is nothing to add.`,
      );
    setNote(null);
    onAdd({ age: at, rate });
  };

  return (
    <div className="bg-surface-elevated mb-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-secondary flex items-center text-sm">
          From age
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
          Growth rate (%)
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
        {rows.length > 0 && (
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        )}
      </div>
      {note && (
        <p role="alert" className="text-muted mt-2 text-xs">
          {note}
        </p>
      )}
    </div>
  );
}

/** The breakpoints with the ages each covers; a rate edits in place, a row deletes after a
 *  confirm. The last row can't be deleted: the choice needs one rate at least. */
function RateTable({
  rows,
  editable,
  pending,
  onSave,
}: {
  rows: readonly TypedRate[];
  editable: boolean;
  pending: boolean;
  onSave: (rows: TypedRate[]) => Promise<unknown>;
}) {
  const [confirmAge, setConfirmAge] = useState<number | null>(null);
  const canDelete = editable && rows.length > 1;
  // A failed save's message is the screen's to show; the table then still holds the saved rates.
  const settle = (saving: Promise<unknown>, then: () => void) =>
    void saving.then(then, () => undefined);
  return (
    <table className="text-label w-full max-w-md border-collapse">
      <thead>
        <tr className="text-muted border-b">
          <th className="py-1 pr-2 text-left font-medium">Ages</th>
          <th className="px-1.5 py-1 text-right font-medium">
            Growth rate a year
          </th>
          {canDelete && (
            <th className="px-1.5 py-1 text-right font-medium">Actions</th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={row.age} className="border-subtle border-b">
            <td className="py-0.5 pr-2">{agesText(rows, i)}</td>
            <td className="px-1.5 py-0.5 text-right tabular-nums">
              <InlineEdit
                value={percentForForm(Number(row.rate), RATE_8_6)}
                onSave={(v) => {
                  if (v.trim() === "" || !Number.isFinite(Number(v))) return;
                  const rate = rateToStore(v, RATE_8_6);
                  settle(
                    onSave(
                      rows.map((r) => (r.age === row.age ? { ...r, rate } : r)),
                    ),
                    () => undefined,
                  );
                }}
                formatDisplay={(v) => formatPercent(Number(v) / 100, 2)}
                type="number"
                className="font-medium"
                isEditable={editable && !pending}
                ariaLabel={`Growth rate from age ${row.age}`}
              />
            </td>
            {canDelete && (
              <td className="px-1.5 py-0.5 text-right">
                {confirmAge === row.age ? (
                  <span className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={pending}
                      onClick={() =>
                        settle(
                          onSave(rows.filter((r) => r.age !== row.age)),
                          () => setConfirmAge(null),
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
                    aria-label={`Delete the rate from age ${row.age}`}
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
  );
}
