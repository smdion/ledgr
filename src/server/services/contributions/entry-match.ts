/** The employer match a contribution row carries once a profile entry merges onto it. */
import type { EmployerMatchType } from "@/lib/config/enum-values";
import { employerMatchTypeSchema } from "@/lib/config/enum-values.schema";
import { entryWithMergedRate } from "@/lib/pure/contributions/employer-match";
import type { TakesClosedSiblingMatch } from "@/lib/pure/contributions/closed-accounts";
import { effectiveMatchType } from "@/lib/utils/match-rate";

type Entry = Readonly<Record<string, unknown>>;

/** The entry's match fields alone. */
function matchFields(entry: Entry): Entry {
  const { employerMatchType, employerMatchValue } = entry;
  const { employerMatchRate, employerMaxMatchPct } = entry;
  return Object.fromEntries(
    Object.entries({
      employerMatchType,
      employerMatchValue,
      employerMatchRate,
      employerMaxMatchPct,
    }).filter(([, v]) => v !== undefined),
  );
}

/** `entry` merged onto `row`, with its match. A row with `matchTermsFrom` reads its closed
 *  sibling's entry (in `entries`, by row id) over that row's stored terms, unless its own entry
 *  sets a match. A sibling with no entry is outside the profile, so it gives no match. */
export function entryWithMatch(
  row: { id: number; employerMatchType: unknown } & TakesClosedSiblingMatch,
  entry: Entry,
  entries: Readonly<Record<string, Entry>>,
): Record<string, unknown> {
  const merged = {
    ...entryWithMergedRate(row, entry),
    ...matchTypeOf(row, entry),
  };
  const from = row.matchTermsFrom;
  const own = entry["employerMatchType"];
  const sibling = from && entries[String(from.id)];
  if (!from || !sibling || (own !== undefined && own !== "none")) return merged;
  const siblingEntry = matchFields(sibling);
  return {
    ...merged,
    employerMatchValue: from.employerMatchValue,
    employerMaxMatchPct: from.employerMaxMatchPct,
    ...entryWithMergedRate(from, siblingEntry),
    ...matchTypeOf(from, siblingEntry),
  };
}

/** The entry's match type, else the row's; blank is a known spelling of no match. One Ledgr doesn't
 *  have gives none, marked: a page that computes stops on it (`matchProblems`), and the screens
 *  that set it again open. */
export function matchTypeOf(
  row: { employerMatchType: unknown },
  entry: Entry,
): { employerMatchType: EmployerMatchType; unknownMatchType?: string } {
  const stored = effectiveMatchType(entry, row.employerMatchType) || "none";
  const { data: employerMatchType } = employerMatchTypeSchema.safeParse(stored);
  return employerMatchType
    ? { employerMatchType }
    : { employerMatchType: "none", unknownMatchType: String(stored) };
}
