/** The Portfolio Snapshot setting as the Retirement page writes it: whether the saved pick is one
 *  Ledgr can't read, and its save. */
import { trpc } from "@/lib/trpc";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import { isUnreadableRowId } from "@/lib/utils/stored-integer";

export function useSnapshotPick() {
  const utils = trpc.useUtils();
  const upsert = trpc.settings.appSettings.upsert.useMutation();
  const [saved, setSnapshotId] = usePersistedSetting<number | null>(
    SK_RETIREMENT_SNAPSHOT_ID,
    null,
    {
      writeVia: async (value) => {
        await upsert.mutateAsync({ key: SK_RETIREMENT_SNAPSHOT_ID, value });
        // A pick that can't be read sends the request "Latest" sends, so the runs it stopped
        // have to be asked for again. The others get a new request with the new pick.
        void utils.projection.invalidate(undefined, {
          predicate: (query) => query.state.status === "error",
        });
      },
    },
  );
  return { unreadable: isUnreadableRowId(saved), setSnapshotId };
}
