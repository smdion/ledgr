/** The saved "Changes by year" and Brokerage sets, each entry read as its save takes it. One that
 *  can't be read stops the plan (stored-values/plan-problems) and stays saved until an admin types
 *  its year again or deletes it. */
import { z } from "zod/v4";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { accountCategoryEnum } from "@/lib/config/account-types";
import {
  accumulationOverrideArraySchema,
  decumulationOverrideArraySchema,
} from "@/lib/pure/engine/types";
import { isRecord } from "@/lib/utils/is-record";
import { zId } from "@/lib/utils/zod-fields";

/** One planned Brokerage event, as its page saves it (built on call: the
 *  account types are read at call time). */
export const brokerageEventSchema = () =>
  z.object({
    id: z.string(),
    year: z.string(),
    amount: z.string(),
    targetAccount: z.enum(accountCategoryEnum()),
    targetAccountName: z.string(),
    targetOwnerName: z.string(),
    targetPerformanceAccountId: zId.nullable().optional(),
    targetOwnerPersonId: zId.nullable().optional(),
    taxType: z.enum(["traditional", "roth", ""]),
    label: z.string(),
  });

/** One entry of a set, as its save takes it. */
function entryShape(kind: string): z.ZodType {
  if (kind === "accumulation") return accumulationOverrideArraySchema.element;
  if (kind === "decumulation") return decumulationOverrideArraySchema.element;
  return brokerageEventSchema();
}

/** A stored set's rows: its records (another stored value has none). */
export const storedRows = (stored: unknown) =>
  Array.isArray(stored) ? stored.filter(isRecord) : [];

/** A saved set's entries as stored, those that can be read apart from those that can't (a set
 *  that isn't a list is one of these). */
export function savedSetRows(
  kind: string,
  stored: unknown,
): { rows: Record<string, unknown>[]; unreadable: unknown[] } {
  const shape = entryShape(kind);
  const rows: Record<string, unknown>[] = [];
  const unreadable: unknown[] = [];
  for (const entry of Array.isArray(stored) ? stored : [stored])
    if (isRecord(entry) && shape.safeParse(entry).success) rows.push(entry);
    else unreadable.push(entry);
  return { rows, unreadable };
}

/** The year of an entry that can't be read, as a message names it. */
export const unreadableYear = (entry: unknown): string => {
  const year = isRecord(entry) ? entry.year : null;
  return typeof year === "number" || (typeof year === "string" && year)
    ? String(year)
    : "a year";
};

/** Every saved set in one read, shared by the request's plan readings. */
export const loadSavedOverrideRows = (db: DbOrTx) =>
  db
    .select({
      profileId: schema.projectionOverrides.profileId,
      overrideType: schema.projectionOverrides.overrideType,
      overrides: schema.projectionOverrides.overrides,
    })
    .from(schema.projectionOverrides);
type SavedOverrideRows = Awaited<ReturnType<typeof loadSavedOverrideRows>>;

/** The saved set of one kind among a Retirement Profile's `rows`, for a plan that stopped on one
 *  that can't be read. */
export const savedOverrides = <S extends z.ZodType>(
  rows: SavedOverrideRows,
  overrideType: "accumulation" | "decumulation",
  shape: S,
): z.output<S> =>
  shape.parse(
    rows.find((row) => row.overrideType === overrideType)?.overrides ?? [],
  );
