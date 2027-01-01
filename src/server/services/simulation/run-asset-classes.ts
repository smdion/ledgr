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

/** The profile's return source; null when it isn't one of Ledgr's, which a run stops on and the
 *  picker shows as not chosen. */
export const readReturnSource = (stored: string) =>
  z.enum(RETURN_SOURCES).safeParse(stored).data ?? null;

/** The classes for one profile. `classesFrom` is the profile's return source, or market history
 *  under a choice with yearly rates of its own (`ownRates`); `dbAssetClasses` are the stored rows
 *  at it. */
export function runAssetClasses(args: {
  profile: { returnSource: string } | undefined;
  ownRates: boolean;
  activeClasses: readonly Parameters<typeof storedAssetClass>[0][];
  savedAssetOverrides: readonly AssetClassOverride[];
}) {
  const returnSource =
    (args.profile && readReturnSource(args.profile.returnSource)) ?? "history";
  const classesFrom = args.ownRates ? "history" : returnSource;
  const dbAssetClasses = classesAtReturnSource(
    args.activeClasses.map(storedAssetClass),
    classesFrom,
  );
  return {
    returnSource,
    classesFrom,
    dbAssetClasses,
    assetClasses: applyAssetClassOverrides(
      dbAssetClasses,
      args.savedAssetOverrides,
    ),
  } as const;
}
