/** An amount's period in an answer's own words: the words after a cite that already say it or
 *  give it another, and whether a copied amount's sentence says it. */
import type { Recurrence } from "@/server/readings/envelope-types";
import { sentenceAt } from "./cite-scan";

/** What these checks read of a citable figure. */
type Amount = { id: string; period?: string; every?: Recurrence };

/** The ways to say a period that recurs: an answer's own words can say it for Ledgr. */
const RECURRING: Record<Recurrence, readonly string[]> = {
  month: [
    "a month",
    "per month",
    "each month",
    "every month",
    "monthly",
    "/month",
  ],
  year: [
    "a year",
    "per year",
    "each year",
    "every year",
    "yearly",
    "annually",
    "annual",
    "/year",
  ],
  paycheck: [
    "a paycheck",
    "per paycheck",
    "each paycheck",
    "every paycheck",
    "a check",
    "per check",
    "each check",
    "/paycheck",
  ],
};
/** Other ways to say a period that doesn't recur. */
const SAME_WORDS: Record<string, readonly string[]> = {
  now: ["now", "today", "right now", "currently"],
};

/** `words` as they follow a cite: after a space, or joined on by their slash. */
const following = (words: string) =>
  words.startsWith("/") ? words : ` ${words.toLowerCase()}`;

const isWord = (char: string) => /[a-z0-9]/.test(char);

/** Whether `words` stand at `from` in `text` as whole words; a slash joins them on. */
const wholeAt = (text: string, words: string, from: number) =>
  text.startsWith(words, from) &&
  (words.startsWith("/") || !isWord(text.charAt(from - 1))) &&
  !isWord(text.charAt(from + words.length));

/** Whether `after` opens with `words`, as whole words. */
const opensWith = (after: string, words: string) =>
  after.startsWith(following(words)) &&
  wholeAt(after, words.toLowerCase(), following(words).length - words.length);

/** Whether the words right after a cite say its period; "wait" while they still may. */
export function saidNext(
  next: string,
  { period, every }: { period: string; every?: Recurrence },
  final: boolean,
) {
  const after = next.toLowerCase();
  const ways = every ? RECURRING[every] : (SAME_WORDS[period] ?? [period]);
  for (const words of ways) {
    if (opensWith(after, words)) return true;
    if (!final && following(words).startsWith(after)) return "wait";
  }
  return false;
}

/** Whether the cite at `at` stands in a page sentence copied whole, which words its amounts
 *  itself; "wait" while the copy may still run on. `next` is what follows the cite. */
export function inSentence(
  text: string,
  at: { start: number; end: number },
  next: string,
  sentences: readonly string[],
  final: boolean,
): boolean | "wait" {
  const cite = text.slice(at.start, at.end);
  let open = false;
  for (const sentence of sentences) {
    const found = sentence.indexOf(cite);
    if (found === -1 || found > at.start) continue;
    if (text.slice(at.start - found, at.start) !== sentence.slice(0, found))
      continue;
    const rest = sentence.slice(found + cite.length);
    if (next.startsWith(rest)) return true;
    open ||= !final && rest.startsWith(next);
  }
  return open ? "wait" : false;
}

/** The words right after a cite that say its amount recurs otherwise than it does ("a year"
 *  after a monthly amount), or null. */
export function otherPeriod(next: string, { every }: Amount): string | null {
  if (!every) return null;
  const after = next.toLowerCase();
  const said = Object.entries(RECURRING)
    .filter(([own]) => own !== every)
    .flatMap(([, words]) => words)
    .find((words) => opensWith(after, words));
  return said ?? null;
}

/** The words one of which a sentence needs beside a copied amount that recurs. */
const neededBeside = ({ every }: Amount): readonly string[] =>
  every ? RECURRING[every] : [];

/** An amount written as its page's string, not cited: whether its sentence says the period of
 *  one it was copied from; "wait" while it may yet. */
export function saysPeriod(
  scan: string,
  at: { start: number; end: number },
  copied: readonly Amount[],
  final: boolean,
): boolean | "wait" {
  const needed = copied.map(neededBeside);
  if (needed.some((n) => !n.length)) return true;
  const sentence = sentenceAt(scan, at.start, at.end);
  const text = sentence.text.toLowerCase();
  const says = (words: string) =>
    Array.from(text).some((_, from) => wholeAt(text, words, from));
  if (needed.flat().some(says)) return true;
  return sentence.ended || final ? false : "wait";
}
