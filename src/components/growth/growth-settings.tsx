"use client";

import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import {
  SettingsQueryBoundary,
  queryPending,
} from "@/components/settings/settings-query-boundary";
import { GrowthSettingsSection } from "./growth-settings-section";

/** Settings' growth area: the growth rate table and the three system glide paths, read and
 *  saved through their own procedures. Each write also refreshes every profile's model. */
export function GrowthSettings() {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  const ratesQuery = trpc.growthRates.get.useQuery();
  const pathsQuery = trpc.systemGlidePaths.list.useQuery();
  const afterRates = () =>
    Promise.all([
      utils.growthRates.get.invalidate(),
      utils.growthModel.get.invalidate(),
      utils.projection.invalidate(),
    ]);
  const afterPaths = () =>
    Promise.all([
      utils.systemGlidePaths.list.invalidate(),
      utils.growthModel.get.invalidate(),
      utils.projection.invalidate(),
    ]);
  const saveRates = trpc.growthRates.save.useMutation({
    onSuccess: afterRates,
  });
  const resetRates = trpc.growthRates.reset.useMutation({
    onSuccess: afterRates,
  });
  const centre = trpc.growthRates.setSimulationCentre.useMutation({
    onSuccess: afterRates,
  });
  const savePath = trpc.systemGlidePaths.save.useMutation({
    onSuccess: afterPaths,
  });
  const resetPath = trpc.systemGlidePaths.reset.useMutation({
    onSuccess: afterPaths,
  });

  if (queryPending([ratesQuery, pathsQuery]))
    return <SettingsQueryBoundary query={[ratesQuery, pathsQuery]} />;
  const rates = ratesQuery.data;
  const paths = pathsQuery.data;
  if (!rates || !paths) return null;
  const writes = [saveRates, resetRates, centre, savePath, resetPath];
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
        rates={rates}
        glidePaths={paths}
        admin={admin}
        pending={writes.some((w) => w.isPending)}
        onSaveRates={(rows) =>
          saveRates.mutateAsync({ rows, expectedRevision: rates.revision })
        }
        onResetRates={() =>
          resetRates.mutate({ expectedRevision: rates.revision })
        }
        onCentreSimulation={(on) => centre.mutate({ on })}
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
