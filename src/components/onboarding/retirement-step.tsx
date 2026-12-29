/** The first-run wizard's Retirement step, its last question: Next saves the household. */
import { Checkbox } from "@/components/ui/checkbox";
import {
  FirstRetirementFields,
  type FirstRetirementValues,
} from "@/components/retirement/first-retirement-settings";

export function RetirementStep({
  retirement,
  setRetirement,
  taxDataSync,
  setTaxDataSync,
  primaryName,
}: {
  primaryName: string;
  retirement: FirstRetirementValues;
  setRetirement: (values: FirstRetirementValues) => void;
  taxDataSync: boolean;
  setTaxDataSync: (v: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-6 py-4">
      <div className="text-center">
        <h2 className="text-primary text-2xl font-bold">Retirement</h2>
        <p className="text-muted mt-1">
          Will your money last? Ledgr needs these to answer. You can skip this
          and add them later on Profiles.
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <FirstRetirementFields
          values={retirement}
          setValues={setRetirement}
          primaryName={primaryName}
        />
      </div>
      <label className="text-secondary flex items-start gap-2 text-left text-sm">
        <Checkbox
          checked={taxDataSync}
          onChange={(e) => setTaxDataSync(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          Check weekly for new tax figures (IRS limits, brackets) between Ledgr
          updates. A plain request to the project&apos;s GitHub — nothing about
          you is sent, and nothing changes until you review it. You can turn it
          off later under Integrations.
        </span>
      </label>
    </div>
  );
}
