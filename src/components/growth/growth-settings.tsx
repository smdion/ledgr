"use client";

import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { useRefreshMix } from "@/lib/hooks/use-refresh-mix";
import {
  SettingsQueryBoundary,
  queryPending,
} from "@/components/settings/settings-query-boundary";
import { GrowthSettingsSection } from "./growth-settings-section";

/** Settings' growth area: the three system glide paths, read and saved through their own
 *  procedures. Each write also refreshes every profile's model. */
export function GrowthSettings() {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  const pathsQuery = trpc.systemGlidePaths.list.useQuery();
  const refreshMix = useRefreshMix();
  const onSuccess = () =>
    Promise.all([refreshMix(), utils.projection.invalidate()]);
  const savePath = trpc.systemGlidePaths.save.useMutation({ onSuccess });
  const resetPath = trpc.systemGlidePaths.reset.useMutation({ onSuccess });

  if (queryPending(pathsQuery))
    return <SettingsQueryBoundary query={pathsQuery} />;
  const paths = pathsQuery.data;
  if (!paths) return null;
  const writes = [savePath, resetPath];
  const failed = writes.find((w) => w.error)?.error;
  const revisionOf = (key: (typeof paths)[number]["key"]) =>
    paths.find((p) => p.key === key)?.revision;

  return (
    <div>
      {failed && (
        <p role="alert" className="mb-2 text-xs text-red-600">
          {failed.message}
        </p>
      )}
      <GrowthSettingsSection
        glidePaths={paths}
        admin={admin}
        pending={writes.some((w) => w.isPending)}
        onSaveGlidePath={(key, rows) =>
          savePath.mutateAsync({
            key,
            rows,
            expectedRevision: revisionOf(key),
          })
        }
        onResetGlidePath={(key) =>
          resetPath.mutate({ key, expectedRevision: revisionOf(key) })
        }
      />
    </div>
  );
}
