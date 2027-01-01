/** The Portfolio Snapshot setting as the Retirement page writes it: whether the saved pick is one
 *  Ledgr can't read, and its save. */
import { trpc } from "@/lib/trpc";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import { isUnreadableRowId } from "@/lib/utils/stored-integer";

export function useSnapshotPick() {
  const upsert = trpc.settings.appSettings.upsert.useMutation();
  const [saved, setSnapshotId] = usePersistedSetting<number | null>(
    SK_RETIREMENT_SNAPSHOT_ID,
    null,
    {
      writeVia: (value) =>
        upsert.mutateAsync({ key: SK_RETIREMENT_SNAPSHOT_ID, value }),
    },
  );
  return { unreadable: isUnreadableRowId(saved), setSnapshotId };
}
