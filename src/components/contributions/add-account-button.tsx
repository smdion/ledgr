/** "+ Add Account" with its tip, which names only the next steps this person can take. */

import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";

export function AddAccountButton({
  canAddSubAccounts,
  canAddContributions,
  onClick,
}: {
  canAddSubAccounts: boolean;
  canAddContributions: boolean;
  onClick: () => void;
}) {
  const nextSteps = [
    canAddSubAccounts && (
      <>
        <strong>Add Sub-Accounts</strong> — Use &quot;+ Add Sub-Account&quot;
        inside the Sub-Accounts section (tax-type breakdowns like Roth,
        Traditional).
      </>
    ),
    canAddContributions && (
      <>
        <strong>Add Contributions</strong> — Use &quot;+ Add Contribution&quot;
        inside the Contributions section (paycheck rules for how much you
        contribute).
      </>
    ),
  ].filter((step) => step !== false);
  return (
    <div className="mb-3 flex items-center justify-end gap-1">
      <HelpTip
        maxWidth={360}
        lines={[
          <>
            <strong>+ Add Account</strong> creates a new portfolio-level account
            (e.g. a 401k at Fidelity).
          </>,
          ...(nextSteps.length > 0
            ? ["", "Once created, expand the account to:", ...nextSteps]
            : []),
        ]}
      />
      <Button size="sm" onClick={onClick}>
        + Add Account
      </Button>
    </div>
  );
}
