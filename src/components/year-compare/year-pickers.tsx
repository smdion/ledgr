/** The two year pickers of Compare Years. */
import { compareYearLabel } from "@/lib/config/display-labels/year-compare";
import type { CompareYear } from "@/lib/pure/net-worth/year-compare";

export type PickedYears = { yearA: number; yearB: number };

function YearSelect({
  label,
  value,
  recorded,
  onChange,
}: {
  label: string;
  value: number;
  recorded: readonly CompareYear[];
  onChange: (year: number) => void;
}) {
  return (
    <label className="text-muted flex items-center gap-1.5 text-xs">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="border-default bg-surface-primary text-primary rounded border px-2 py-1 text-xs"
      >
        {recorded.map((y) => (
          <option key={y.year} value={y.year}>
            {compareYearLabel(y)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Picking the year the other picker holds swaps the two, so they always differ. */
export function YearPickers({
  recorded,
  picked: { yearA, yearB },
  onPick,
}: {
  recorded: readonly CompareYear[];
  picked: PickedYears;
  onPick: (years: PickedYears) => void;
}) {
  return (
    <>
      <YearSelect
        label="Year"
        value={yearA}
        recorded={recorded}
        onChange={(year) =>
          onPick({ yearA: year, yearB: year === yearB ? yearA : yearB })
        }
      />
      <YearSelect
        label="Compared with"
        value={yearB}
        recorded={recorded}
        onChange={(year) =>
          onPick({ yearA: year === yearA ? yearB : yearA, yearB: year })
        }
      />
    </>
  );
}
