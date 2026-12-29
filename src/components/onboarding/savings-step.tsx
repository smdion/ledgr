/** The first-run wizard's Savings step: one retirement account and its balance today. */
import { AccountBalanceFields } from "@/components/accounts/account-balance-fields";
import type { AccountBalanceDraft } from "@/components/accounts/account-balance-draft";
import { ownersOf, type PersonDraft } from "./wizard-state";

export function SavingsStep({
  people,
  savings,
  setSavings,
}: {
  people: PersonDraft[];
  savings: AccountBalanceDraft;
  setSavings: (savings: AccountBalanceDraft) => void;
}) {
  return (
    <div className="flex flex-col gap-6 py-4">
      <div className="text-center">
        <h2 className="text-primary text-2xl font-bold">Savings</h2>
        <p className="text-muted mt-1">
          What have you saved for retirement? Enter one account. If you have
          several, enter the largest.
        </p>
      </div>
      <AccountBalanceFields
        owners={ownersOf(people)}
        draft={savings}
        setDraft={setSavings}
        balance={{
          label: "Balance today",
          help: "Leave it blank if you don't know it. Your first answer then says no savings are entered.",
        }}
        // The question asks for retirement savings, so that settles the category.
        withCategory={false}
      />
    </div>
  );
}
