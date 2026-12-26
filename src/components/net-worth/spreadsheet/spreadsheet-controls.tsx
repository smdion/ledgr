"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";

/** Settings bar for the spreadsheet view: year selectors + display toggles. */

type SpreadsheetControlsProps = {
  availableYears: number[];
  yearA: number;
  yearB: number;
  onYearAChange: (year: number) => void;
  onYearBChange: (year: number) => void;
  useMarketValue: boolean;
  onToggleMarketValue: () => void;
  useSalaryAverage: boolean;
  /** Absent for a viewer who can't save it: the checkbox shows its state, disabled. */
  onToggleSalaryAverage?: () => void;
  showOutdated: boolean;
  onToggleShowOutdated: () => void;
};

export function SpreadsheetControls({
  availableYears,
  yearA,
  yearB,
  onYearAChange,
  onYearBChange,
  useMarketValue,
  onToggleMarketValue,
  useSalaryAverage,
  onToggleSalaryAverage,
  showOutdated,
  onToggleShowOutdated,
}: SpreadsheetControlsProps) {
  const id = useId();
  const sorted = [...availableYears].sort((a, b) => b - a);

  return (
    <div className="bg-surface-elevated mb-4 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {/* Year selectors */}
        <div className="flex items-center gap-2">
          <label
            htmlFor={`${id}-year-a`}
            className="text-muted font-medium whitespace-nowrap"
          >
            Year to Compare
          </label>
          <select
            id={`${id}-year-a`}
            value={yearA}
            onChange={(e) => onYearAChange(Number(e.target.value))}
            className="bg-surface-primary rounded border px-2 py-1 text-sm"
          >
            {sorted.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <select
            aria-label="Year to compare against"
            value={yearB}
            onChange={(e) => onYearBChange(Number(e.target.value))}
            className="bg-surface-primary rounded border px-2 py-1 text-sm"
          >
            {sorted.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        {/* Toggles */}
        <label className="flex cursor-pointer items-center gap-1.5">
          <Checkbox checked={useMarketValue} onChange={onToggleMarketValue} />
          <span className="text-muted whitespace-nowrap">
            Include Home Estimated Growth
          </span>
        </label>

        <label className="flex cursor-pointer items-center gap-1.5">
          <Checkbox
            checked={useSalaryAverage}
            onChange={onToggleSalaryAverage}
            disabled={!onToggleSalaryAverage}
          />
          <span className="text-muted whitespace-nowrap">
            Average Past 3 Years Salary for Stats
          </span>
        </label>

        <label className="flex cursor-pointer items-center gap-1.5">
          <Checkbox checked={showOutdated} onChange={onToggleShowOutdated} />
          <span className="text-muted whitespace-nowrap">
            Show Outdated Data
          </span>
        </label>
      </div>
    </div>
  );
}
