/** The asset classes a profile's Simulation draws from: the stored rows at the profile's return
 *  source while the run grows at the mix, then the household's saved changes. */
import { z } from "zod/v4";
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import { RETURN_SOURCES } from "@/lib/constants/return-source";
import { classesAtReturnSource } from "@/lib/pure/simulation/return-source";
import {
  applyAssetClassOverrides,
  storedAssetClass,
  type AssetClassOverride,
} from "./household-assumptions";

const returnSourceKey = z.enum(RETURN_SOURCES);

/** Whether a typical run grows at the mix's own returns: the pick has no line of its own, and the
 *  household doesn't centre on its growth rates. */
export const growsAtMix = (model: {
  glidePath: GlidePathKey;
  centreOnRateTable: boolean;
}) =>
  GLIDE_PATH_PICKS[model.glidePath].growsAt !== "rule" &&
  !model.centreOnRateTable;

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

/** The run's classes for one profile. `classesFrom` is the profile's return source while the run
 *  grows at the mix, else market history; `dbAssetClasses` are the stored rows at it. */
export function runAssetClasses(args: {
  profile: { returnSource: string } | undefined;
  glidePath: GlidePathKey;
  centreOnRateTable: boolean;
  activeClasses: readonly Parameters<typeof storedAssetClass>[0][];
  savedAssetOverrides: readonly AssetClassOverride[];
}) {
  const { returnSource, sourceNote } = readReturnSource(args.profile);
  const classesFrom = growsAtMix(args) ? returnSource : "history";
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
  };
}
