/** The answer check's reading of the model's plain text: Markdown stripped, and each
 *  number it writes found and parsed (cite.ts judges them). */
import {
  getAccountTypeConfig,
  getAllCategories,
} from "@/lib/config/account-types";
import {
  PERCENTILE_ROW_NAMES,
  SIMULATION_BAND_NAMES,
} from "@/lib/config/display-labels/simulation-runs";

const SMALL_WORDS = "one|two|three";
const NUMBER_WORDS =
  "four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|" +
  "seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|" +
  "hundred|thousand|million|billion|trillion";
const ANY_WORD = `${SMALL_WORDS}|${NUMBER_WORDS}`;
const WORD_PHRASE = new RegExp(
  `\\b(?:${ANY_WORD})(?:[\\s-]+(?:${ANY_WORD}))*(?:\\s+percent)?\\b`,
  "gi",
);
const BIG_WORD = new RegExp(`\\b(?:${NUMBER_WORDS}|percent)\\b`, "i");
const NUMBERISH_WORD = new RegExp(`^(?:${ANY_WORD}|percent)$`, "i");
const DIGITS =
  /\$?\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s?(?:%|percent\b|thousand\b|million\b|billion\b|trillion\b)|[km]\b)?/gi;
const escape = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Names that hold digits but state no figure: account types' keywords ("401(k)"), the
 *  W-2 and W-4 forms, the statute's age 59½, and the Simulation range's percentile rows
 *  and bands. */
function terms(): RegExp {
  const names = [
    ...getAllCategories().flatMap((c) => getAccountTypeConfig(c).keywords),
    "W-2",
    "W-4",
    "59½",
    ...Object.values(PERCENTILE_ROW_NAMES),
    ...Object.values(SIMULATION_BAND_NAMES),
  ].filter((name) => /\d/.test(name));
  names.sort((a, b) => b.length - a.length);
  return new RegExp(`\\b(?:${names.map(escape).join("|")})`, "gi");
}
const SCALE: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  billion: 1e9,
  trillion: 1e12,
};

/** Where a sentence ends: the answer check judges a number by its sentence. */
export const SENTENCE_END = /[.!?]\s|\n/;
/** A sentence in the second person presents its numbers as the household's. */
export const SECOND_PERSON = /\b(?:you|your|yours)\b/i;

/** A number the text writes: digits (`value` parsed) or number words (`value` null). */
export type NumberToken = {
  start: number;
  end: number;
  text: string;
  value: number | null;
  percent: boolean;
};

function digitToken(m: RegExpExecArray): NumberToken {
  const text = m[0];
  const suffix = /[a-z%]+$/i.exec(text)?.[0].toLowerCase() ?? "";
  const base = Number(text.replace(/[$,]|[a-z%\s]+$/gi, ""));
  return {
    start: m.index,
    end: m.index + text.length,
    text,
    value: base * (SCALE[suffix] ?? 1),
    percent: suffix === "%" || suffix === "percent",
  };
}

/** Every number `text` writes, in order. "one" to "three" alone and account-type names
 *  ("401(k)") are not numbers. */
export function numberTokens(text: string): NumberToken[] {
  const masked = text.replace(terms(), (term) => "x".repeat(term.length));
  const digits = [...masked.matchAll(DIGITS)].map(digitToken);
  const words = [...masked.matchAll(WORD_PHRASE)]
    .filter((m) => BIG_WORD.test(m[0]))
    .map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      text: m[0],
      value: null,
      percent: /percent$/i.test(m[0]),
    }))
    .filter((w) => !digits.some((d) => d.start < w.end && w.start < d.end));
  return [...digits, ...words].sort((a, b) => a.start - b.start);
}

/** What a number writes, for the log: never its value. */
export type NumberKind =
  "dollar" | "percent" | "year" | "age" | "count" | "words";

const IS = "(?:\\s+(?:is|was|turns|will be|would be))?";

/** `token`'s kind, from the text before it (streaming hasn't the rest): an age follows
 *  "age" or a person's name. */
export function numberKind(
  text: string,
  token: NumberToken,
  people: readonly string[],
): NumberKind {
  if (token.value === null) return "words";
  if (token.text.startsWith("$")) return "dollar";
  if (token.percent) return "percent";
  const before = text.slice(0, token.start);
  const named = people.map(escape).join("|");
  if (
    /\bage[ds]?\s*$/i.test(before) ||
    (named && new RegExp(`\\b(?:${named})${IS}\\W{0,2}$`).test(before))
  )
    return "age";
  return /^\d{4}$/.test(token.text) ? "year" : "count";
}

const phrase = (text: string) => text.toLowerCase().replace(/[\s-]+/g, " ");

/** Whether two tokens write the same number: digits by value and percent, words by phrase. */
export function sameNumber(a: NumberToken, b: NumberToken): boolean {
  if (a.value === null || b.value === null)
    return a.value === b.value && phrase(a.text) === phrase(b.text);
  return a.value === b.value && a.percent === b.percent;
}

/** Whether `token` is a numbered list's marker: "2." or "2)" opening its line. */
export function isListMarker(text: string, token: NumberToken): boolean {
  const lineStart = text.lastIndexOf("\n", token.start - 1) + 1;
  return (
    /^\d{1,2}$/.test(token.text) &&
    /^\s*$/.test(text.slice(lineStart, token.start)) &&
    /^[.)](?:\s|$)/.test(text.slice(token.end))
  );
}

/** One line without Markdown: null for a table's rule line, cells joined for a row. */
function stripLine(line: string): string | null {
  if (/^[\s:|-]*$/.test(line) && /\|/.test(line) && line.includes("-"))
    return null;
  const row = /^\s*\|/.test(line)
    ? line
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join(", ")
    : line.replace(/^\s*#{1,6}\s*/, "");
  return row.replace(/\*\*|__/g, "");
}

/** `raw` without Markdown (`**`, `__`, headings, tables). Unless `final`, a last line
 *  that may still become a heading or a table row, and a trailing `*` or `_`, wait. */
export function stripMarkdown(raw: string, final: boolean): string {
  const lines = raw.split("\n");
  const last = lines.pop() ?? "";
  const done = lines.flatMap((line) => {
    const stripped = stripLine(line);
    return stripped === null ? [] : [`${stripped}\n`];
  });
  if (final) return done.join("") + (stripLine(last) ?? "");
  if (/^\s*(?:[#|]|$)/.test(last)) return done.join("");
  return done.join("") + (stripLine(last.replace(/[*_]+$/, "")) ?? "");
}

/** Where streamed text stops being safe to judge: before its last, unfinished word and
 *  any number words or digits just before it ("5" may still become "5 million"). */
export function streamCut(text: string): number {
  let cut = text.length;
  while (cut > 0 && !/\s/.test(text.charAt(cut - 1))) cut--;
  for (;;) {
    let wordEnd = cut;
    while (wordEnd > 0 && /\s/.test(text.charAt(wordEnd - 1))) wordEnd--;
    let wordStart = wordEnd;
    while (wordStart > 0 && !/\s/.test(text.charAt(wordStart - 1))) wordStart--;
    const word = text.slice(wordStart, wordEnd);
    const bare = word.replace(/[^a-z]/gi, "");
    if (!word || !(/[\d$]/.test(word) || NUMBERISH_WORD.test(bare))) return cut;
    cut = wordStart;
  }
}

/** The sentence of `scan` around `from` to `to`, and whether it has ended. */
export function sentenceAt(scan: string, from: number, to: number) {
  let start = 0;
  const ends = new RegExp(SENTENCE_END.source, "g");
  for (const m of scan.slice(0, from).matchAll(ends))
    start = m.index + m[0].length;
  const end = SENTENCE_END.exec(scan.slice(to));
  const stop = end ? to + end.index : scan.length;
  return { start, stop, text: scan.slice(start, stop), ended: end !== null };
}
