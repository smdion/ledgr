/** Quiet text beside a row's figures: how its gain differs from them, and what a figure was. */
import { describeCheck } from "@/lib/config/performance-help";
import {
  rowDifference,
  type PerfCheck,
} from "@/lib/pure/investments/performance-checks";
import { accountDisplayName, formatCurrency } from "@/lib/utils/format";
import { roundToCents } from "@/lib/utils/math";
import type { AccountRow } from "./types";

/** The difference between a row's gain and its other figures; nothing without one. `of` names
 *  the row where the line stands apart from it. */
export function RowDifference({
  checks,
  of,
}: {
  checks: readonly PerfCheck[] | undefined;
  of?: string;
}) {
  const difference = rowDifference(checks);
  if (!difference) return null;
  const { title, help } = describeCheck(difference);
  return (
    <span className="text-caption text-faint block font-normal" title={help}>
      {of && `${of}: `}
      {title}
    </span>
  );
}

/** Each account's difference, for a review that shows no account rows. */
export function RowDifferences({ accounts }: { accounts: AccountRow[] }) {
  const differing = accounts.filter((a) => rowDifference(a.checks));
  if (differing.length === 0) return null;
  return (
    <div className="mx-6 mt-4">
      {differing.map((a) => (
        <RowDifference
          key={a.id}
          checks={a.checks}
          of={accountDisplayName({
            ...a,
            accountType: a.accountType ?? undefined,
          })}
        />
      ))}
    </div>
  );
}

/** What an amount was before this form changed it. */
export function Was({ before, now }: { before: number; now: number }) {
  if (roundToCents(before) === roundToCents(now)) return null;
  return (
    <span className="text-caption text-faint">
      was {formatCurrency(before)}
    </span>
  );
}
