/** The first-run wizard's Savings step: one retirement account and its balance today. */
import { FormField } from "@/components/forms/form-field";
import { FormInput } from "@/components/forms/form-input";
import { FormSelect } from "@/components/forms/form-select";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";
import { savingsKinds, type SavingsDraft } from "./savings-draft";
import type { PersonDraft } from "./wizard-state";

/** The owner select's text for a place in the people list, "joint", or none chosen. */
const ownerOf = (value: string): SavingsDraft["owner"] =>
  value === "" ? null : value === "joint" ? "joint" : Number(value);

export function SavingsStep({
  people,
  savings,
  setSavings,
}: {
  people: PersonDraft[];
  savings: SavingsDraft;
  setSavings: (savings: SavingsDraft) => void;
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
      <div className="flex flex-col gap-3">
        <FormField
          label="Balance today"
          help="Leave it blank if you don't know it. Your first answer then says no savings are entered."
        >
          <FormInput
            type="number"
            step="any"
            value={savings.balance}
            onChange={(e) =>
              setSavings({ ...savings, balance: e.target.value })
            }
          />
        </FormField>
        <FormField
          label="Kind of account"
          help="Traditional money is taxed when you spend it. Roth money isn't. If the account holds both, enter the larger part."
        >
          <FormSelect
            value={savings.kind}
            onChange={(e) => setSavings({ ...savings, kind: e.target.value })}
          >
            <option value="">Choose…</option>
            {savingsKinds().map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </FormSelect>
        </FormField>
        <FormField
          label="Held at"
          help="The company that holds it. Ledgr names the account by it."
        >
          <FormInput
            type="text"
            value={savings.institution}
            onChange={(e) =>
              setSavings({ ...savings, institution: e.target.value })
            }
          />
        </FormField>
        {people.length > 1 && (
          <FormField label="Whose account">
            <FormSelect
              value={savings.owner ?? ""}
              onChange={(e) =>
                setSavings({ ...savings, owner: ownerOf(e.target.value) })
              }
            >
              <option value="">Choose…</option>
              {people.map((person, i) => (
                <option key={`${person.name}-${person.dateOfBirth}`} value={i}>
                  {person.name}
                </option>
              ))}
              <option value="joint">{JOINT_OWNER_LABEL}</option>
            </FormSelect>
          </FormField>
        )}
      </div>
    </div>
  );
}
