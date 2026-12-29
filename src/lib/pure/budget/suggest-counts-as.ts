/** What a budget line's name suggests it counts as; null when it suggests nothing. */
import { COUNTS_AS_WORDS } from "@/lib/config/counts-as-words";
import type { CountsAs } from "@/lib/config/enum-values";

/** The name's words between single spaces, so "car" is found in "Car: repairs" and not in "Cards". */
const asWords = (name: string) =>
  ` ${name
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .join(" ")} `;

export function suggestCountsAs(name: string): CountsAs | null {
  const spaced = asWords(name);
  return (
    COUNTS_AS_WORDS.find(([, words]) =>
      words.some((word) => spaced.includes(` ${word} `)),
    )?.[0] ?? null
  );
}
