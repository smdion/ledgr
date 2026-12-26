import { Badge } from "@/components/ui/badge";
import { HelpTip } from "@/components/ui/help-tip";
import { PORTFOLIO_TIPS } from "@/lib/config/display-labels/portfolio-tips";

/** The snapshot table's Gap header and its tip. */
export function GapHeader() {
  return (
    <th className="text-muted px-4 py-2 text-right font-medium">
      Gap
      <HelpTip text={PORTFOLIO_TIPS.gap} />
    </th>
  );
}

/** The tag on a snapshot row whose balance edits aren't pushed yet, and
 *  its tip. */
export function UnsyncedTag({
  count,
  service,
}: {
  count: number;
  service: string;
}) {
  return (
    <>
      <Badge
        color="amber"
        case="normal"
        title={`${count} balance change(s) not pushed to ${service} yet`}
      >
        unsynced
      </Badge>
      <HelpTip text={PORTFOLIO_TIPS.unsynced} />
    </>
  );
}
