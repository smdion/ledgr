/** A retirement year's retired months on Medicare. */
import { medicareShareOfYear } from "@/lib/pure/household/medicare";
import type { EnginePerson } from "../types/engine-person";
import type { PreYearSetup } from "./types";

/** The share of the year someone is both retired and on Medicare: each runs to the year's end,
 *  so the months they share are the shorter of the two. */
export const retiredMedicareShare = (
  person: EnginePerson,
  { year, spendingShare }: Pick<PreYearSetup, "year" | "spendingShare">,
): number => Math.min(spendingShare, medicareShareOfYear(person, year));
