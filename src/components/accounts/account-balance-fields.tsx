/** The fields that name an account and its balance, in first-time setup and New Snapshot. */
import { FormField, FormInput, FormSelect } from "@/components/forms";
import { PARENT_CATEGORY_VALUES } from "@/lib/config/account-types";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";
import {
  accountKinds,
  asksCategory,
  type AccountBalanceDraft,
  type AccountOwners,
} from "./account-balance-draft";

/** The owner select's text for an owner's id, "joint", or none chosen. */
const ownerOf = (value: string): AccountBalanceDraft["owner"] =>
  value === "" ? null : value === "joint" ? "joint" : Number(value);

export function AccountBalanceFields({
  owners,
  draft,
  setDraft,
  balance,
  withCategory,
}: {
  owners: AccountOwners;
  draft: AccountBalanceDraft;
  setDraft: (draft: AccountBalanceDraft) => void;
  /** What the balance is called, and what to know about it. */
  balance: { label: string; help?: string };
  /** Asks Retirement or Portfolio for a kind that could be either. */
  withCategory: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <FormField label={balance.label} help={balance.help}>
        <FormInput
          type="number"
          step="any"
          value={draft.balance}
          onChange={(e) => setDraft({ ...draft, balance: e.target.value })}
        />
      </FormField>
      <FormField
        label="Kind of account"
        help="Traditional money is taxed when you spend it. Roth money isn't. If the account holds both, enter the larger part."
      >
        <FormSelect
          value={draft.kind}
          onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
        >
          <option value="">Choose…</option>
          {accountKinds().map(({ key, label }) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </FormSelect>
      </FormField>
      {withCategory && asksCategory(draft) && (
        <FormField
          label="Category"
          help="Retirement money pays for retirement. The plan never spends Portfolio money."
        >
          <FormSelect
            value={draft.category}
            onChange={(e) =>
              setDraft({
                ...draft,
                category:
                  PARENT_CATEGORY_VALUES.find((c) => c === e.target.value) ??
                  "",
              })
            }
          >
            <option value="">Choose…</option>
            {PARENT_CATEGORY_VALUES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </FormSelect>
        </FormField>
      )}
      <FormField
        label="Held at"
        help="The company that holds it. Ledgr names the account by it."
      >
        <FormInput
          type="text"
          value={draft.institution}
          onChange={(e) => setDraft({ ...draft, institution: e.target.value })}
        />
      </FormField>
      {owners.length !== 1 && (
        <FormField label="Whose account">
          <FormSelect
            value={draft.owner ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, owner: ownerOf(e.target.value) })
            }
          >
            <option value="">Choose…</option>
            {owners.map((owner) => (
              <option key={owner.id} value={owner.id}>
                {owner.name}
              </option>
            ))}
            <option value="joint">{JOINT_OWNER_LABEL}</option>
          </FormSelect>
        </FormField>
      )}
    </div>
  );
}
