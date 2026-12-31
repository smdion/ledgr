/** The active profile among a kind's rows; every reader of listed rows goes through here. Two rows
 *  marked active read as the lowest id, the one a list shows first. */
export function pickActiveProfile<T extends { id: number; isActive: boolean }>(
  profiles: readonly T[],
): T | undefined {
  const marked = profiles.filter((p) => p.isActive);
  return marked.sort((a, b) => a.id - b.id)[0];
}
