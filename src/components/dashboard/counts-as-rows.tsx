"use client";

/** The Budget & Spending card's rows by what each budget line counts as. A row opens to its lines. */
import { useState } from "react";
import {
  DisclosureButton,
  DisclosureChevron,
} from "@/components/ui/disclosure-button";
import { FocusLink } from "@/components/ui/focus-link";
import type { CountsAsRange } from "@/lib/config/counts-as";
import type { CountedLine, RangeStanding } from "@/lib/pure/budget/counts-as";
import { formatCurrency, formatPercent } from "@/lib/utils/format";

export type CountsAsRow = {
  label: string;
  annual: number;
  share: number;
  lines: CountedLine[];
  /** The range and where the share stands in it; null where there is nothing to compare. */
  compared: { range: CountsAsRange; standing: RangeStanding } | null;
  /** Lines nobody has sorted, shown to somebody who can sort them. */
  canSort: boolean;
};

const TONES = {
  onTarget: { text: "text-green-600", bar: "bg-green-500" },
  below: { text: "text-blue-600", bar: "bg-blue-400" },
  above: { text: "text-red-600", bar: "bg-red-400" },
} as const;
const PLAIN = { text: "text-primary", bar: "bg-surface-strong" };

export function CountsAsRows({
  rows,
  barWidth,
}: {
  rows: readonly CountsAsRow[];
  /** A share's place on the card's one scale, in percent of the bar. */
  barWidth: (share: number) => number;
}) {
  const [openLabel, setOpenLabel] = useState<string | null>(null);
  return rows.map(({ label, annual, share, lines, compared, canSort }) => {
    const isOpen = openLabel === label;
    const tone = compared ? TONES[compared.standing.place] : PLAIN;
    const range = compared?.range;
    return (
      <div key={label} className="text-xs">
        <DisclosureButton
          open={isOpen}
          onToggle={() => setOpenLabel(isOpen ? null : label)}
          chevron="none"
          className="block w-full"
        >
          <span className="mb-0.5 flex items-center justify-between gap-2">
            <span className="text-muted">
              <DisclosureChevron open={isOpen} /> {label}
            </span>
            <span className="text-faint text-right">
              <span className={`font-medium ${tone.text}`}>
                {formatPercent(share, 0)}
              </span>{" "}
              <span>({formatCurrency(annual)})</span>
              {range && (
                <span>
                  {" "}
                  / {formatPercent(range.low, 0)}-{formatPercent(range.high, 0)}
                </span>
              )}
            </span>
          </span>
          <span className="bg-surface-elevated relative block h-2 overflow-hidden rounded-full">
            {range && (
              <span
                className="absolute h-full border-r border-l border-green-300 bg-green-100"
                style={{
                  left: `${barWidth(range.low)}%`,
                  width: `${barWidth(range.high) - barWidth(range.low)}%`,
                }}
              />
            )}
            <span
              className={`absolute h-full rounded-full ${tone.bar}`}
              style={{ width: `${barWidth(share)}%` }}
            />
          </span>
        </DisclosureButton>
        {isOpen && (
          <ul
            data-card-nav="off"
            className="bg-surface-sunken mt-1 space-y-1 rounded px-2 py-1.5"
          >
            {lines.map((line) => (
              <li key={line.id} className="flex justify-between gap-2">
                <span className="text-secondary">
                  {line.name}{" "}
                  <span className="text-faint">· {line.categoryName}</span>
                </span>
                <span className="tabular-nums">
                  {formatCurrency(line.annual / 12)}/mo
                </span>
              </li>
            ))}
            {canSort && (
              <li>
                <FocusLink focus={{ topic: "unsortedBudgetLines" }}>
                  Sort these lines
                </FocusLink>
              </li>
            )}
          </ul>
        )}
      </div>
    );
  });
}
