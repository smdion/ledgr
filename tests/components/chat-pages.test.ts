/** The chat and Help name pages and cards from one list: its pages are the
 *  sidebar's labels and Help, and each card is a title its page renders. */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { navStructure } from "@/components/layout/sidebar";
import { PAGE_CONTENTS } from "@/lib/config/page-contents";

const SRC = resolve(__dirname, "../../src");
/** The list itself, which would satisfy its own check. */
const LIST = join(SRC, "lib/config/page-contents.ts");

const sidebar = navStructure.flatMap((entry) =>
  "items" in entry ? entry.items : [entry],
);

/** The file an import names, when it is one of the app's own. */
function sourceFile(from: string, specifier: string): string | undefined {
  if (!specifier.startsWith("@/") && !specifier.startsWith(".")) return;
  const base = specifier.startsWith("@/")
    ? join(SRC, specifier.slice(2))
    : resolve(dirname(from), specifier);
  return [".ts", ".tsx", "/index.ts", "/index.tsx"]
    .map((end) => base + end)
    .find((file) => existsSync(file));
}

/** A route's page file and everything it imports, as text. */
function pageSource(href: string): string {
  const route = href.split("?")[0] ?? "";
  const files = new Set([join(SRC, "app/(dashboard)", route, "page.tsx")]);
  const texts: string[] = [];
  // A Set's iterator also visits what is added while it runs.
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    texts.push(text);
    for (const match of text.matchAll(/(?:from |import\()\s*"([^"]+)"/g)) {
      const next = sourceFile(file, match[1] ?? "");
      if (next !== undefined && next !== LIST) files.add(next);
    }
  }
  return texts.join("\n");
}

/** Whether a title stands alone: a whole string or a whole run of JSX text. */
function hasTitle(source: string, title: string): boolean {
  const literal = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(["'\`>]|^\\s*)${literal}(["'\`<{]|\\s*$)`, "m").test(
    source,
  );
}

describe("the chat's and Help's page list", () => {
  it("is the sidebar's pages and Help", () => {
    expect(PAGE_CONTENTS.map(({ page }) => page)).toEqual([
      ...sidebar.map((item) => item.label),
      "Help",
    ]);
  });

  it("names only cards their page renders", () => {
    const missing = PAGE_CONTENTS.flatMap(({ page, cards }) => {
      const href = sidebar.find((item) => item.label === page)?.href ?? "/help";
      const source = pageSource(href);
      return cards
        .filter((card) => !hasTitle(source, card))
        .map((card) => `${page}: ${card}`);
    });
    expect(missing).toEqual([]);
  });

  it("finds no card on a page that lacks it", () => {
    expect(hasTitle(pageSource("/paycheck"), "Refinance Calculator")).toBe(
      false,
    );
  });
});
