/** Why a profile can't be deleted. A Plan's own reason is `planInUseMessage`. */

/** The Changes by year rows that use it, each its year and person (null: not among the
 *  household's people), under the Retirement Profile that holds them. */
export function profileInYearsMessage(
  rows: readonly {
    retirementProfile: string;
    year: number;
    person: string | null;
  }[],
): string {
  const named = [...Map.groupBy(rows, (r) => r.retirementProfile)]
    .map(([profile, uses]) => {
      const years = uses
        .map(({ year, person }) => (person ? `${year} (${person})` : `${year}`))
        .join(", ");
      return `${years} of Retirement Profile "${profile}"`;
    })
    .join("; ");
  return `Can't delete: Changes by year uses this profile in ${named}. An admin can delete those changes on the Retirement page first.`;
}
