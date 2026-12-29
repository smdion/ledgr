/**
 * The household's children, as the birth years typed on Taxes. The child tax credit turns on a
 * child's age at December 31, so the year is all it needs. Null is not entered, which isn't the
 * same as an empty list: no children.
 */
const NO_CHILDREN = "None";

/** The birth years as text a person can edit: blank when not entered. */
export function childBirthYearsText(years: readonly number[] | null): string {
  if (years === null) return "";
  return years.length === 0 ? NO_CHILDREN : years.join(", ");
}

/** Typed text as the value to save (null: not entered); undefined when it isn't a list of years. */
export function parseChildBirthYears(
  text: string,
): number[] | null | undefined {
  const typed = text.trim();
  if (typed === "") return null;
  if (typed.toLowerCase() === NO_CHILDREN.toLowerCase()) return [];
  const years = typed.split(/[\s,]+/).filter(Boolean);
  return years.every((y) => /^(19|20)\d\d$/.test(y))
    ? years.map(Number)
    : undefined;
}
