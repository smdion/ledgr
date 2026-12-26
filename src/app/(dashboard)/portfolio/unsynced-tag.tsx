import { Badge } from "@/components/ui/badge";

/** The tag on a snapshot row whose balance edits aren't pushed yet. */
export function UnsyncedTag({
  count,
  service,
}: {
  count: number;
  service: string;
}) {
  return (
    <Badge
      color="amber"
      case="normal"
      title={`${count} balance change(s) not pushed to ${service} yet`}
    >
      unsynced
    </Badge>
  );
}
