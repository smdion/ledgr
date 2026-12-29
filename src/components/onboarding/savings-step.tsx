/** The first-run wizard's Savings step: the retirement accounts and their balances today. */
import { kindOf } from "@/components/accounts/account-balance-draft";
import { AccountBalanceFields } from "@/components/accounts/account-balance-fields";
import { Button } from "@/components/ui/button";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";
import { formatCurrency } from "@/lib/utils/format";
import { ownersOf, type PersonDraft, type SavingsDraft } from "./wizard-state";

export function SavingsStep({
  people,
  savings,
  setSavings,
  addAccount,
}: {
  people: PersonDraft[];
  savings: SavingsDraft;
  setSavings: (savings: SavingsDraft) => void;
  /** Puts the account in the fields in the list, or says what it still needs. */
  addAccount: () => void;
}) {
  return (
    <div className="flex flex-col gap-6 py-4">
      <div className="text-center">
        <h2 className="text-primary text-2xl font-bold">Savings</h2>
        <p className="text-muted mt-1">
          What have you saved for retirement? Add each account with its balance
          today.
        </p>
      </div>
      <SavingsList
        people={people}
        added={savings.added}
        remove={(index) =>
          setSavings({
            ...savings,
            added: savings.added.filter((_, i) => i !== index),
          })
        }
      />
      <AccountBalanceFields
        owners={ownersOf(people)}
        draft={savings.typing}
        setDraft={(typing) => setSavings({ ...savings, typing })}
        balance={{
          label: "Balance today",
          help: "Leave it blank if you don't know it. Your first answer counts only the balances you enter.",
        }}
        // The question asks for retirement savings, so that settles the category.
        withCategory={false}
      />
      <Button type="button" className="self-start" onClick={addAccount}>
        Add account
      </Button>
    </div>
  );
}

/** The accounts added so far, each with its Remove button. */
function SavingsList({
  people,
  added,
  remove,
}: {
  people: PersonDraft[];
  added: SavingsDraft["added"];
  remove: (index: number) => void;
}) {
  if (added.length === 0) return null;
  return (
    <ul className="space-y-2">
      {added.map((account, i) => (
        <li
          key={`${account.kind}-${account.institution}-${account.owner}`}
          className="bg-surface-primary border-default flex items-center justify-between rounded-lg border px-4 py-3"
        >
          <div>
            <span className="text-primary font-medium">
              {kindOf(account)?.label} ({account.institution.trim()})
            </span>
            <span className="text-muted ml-2 text-sm">
              {account.owner === "joint"
                ? JOINT_OWNER_LABEL
                : people[account.owner ?? 0]?.name}
              , {formatCurrency(Number(account.balance))}
            </span>
          </div>
          <Button
            type="button"
            variant="danger-ghost"
            size="sm"
            onClick={() => remove(i)}
          >
            Remove
          </Button>
        </li>
      ))}
    </ul>
  );
}
