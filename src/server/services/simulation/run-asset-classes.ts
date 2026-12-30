/** The asset classes a profile grows at and its Simulation draws from: the stored rows at the
 *  profile's return source, then the household's saved changes. */
import { z } from "zod/v4";
import { RETURN_SOURCES } from "@/lib/constants/return-source";
import { classesAtReturnSource } from "@/lib/pure/simulation/return-source";
import {
  applyAssetClassOverrides,
  storedAssetClass,
  type AssetClassOverride,
} from "./household-assumptions";

const returnSourceKey = z.enum(RETURN_SOURCES);

/** Reads the profile's return source as the code knows it. */
function readReturnSource(profile: { returnSource: string } | undefined) {
  const read = returnSourceKey.safeParse(profile?.returnSource ?? "history");
  return {
    returnSource: read.data ?? "history",
    sourceNote: read.success
      ? null
      : `This profile's returns "${profile?.returnSource}" are not a choice this version knows, so it runs on market history.`,
  };
}

/** The classes for one profile. `classesFrom` is the profile's return source, or market history
 *  under a choice with yearly rates of its own (`ownRates`); `dbAssetClasses` are the stored rows
 *  at it. */
export function runAssetClasses(args: {
  profile: { returnSource: string } | undefined;
  ownRates: boolean;
  activeClasses: readonly Parameters<typeof storedAssetClass>[0][];
  savedAssetOverrides: readonly AssetClassOverride[];
}) {
  const { returnSource, sourceNote } = readReturnSource(args.profile);
  const classesFrom = args.ownRates ? "history" : returnSource;
  const dbAssetClasses = classesAtReturnSource(
    args.activeClasses.map(storedAssetClass),
    classesFrom,
  );
  return {
    returnSource,
    sourceNote,
    classesFrom,
    dbAssetClasses,
    assetClasses: applyAssetClassOverrides(
      dbAssetClasses,
      args.savedAssetOverrides,
    ),
  } as const;
}
