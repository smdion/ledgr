/** Whether the savings rate leaves the employer match out, as every surface reads the
 *  switch: unset is "auto", which leaves it out at or above the high-income line. */
export function excludesSavingsMatch(
  choice: unknown,
  highIncome: boolean,
): boolean {
  const match = choice ?? "auto";
  return match === "auto" ? highIncome : match === "exclude";
}
