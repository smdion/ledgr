"use client";

/** One SimpleFIN account on the SimpleFIN card: included or not, its link to a tracked account or loan, and its notes. */
import { type RouterOutputs } from "@/lib/trpc";
import { Checkbox } from "@/components/ui/checkbox";
import { TextAction } from "@/components/ui/text-action";
import { gainLossTextColor, STATUS_COLORS } from "@/lib/utils/colors";
import { formatCurrency } from "@/lib/utils/format";
import { PortfolioAccountsLink } from "@/components/portfolio/portfolio-accounts-link";
import { ReaddedMergePrompt } from "./simplefin-readded-prompt";

const WARN_NOTE = `text-caption mt-0.5 pl-6 ${STATUS_COLORS.amber.text}`;

export type SimplefinAccountListItem =
  RouterOutputs["simplefin"]["listAccounts"][number];

export type MatchableAccount = {
  id: number;
  label: string;
  subAccounts: { key: string; label: string }[];
};

/** Select value: "<id>" for a whole account, "<id>|<subKey>" for one of its sub-accounts. */
const linkValue = (id: number | null, subKey: string | null) =>
  id === null ? "" : subKey ? `${id}|${subKey}` : String(id);

export function AccountRow({
  account,
  matchableAccounts,
  linkableLoans,
  onToggleIncluded,
  onMatch,
  onLinkLoan,
}: {
  account: SimplefinAccountListItem;
  matchableAccounts: MatchableAccount[];
  linkableLoans: { id: number; name: string; fedBySimplefin: boolean }[];
  onToggleIncluded: (isIncluded: boolean) => void;
  onMatch: (performanceAccountId: number | null, subKey: string | null) => void;
  onLinkLoan: (loanId: number | null) => void;
}) {
  return (
    <div className="text-sm">
      <label className="flex cursor-pointer items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <Checkbox
            checked={account.isIncluded}
            onChange={(e) => onToggleIncluded(e.target.checked)}
          />
          <span
            className={
              account.isIncluded ? "text-primary" : "text-faint line-through"
            }
          >
            {account.accountName}
          </span>
        </span>
        <span className="text-muted">
          {formatCurrency(account.lastBalance)}
        </span>
      </label>
      <div className="mt-1 flex items-center justify-between gap-2 pl-6">
        <select
          aria-label={`Tracked account, ${account.accountName}`}
          value={
            account.linkedLoanId != null
              ? `loan:${account.linkedLoanId}`
              : linkValue(
                  account.linkedPerformanceAccountId,
                  account.subLinkMissing ? null : account.linkedSubKey,
                )
          }
          onChange={(e) => {
            if (e.target.value.startsWith("loan:")) {
              onLinkLoan(Number(e.target.value.slice(5)));
              return;
            }
            if (account.linkedLoanId != null && e.target.value === "") {
              onLinkLoan(null);
              return;
            }
            const [accountId, ...key] = e.target.value.split("|");
            onMatch(
              accountId ? Number(accountId) : null,
              key.length ? key.join("|") : null,
            );
          }}
          className="text-caption border-strong bg-surface-primary text-muted rounded border px-1.5 py-0.5"
        >
          <option value="">Not linked to a tracked account</option>
          {linkableLoans.length > 0 && (
            <optgroup label="Mortgage balance">
              {linkableLoans.map((l) => (
                <option
                  key={l.id}
                  value={`loan:${l.id}`}
                  disabled={l.fedBySimplefin && l.id !== account.linkedLoanId}
                >
                  {l.name}
                </option>
              ))}
            </optgroup>
          )}
          {matchableAccounts.map((m) =>
            m.subAccounts.length > 1 ? (
              <optgroup key={m.id} label={m.label}>
                <option value={linkValue(m.id, null)}>
                  {m.label} — whole account
                </option>
                {m.subAccounts.map((sub) => (
                  <option key={sub.key} value={linkValue(m.id, sub.key)}>
                    {m.label} — {sub.label}
                  </option>
                ))}
              </optgroup>
            ) : (
              <option key={m.id} value={linkValue(m.id, null)}>
                {m.label}
              </option>
            ),
          )}
        </select>
        {account.change !== null && (
          <span
            className={`text-caption ${account.change === 0 ? "text-faint" : gainLossTextColor(account.change)}`}
          >
            {account.change === 0
              ? "matches last snapshot"
              : `${account.change > 0 ? "↑" : "↓"} ${formatCurrency(Math.abs(account.change))} vs. last snapshot`}
          </span>
        )}
      </div>
      <AccountNotes account={account} />
      <ReaddedMergePrompt account={account} />
      {account.suggestion && (
        <p className="text-caption text-muted mt-0.5 pl-6">
          {account.linkedPerformanceAccountId === null
            ? "Looks like"
            : "More precisely"}{" "}
          <span className="text-primary">{account.suggestion.label}</span>{" "}
          <TextAction
            tone="link"
            onClick={() =>
              onMatch(
                account.suggestion!.performanceAccountId,
                account.suggestion!.subKey,
              )
            }
          >
            Link
          </TextAction>
        </p>
      )}
    </div>
  );
}

/** Why an account isn't counted as it looks, or what its link does. */
function AccountNotes({ account }: { account: SimplefinAccountListItem }) {
  return (
    <>
      {account.subLinkMissing && (
        <p className={WARN_NOTE}>
          The sub-account this was linked to isn&apos;t in your latest snapshot
          (changed or deactivated) — counted for the whole account until you
          pick another.
        </p>
      )}
      {account.missingPart && (
        <p className={WARN_NOTE}>
          This looks like a {account.missingPart} account, but the tracked
          account has no {account.missingPart} part in your latest snapshot, so
          its money isn&apos;t counted anywhere. Add the part in{" "}
          <PortfolioAccountsLink className="underline" /> (the account →
          Sub-accounts, one per person, if it&apos;s tracked per person); a link
          suggestion appears here after.
        </p>
      )}
      {account.unclaimedDebt && account.isIncluded && (
        <p className={WARN_NOTE}>
          Owes money, so it isn&apos;t counted in Current Balances. Link it if
          it&apos;s your mortgage.
        </p>
      )}
      {account.linkedLoanId != null && (
        <p className="text-caption text-muted mt-0.5 pl-6">
          Sets this loan&apos;s balance. Not counted in Current Balances.
        </p>
      )}
    </>
  );
}
