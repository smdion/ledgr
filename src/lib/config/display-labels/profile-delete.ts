/** Why a profile can't be deleted. A Plan's own reason is `planInUseMessage`. */

/** The Changes by year rows that use it, each its year and person (null: not among the
 *  household's people), in year order. */
export function profileInYearsMessage(
  rows: readonly { year: number; person: string | null }[],
): string {
  const named = rows
    .map(({ year, person }) => (person ? `${year} (${person})` : `${year}`))
    .join(", ");
  return `Can't delete: Changes by year uses this profile in ${named}. An admin can delete those changes on the Retirement page first.`;
}
