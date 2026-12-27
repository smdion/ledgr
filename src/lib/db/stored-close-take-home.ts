/** The take-home part of a year's close record, as stored. */
import { z } from "zod/v4";
import {
  TAKE_HOME_GAPS,
  type RecordedTakeHome,
} from "./shapes/year-close-record";
import { readStoredShape, storedValueLog } from "./stored-shape";

export type CloseTakeHome = Pick<
  RecordedTakeHome,
  "taxYear" | "regular" | "bonus" | "leftOut" | "notes"
>;

const closeTakeHome = z.looseObject({
  takeHome: z.discriminatedUnion("status", [
    z.looseObject({
      status: z.literal("recorded"),
      taxYear: z.number(),
      regular: z.number(),
      bonus: z.number(),
      leftOut: z.array(
        z.looseObject({
          person: z.string(),
          why: z.array(z.enum(TAKE_HOME_GAPS)),
        }),
      ),
      notes: z.array(z.string()),
    }),
    z.looseObject({ status: z.literal("notRecorded") }),
  ]),
});

/** The take-home a year's close recorded; null when it recorded none, "unreadable" when the
 *  stored part isn't one this version knows. */
export function readCloseTakeHome(
  record: unknown,
): CloseTakeHome | "unreadable" | null {
  const read = readStoredShape(
    record,
    closeTakeHome,
    storedValueLog("year_close_records.record.takeHome"),
  );
  if (!read.fits) return "unreadable";
  const { takeHome } = read.value;
  return takeHome.status === "recorded" ? takeHome : null;
}
