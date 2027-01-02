/** "+ Add Account" with its tip, which names the next steps. */

import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";

export function AddAccountButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="mb-3 flex items-center justify-end gap-1">
      <HelpTip
        maxWidth={360}
        lines={[
          <>
            <strong>+ Add Account</strong> creates a new investment account
            (e.g. a 401(k) at Fidelity).
          </>,
          "",
          "Once created, expand the account to:",
          <>
            <strong>Add Sub-Accounts</strong> — Use &quot;+ Add
            Sub-Account&quot; inside the Sub-Accounts section (tax-type
            breakdowns like Roth, Traditional).
          </>,
          <>
            <strong>Add Contributions</strong> — Use &quot;+ Add
            Contribution&quot; inside the Contributions section (paycheck rules
            for how much you contribute).
          </>,
        ]}
      />
      <Button size="sm" onClick={onClick}>
        + Add Account
      </Button>
    </div>
  );
}
