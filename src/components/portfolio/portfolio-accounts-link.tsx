import { FocusLink } from "@/components/ui/focus-link";
import { LINK_CLASS } from "@/components/ui/settings-link";
import { CONTRIBUTION_SETTINGS_PLACE } from "@/lib/config/contribution-settings-place";

/** Link to Portfolio → Account & Contribution Settings (opened and scrolled to). */
export function PortfolioAccountsLink({
  className = LINK_CLASS,
}: {
  className?: string;
}) {
  return (
    <FocusLink focus={{ topic: "portfolioAccounts" }} className={className}>
      {CONTRIBUTION_SETTINGS_PLACE}
    </FocusLink>
  );
}
