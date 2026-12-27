/** Joint rows of a type with an IRS limit: whose room they count against. */

/** Whose room a row counts against: its person's, or the one the joint rows share. */
export const limitHolder = (row: { personId: number | null }): string =>
  row.personId === null ? "joint" : `person:${row.personId}`;
