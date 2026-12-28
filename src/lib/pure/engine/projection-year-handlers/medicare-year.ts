/** A retirement year's retired months on Medicare, and those before it. */
import { medicareShareOfYear } from "@/lib/pure/household/medicare";
import type { EnginePerson } from "../types/engine-person";
import type { PreYearSetup } from "./types";

/** The share of the year someone is both retired and on Medicare: each runs to the year's end,
 *  so the months they share are the shorter of the two. */
export const retiredMedicareShare = (
  person: EnginePerson,
  { year, spendingShare }: Pick<PreYearSetup, "year" | "spendingShare">,
): number => Math.min(spendingShare, medicareShareOfYear(person, year));

/** Whether anyone has a month before Medicare that no earner worked. The whole tax year counts, as
 *  the ACA's income does: with no earner leaving work in it, a year 0 is retired from January. */
export const retiredBeforeMedicare = (
  people: readonly EnginePerson[],
  {
    year,
    spendingShare,
    workMonths,
  }: Pick<PreYearSetup, "year" | "spendingShare" | "workMonths">,
): boolean => {
  const retiredShare = workMonths ? spendingShare : 1;
  return people.some((p) => medicareShareOfYear(p, year) < retiredShare);
};
