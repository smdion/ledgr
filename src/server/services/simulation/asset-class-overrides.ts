import { TRPCError } from "@trpc/server";

/** A change to an asset class that is not active is refused: the page is out of date. */
export function assertActiveAssetClasses(
  active: readonly { id: number }[],
  overrides: readonly { id: number }[] | undefined,
): void {
  const ids = new Set(active.map((ac) => ac.id));
  if (overrides?.some((o) => !ids.has(o.id)))
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "One of the asset classes you changed is no longer active — reload and try again.",
    });
}

/** The asset classes as the database holds them, before any preset or change. */
export const dbAssetClassesOf = (
  base: readonly {
    id: number;
    name: string;
    meanReturn: number;
    stdDev: number;
  }[],
) =>
  base.map(({ id, name, meanReturn, stdDev }) => ({
    id,
    name,
    meanReturn,
    stdDev,
  }));
