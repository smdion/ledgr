"use client";

/** The entries of a saved set that Ledgr can't read, and the button that deletes them. */
import { trpc, type RouterInputs } from "@/lib/trpc";
import { unreadableYearsText } from "@/lib/config/stored-problems";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { Callout } from "@/components/ui/callout";
import { TextAction } from "@/components/ui/text-action";

type SavedSet =
  RouterInputs["retirement"]["projectionOverrides"]["deleteUnreadable"];

export function UnreadableYears({ set }: { set: SavedSet }) {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  const { data: years = [] } =
    trpc.retirement.projectionOverrides.listUnreadableYears.useQuery(set);
  const remove =
    trpc.retirement.projectionOverrides.deleteUnreadable.useMutation({
      onSuccess: () =>
        Promise.all([
          utils.retirement.projectionOverrides.invalidate(),
          utils.projection.invalidate(),
        ]),
    });
  if (years.length === 0) return null;
  return (
    <Callout tone="warn">
      {unreadableYearsText(years, !("profileId" in set), admin)}{" "}
      {admin && (
        <TextAction
          tone="danger"
          disabled={remove.isPending}
          onClick={() => remove.mutate(set)}
        >
          Delete
        </TextAction>
      )}
    </Callout>
  );
}
