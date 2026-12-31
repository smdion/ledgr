/** Quiet text beside a row's figures: how its gain differs from them, and what a figure was. */
import { HelpTip } from "@/components/ui/help-tip";
import { Tooltip } from "@/components/ui/tooltip";
import { describeCheck, gainsBehindSays } from "@/lib/config/performance-help";
import {
  rowDifference,
  type PerfCheck,
} from "@/lib/pure/investments/performance-checks";
import { accountDisplayName, formatCurrency } from "@/lib/utils/format";
import { roundToCents } from "@/lib/utils/math";
import type { AccountRow } from "./types";

/** A row's gain and what its balances and money in and out give; nothing when they agree. `of`
 *  names the row where the line stands apart from it. */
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
    <span className="text-caption text-faint block font-normal">
      <Tooltip content={help}>
        <span>
          {of && `${of}: `}
          {title}
        </span>
      </Tooltip>
    </span>
  );
}

/** An account row's own difference, unless its year's line explains it (GainsBehindLine). */
export function AccountDifference({ account }: { account: AccountRow }) {
  return account.gainsBehind ? null : <RowDifference checks={account.checks} />;
}

/** One line under a year for its accounts whose gains are from an earlier day than its balances. */
export function GainsBehindLine({
  accounts,
}: {
  accounts: readonly Pick<AccountRow, "gainsBehind">[];
}) {
  const behind = accounts.find((a) => a.gainsBehind)?.gainsBehind;
  if (!behind) return null;
  const { gains, balances, tip } = gainsBehindSays(behind);
  return (
    <span className="text-caption text-muted block font-normal">
      <span className="whitespace-nowrap">{gains} ·</span>{" "}
      <span className="whitespace-nowrap">
        {balances}
        <HelpTip text={tip} />
      </span>
    </span>
  );
}

/** Each account's difference, for a review that shows no account rows. */
export function RowDifferences({ accounts }: { accounts: AccountRow[] }) {
  const differing = accounts.filter((a) => rowDifference(a.checks));
  if (differing.length === 0) return null;
  return (
    <div>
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
