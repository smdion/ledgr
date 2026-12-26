/**
 * Where each registry reading is shown, checked against the pages (check:readings). A card that
 * shows a registry reading carries its key, `reading="<key>"` on FigureTile or `data-reading` on
 * an element. A marker's label is its element's literal `label` or `name`. It fails when:
 *
 * 1. an entry's page or card, or a figure's own, isn't in PAGE_CONTENTS (a figure can name
 *    the printed report instead);
 * 2. an entry has no marker, or a marker names no entry;
 * 3. a marker's element has a literal `label` that isn't the entry's card;
 * 4. a gap's page (or a page in its `alsoOn`) isn't a page, or the printed report.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { REPORT_PAGE } from "../src/lib/config/page-contents";

/** The pages and their cards, as PAGE_CONTENTS lists them. */
export type Page = { page: string; cards: readonly string[] };
/** What check:readings reads of a registry entry. */
type Where = { page: string; card: string };
/** A registry entry's card, and each figure's own card where it has one. */
export type Entry = {
  key: string;
  shownOn: Where;
  figures?: Readonly<Record<string, { shownOn?: Where }>>;
};
/** A `reading` marker in a page's source, with its element's literal label. */
export type Marker = { file: string; key: string; label?: string };
type GapPages = { topic: string; page: string; alsoOn?: readonly string[] };

const MARKER_ATTRIBUTES = new Set(["reading", "data-reading"]);

/** The string-literal value of a JSX attribute, or undefined. */
function literal(attribute: ts.JsxAttribute): string | undefined {
  const value = attribute.initializer;
  return value && ts.isStringLiteral(value) ? value.text : undefined;
}

/** Every marker in one .tsx file's text. */
export function markersIn(file: string, text: string): Marker[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const markers: Marker[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxAttributes(node)) {
      const attributes = node.properties.filter(ts.isJsxAttribute);
      const named = (name: string) =>
        attributes.find((a) => a.name.getText(source) === name);
      for (const a of attributes) {
        const key = literal(a);
        if (!MARKER_ATTRIBUTES.has(a.name.getText(source)) || key === undefined)
          continue;
        const labelAttribute = named("label") ?? named("name");
        const label = labelAttribute && literal(labelAttribute);
        markers.push({ file, key, ...(label !== undefined && { label }) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return markers;
}

/** Every marker in the UI's .tsx files under `root`. */
export function readMarkers(root: string): Marker[] {
  const walk = (dir: string): string[] =>
    fs
      .readdirSync(path.join(root, dir), { withFileTypes: true })
      .flatMap((e) => {
        const rel = path.posix.join(dir, e.name);
        if (e.isDirectory()) return walk(rel);
        return e.name.endsWith(".tsx") ? [rel] : [];
      });
  return ["src/components", "src/app"]
    .flatMap(walk)
    .flatMap((file) =>
      markersIn(file, fs.readFileSync(path.join(root, file), "utf8")),
    );
}

/** Every failure line for where the registry's readings and the gaps are shown. */
export function coverageProblems({
  entries,
  pages,
  markers,
  gaps,
}: {
  entries: readonly Entry[];
  pages: readonly Page[];
  markers: readonly Marker[];
  gaps: readonly GapPages[];
}): string[] {
  const errors: string[] = [];
  const byPage = new Map(pages.map((p) => [p.page, p.cards]));
  const keys = new Set(entries.map((e) => e.key));
  for (const { key, shownOn, figures = {} } of entries) {
    const placed = Object.entries(figures).flatMap(([name, f]) =>
      f.shownOn && f.shownOn.page !== REPORT_PAGE
        ? [{ name: `${key}.${name}`, where: f.shownOn }]
        : [],
    );
    for (const { name, where } of [{ name: key, where: shownOn }, ...placed])
      if (!byPage.get(where.page)?.includes(where.card))
        errors.push(
          `${name}: "${where.page}" › "${where.card}" isn't a page and card in PAGE_CONTENTS`,
        );
    const own = markers.filter((m) => m.key === key);
    if (own.length === 0)
      errors.push(
        `${key}: no card carries reading="${key}"; mark the ${shownOn.card} card`,
      );
    for (const m of own)
      if (m.label !== undefined && m.label !== shownOn.card)
        errors.push(
          `${m.file}: reading="${key}" is on the "${m.label}" card, the registry says "${shownOn.card}"`,
        );
  }
  for (const m of markers)
    if (!keys.has(m.key))
      errors.push(`${m.file}: reading="${m.key}" names no registry entry`);
  for (const { topic, page, alsoOn = [] } of gaps)
    for (const p of [page, ...alsoOn])
      if (p !== REPORT_PAGE && !byPage.has(p))
        errors.push(`readings-gaps.json: "${topic}" names "${p}", not a page`);
  return errors;
}
