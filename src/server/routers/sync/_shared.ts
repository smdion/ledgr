/**
 * Shared schemas and helpers for the sync router group.
 * Internal to sync/ — do not import from outside this directory.
 */
import { z } from "zod/v4";
import { TRPCError } from "@trpc/server";
import { BUDGET_API_SERVICE_VALUES } from "@/lib/config/budget-apps";
import { noConnectionRefusal } from "@/lib/config/display-labels";
import type { CanTake } from "@/lib/config/display-labels/remedy";

/** Supported budget API services. */
export const serviceEnum = z.enum(BUDGET_API_SERVICE_VALUES);

/** The service's connection a save reads or wrote; refused, saying what to do, when there's none. */
export function savedConnection<T>(
  connection: T | null | undefined,
  service: z.infer<typeof serviceEnum>,
  canTake: CanTake,
): T {
  if (connection == null)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: noConnectionRefusal(service, canTake),
    });
  return connection;
}
