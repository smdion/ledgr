/**
 * RULES § Writing, counted: sentences over 25 words, and "should" or "may"
 * used as a modal, in the docs a contributor writes. The counts are printed;
 * no number of them fails.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SENTENCE_WORD_LIMIT,
  splitSentences,
  wordCount,
} from "./writing-count";

const ROOT = path.resolve(__dirname, "../..");
/** "May 1" is a date, not a modal. */
const MODAL = /\b(?:[Ss]hould|[Mm]ay)\b(?!\s+\d)/g;
/** Changelogs record history; SCHEMA.md, API_ROUTERS.md and FIGURES.md are generated. */
const SKIPPED = /^(CHANGELOG|SCHEMA|API_ROUTERS|FIGURES)/;

type Writing = { longSentences: number; modals: number };

/** Prose sentences: code, quotes, fenced blocks, tables, headings and link URLs aside. */
function sentences(markdown: string): string[] {
  const out: string[] = [];
  let fenced = false;
  let paragraph: string[] = [];
  const flush = () => {
    const text = paragraph
      .join(" ")
      .replace(/`[^`]*`|"[^"]{0,80}"|“[^”]{0,80}”/g, "X")
      .replace(/\]\([^)]*\)/g, "]")
      .replace(/<!--.*?-->/g, " ")
      .replace(/[*_]{1,2}/g, "");
    paragraph = [];
    out.push(...splitSentences(text));
  };
  for (const line of markdown.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      flush();
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const skip = /^\s*(#|\||$)/.test(line);
    if (skip || /^\s*([-*+]|\d+\.)\s/.test(line)) flush();
    if (!skip) paragraph.push(line.replace(/^\s*(>\s*)?([-*+]|\d+\.)?\s*/, ""));
  }
  flush();
  return out;
}

function countWriting(markdown: string): Writing {
  const all = sentences(markdown);
  return {
    longSentences: all.filter((s) => wordCount(s) > SENTENCE_WORD_LIMIT).length,
    modals: all.reduce((n, s) => n + (s.match(MODAL)?.length ?? 0), 0),
  };
}

describe("RULES § Writing counts", () => {
  const files = [
    ...fs
      .readdirSync(path.join(ROOT, "docs"))
      .filter((f) => f.endsWith(".md") && !SKIPPED.test(f))
      .map((f) => `docs/${f}`),
    "CONTRIBUTING.md",
    "CLAUDE.md",
  ];

  it("prints each doc's long sentences and modals", () => {
    const lines = files.flatMap((file) => {
      const { longSentences, modals } = countWriting(
        fs.readFileSync(path.join(ROOT, file), "utf8"),
      );
      return longSentences + modals === 0
        ? []
        : `${file}: ${longSentences} sentence(s) over ${SENTENCE_WORD_LIMIT} words, ${modals} "should" or "may"`;
    });
    process.stdout.write(`RULES § Writing (a warning):\n${lines.join("\n")}\n`);
    expect(files.length).toBeGreaterThan(5);
  });
});

describe("countWriting", () => {
  it("counts prose only", () => {
    const long = Array.from({ length: 26 }, () => "word").join(" ");
    const text = [
      "# A heading that should not count",
      "",
      `${long}. A short one may pass.`,
      "",
      "- A list item should count. It ends on May 1.",
      "",
      "| a table row that should not count |",
      "",
      "```",
      "code that should not count",
      "```",
      "",
      'Text with `should` in code, "may" quoted and [a link](https://x.test/may).',
    ].join("\n");
    expect(countWriting(text)).toEqual({ longSentences: 1, modals: 2 });
  });
});
