/**
 * Every hand-keyed year of published tax figures, by year. A new year's
 * fixture (`pnpm tax-data:new-year` writes it blank) is added here once it
 * is filled in. `tests/tax-data/irs-published.test.ts` fails for a shipped
 * year that has none.
 */
import { PUBLISHED_2025 } from "./2025";
import { PUBLISHED_2026 } from "./2026";
import { PUBLISHED_2027 } from "./2027";
import type { PublishedYear } from "./types";

export const PUBLISHED: Readonly<Record<string, PublishedYear>> = {
  2025: PUBLISHED_2025,
  2026: PUBLISHED_2026,
  2027: PUBLISHED_2027,
};
