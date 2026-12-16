/** What the chat tells the model after its instructions: Ledgr's glossary and pages,
 *  then the household's day and active profiles. */
import readingGaps from "../../../readings-gaps.json";
import docs from "./generated/chat-docs.json";
import { typedKey, untrusted, LABEL_LIMIT } from "./privacy";
import {
  cardsSentence,
  CHAT_PAGES,
  PAGE_CONTENTS,
  REPORT_PAGE,
  type LedgrPage,
} from "@/lib/config/page-contents";

/** docs/GLOSSARY.md's household sections (scripts/gen-chat-docs.ts). */
export const GLOSSARY = `<glossary>\n${docs.glossary}\n</glossary>`;

/** The pages an answer can name (lib/config/page-contents.ts). */
export const LEDGR_PAGES: readonly LedgrPage[] = CHAT_PAGES;

type Gap = { page: string; alsoOn?: string[]; headline: string };

/** Each page with what it shows and its cards, then what the chat can't read yet on each
 *  (readings-gaps.json, which check:readings holds to the registry), in the sidebar's
 *  order, the printed report last. */
export function pageList(gaps: readonly Gap[]): string {
  const pages = PAGE_CONTENTS.filter(({ page }) =>
    LEDGR_PAGES.includes(page),
  ).map(
    ({ page, shows, cards }) => `- ${page}: ${shows}${cardsSentence(cards)}`,
  );
  const order = [...LEDGR_PAGES, REPORT_PAGE];
  const lines = order.flatMap((page) => {
    const missing = gaps
      .filter((g) => g.page === page || g.alsoOn?.includes(page))
      .map((g) => g.headline);
    return missing.length > 0 ? [`- ${page}: ${missing.join("; ")}`] : [];
  });
  return `Ledgr's pages:\n${pages.join("\n")}\nWhat this chat can't read yet, by page. Asked about one, say the chat can't read it yet and name its page:\n${lines.join("\n")}`;
}

/** The page list as the model is sent it. */
export const PAGE_LIST = pageList(readingGaps.gaps);

/** The household's day and active profiles, as the model is told them. */
export function householdContext(
  day: string,
  profiles: Record<string, string | null>,
): string {
  const named = Object.entries(profiles).map(([kind, name]) =>
    name === null
      ? `${kind}: none active`
      : `${typedKey(kind)}: ${JSON.stringify(untrusted(name, LABEL_LIMIT).untrusted)}`,
  );
  return `Today is ${day} in the household's time zone. "This year" is ${day.slice(0, 4)}.\nActive profiles - ${named.join("; ")}.`;
}
