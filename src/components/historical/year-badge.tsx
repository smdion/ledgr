/** The mark beside a year on the Historical page: in progress, or over but not closed yet. */
import { Badge } from "@/components/ui/badge";
import { Tooltip } from "@/components/ui/tooltip";
import { notClosedLines } from "@/lib/config/close-year-words";

export function YearBadge({
  year,
  isCurrent,
  notClosed,
}: {
  year: number;
  isCurrent: boolean;
  notClosed?: true;
}) {
  if (isCurrent)
    return (
      <Badge color="blue" size="sm" className="ml-1">
        YTD
      </Badge>
    );
  if (!notClosed) return null;
  return (
    <Tooltip side="bottom" align="start" lines={notClosedLines(year)}>
      <span className="ml-1 cursor-help">
        <Badge color="amber" size="sm" case="normal">
          Not closed yet
        </Badge>
      </span>
    </Tooltip>
  );
}
