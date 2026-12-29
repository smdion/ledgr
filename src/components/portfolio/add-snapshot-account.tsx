/** New Snapshot's "+ Add account": an account Ledgr doesn't track yet, or one this snapshot doesn't
 *  list, with its balance on the snapshot's day. */
import { useState } from "react";
import {
  accountProblem,
  NO_ACCOUNT,
  typedAccountOf,
  type AccountBalanceDraft,
  type AccountOwners,
} from "@/components/accounts/account-balance-draft";
import { AccountBalanceFields } from "@/components/accounts/account-balance-fields";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import {
  addedRow,
  yearToAsk,
  type AccountRow,
  type TrackedAccounts,
  type YearStartAnswer,
  type YearStartQuestion,
} from "@/components/portfolio/snapshot-draft";
import { YearStartField } from "@/components/portfolio/year-start-field";
import { typedAccountRefusalText } from "@/lib/config/display-labels/typed-account";
import { YEAR_START_QUESTION } from "@/lib/config/performance-help";
import {
  sameName,
  sameTypedPart,
  typedAccountRefusal,
} from "@/lib/pure/accounts/typed-account";
import { accountDisplayName } from "@/lib/utils/account-name";

/** The account being typed, and when the household got it. */
export type SnapshotAccountDraft = AccountBalanceDraft & {
  got?: YearStartAnswer;
};

export function AddSnapshotAccount({
  owners,
  accounts,
  rows,
  draft,
  setDraft,
  question,
  onAdd,
}: {
  owners: AccountOwners;
  accounts: TrackedAccounts;
  /** The rows the snapshot already lists. */
  rows: readonly AccountRow[];
  /** The account being typed; null while the fields are closed. The form can't save meanwhile. */
  draft: SnapshotAccountDraft | null;
  setDraft: (draft: SnapshotAccountDraft | null) => void;
  question: YearStartQuestion;
  onAdd: (row: AccountRow) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);

  // Until the fields name an account, it counts as one Ledgr doesn't have.
  const named = draft && typedAccountOf(draft, owners);
  const candidate = named && addedRow(named, accounts);
  const year = yearToAsk(
    candidate ?? { added: {}, performanceAccountId: null },
    question,
  );
  // Another part of an account just added has that account's answer.
  const accountsAnswer =
    candidate &&
    rows.find(
      (row) => row.added?.got?.year === year && sameName(row, candidate),
    )?.added?.got;
  const got = accountsAnswer ?? draft?.got;

  const close = () => {
    setDraft(null);
    setProblem(null);
  };

  const add = () => {
    if (!draft) return;
    const missing = accountProblem(draft, owners, { withCategory: true });
    const typed = typedAccountOf(draft, owners);
    if (missing || !typed) return setProblem(missing);
    if (year !== null && got?.year !== year)
      return setProblem(YEAR_START_QUESTION.missing);
    const row = addedRow(typed, accounts, got);
    const tracked = accounts.find((a) => a.id === row.performanceAccountId);
    const refusal = tracked && typedAccountRefusal(typed, tracked);
    if (tracked && refusal)
      return setProblem(
        typedAccountRefusalText(refusal, {
          name: accountDisplayName(tracked),
          category: tracked.parentCategory,
        }),
      );
    if (
      rows.some(
        (listed) =>
          listed.key === row.key ||
          (listed.added && sameTypedPart(listed, row)),
      )
    )
      return setProblem(
        "This account is already in the list. Type its balance there. If you have two like it, enter them as one total.",
      );
    onAdd(row);
    close();
  };

  return (
    <div className="space-y-3">
      {rows.length === 0 && !draft && (
        <p className="text-muted text-sm">
          No accounts yet. Add each one with its balance on this date.
        </p>
      )}
      {draft ? (
        <div className="border-default space-y-3 rounded border p-3">
          <AccountBalanceFields
            owners={owners}
            draft={draft}
            setDraft={(fields) => setDraft({ ...draft, ...fields })}
            balance={{ label: "Balance on this date" }}
            withCategory
          />
          {year !== null && !accountsAnswer && (
            <YearStartField
              year={year}
              answer={draft.got}
              setAnswer={(answer) => setDraft({ ...draft, got: answer })}
            />
          )}
          <FormError message={problem} />
          <div className="flex items-center justify-end gap-3">
            <span className="text-faint flex-1 text-xs">
              Add it or cancel before you save the snapshot.
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={add}>
              Add to snapshot
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setDraft(NO_ACCOUNT)}
        >
          + Add account
        </Button>
      )}
    </div>
  );
}
