/**
 * Client bundle check, run after `pnpm build` (CI blocks on it).
 *
 * Measures the JavaScript a page can make a browser download, gzipped:
 *
 * - **First load:** the shared runtime (build-manifest's rootMainFiles)
 *   plus the page's own entry scripts (its layouts, error boundaries and
 *   page, from the page's client reference manifest).
 * - **Lazy:** the chunks of every `next/dynamic` import the page reaches,
 *   from the page's `page/react-loadable-manifest.json` (Turbopack writes
 *   one per app page), less any already in the first load. A chart behind
 *   `next/dynamic` still arrives on page open when it renders, so leaving
 *   these out undercounted Retirement (351 KB reported, 494 KB received).
 *
 * The page limit covers both (`total`). It's an upper bound: a dynamic
 * import that only renders on demand (a methodology dialog) counts too,
 * because the build doesn't say which ones render on open. Any single
 * chunk over CHUNK_ERROR_KB (raw) fails too.
 *
 * Not measured: the sum of every chunk in .next/static/chunks — that grows
 * with every page added and says nothing about what one page costs.
 *
 * Every page has the same limit. Sizes are compared in bytes (1 KB = 1024
 * bytes), so nothing rounds a page under it. Polyfills are nomodule scripts
 * (modern browsers skip them).
 *
 * Usage: tsx scripts/check-bundle-size.ts [--report] [--next-dir <dir>]
 */
import * as fs from "fs";
import * as path from "path";
import * as vm from "vm";
import * as zlib from "zlib";
import { fileURLToPath } from "url";

/** Every page's limit, gzipped, first load + lazy: about 40 KB above Retirement, the heaviest page. */
const PAGE_LIMIT_KB = 600;
const CHUNK_ERROR_KB = 500; // raw, any single chunk
const REPORT_TOP = 8;

export interface BuildManifest {
  rootMainFiles?: string[];
}
type RscManifest = { entryJSFiles?: Record<string, string[]> };
export type LoadableManifest = Record<string, { files?: string[] }>;

export interface PageChunks {
  route: string;
  /** Loaded with the page: shared runtime plus the page's entry scripts. */
  firstLoad: string[];
  /** `next/dynamic` chunks the page can load, not already in firstLoad. */
  lazy: string[];
}

/** The routes in one `page_client-reference-manifest.js` and their entries. */
export function parseClientReferenceManifest(
  src: string,
): Record<string, RscManifest> {
  const sandbox: {
    globalThis: { __RSC_MANIFEST?: Record<string, RscManifest> };
  } = { globalThis: {} };
  vm.runInNewContext(src, sandbox);
  return sandbox.globalThis.__RSC_MANIFEST ?? {};
}

/** First-load and lazy chunk files for each route of one page. */
export function pageChunks(
  shared: string[],
  rsc: Record<string, RscManifest>,
  loadable: LoadableManifest,
): PageChunks[] {
  return Object.entries(rsc).map(([route, m]) => {
    const first = new Set(shared);
    for (const [entry, list] of Object.entries(m.entryJSFiles ?? {}))
      // The app-wide fallbacks load only when they render.
      if (!/(global-error|not-found)$/.test(entry))
        for (const f of list) first.add(f);
    const lazy = new Set<string>();
    for (const { files = [] } of Object.values(loadable))
      for (const f of files)
        if (f.endsWith(".js") && !first.has(f)) lazy.add(f);
    return { route, firstLoad: [...first], lazy: [...lazy] };
  });
}

function* walk(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(full);
    else yield full;
  }
}

const CLIENT_MANIFEST = "page_client-reference-manifest.js";

/**
 * Every app page's chunks in a `.next` directory. A page with no
 * react-loadable manifest beside it is an error, not zero lazy chunks:
 * a webpack build keeps one manifest for the whole app and can't be
 * split per page, and counting nothing is how the undercount started.
 */
export function buildPageChunks(nextDir: string): PageChunks[] {
  const buildManifest = JSON.parse(
    fs.readFileSync(path.join(nextDir, "build-manifest.json"), "utf8"),
  ) as BuildManifest;
  const shared = [...(buildManifest.rootMainFiles ?? [])];
  const out: PageChunks[] = [];
  for (const file of walk(path.join(nextDir, "server", "app"))) {
    if (!file.endsWith(CLIENT_MANIFEST)) continue;
    const loadablePath = path.join(
      path.dirname(file),
      "page",
      "react-loadable-manifest.json",
    );
    if (!fs.existsSync(loadablePath))
      throw new Error(
        `${path.relative(nextDir, file)} has no page/react-loadable-manifest.json beside it, so its lazy chunks can't be counted (is this a Turbopack build?)`,
      );
    out.push(
      ...pageChunks(
        shared,
        parseClientReferenceManifest(fs.readFileSync(file, "utf8")),
        JSON.parse(fs.readFileSync(loadablePath, "utf8")) as LoadableManifest,
      ),
    );
  }
  return out;
}

export interface PageSize {
  route: string;
  /** Display sizes, whole KB rounded up (a byte over a KB shows the next). */
  firstLoadKb: number;
  lazyKb: number;
  totalKb: number;
  /** What the limit is checked against. */
  totalBytes: number;
}

const kbUp = (bytes: number) => Math.ceil(bytes / 1024);

/** Whether a page is over the limit, byte for byte. */
export const overLimit = (p: PageSize, limitKb = PAGE_LIMIT_KB) =>
  p.totalBytes > limitKb * 1024;

/** Each page's sizes from per-file gzipped bytes. */
export function pageSizes(
  pages: PageChunks[],
  gzBytes: (file: string) => number,
): PageSize[] {
  const sum = (files: string[]) => files.reduce((s, f) => s + gzBytes(f), 0);
  return pages.map(({ route, firstLoad, lazy }) => {
    const first = sum(firstLoad);
    const rest = sum(lazy);
    return {
      route,
      firstLoadKb: kbUp(first),
      lazyKb: kbUp(rest),
      totalKb: kbUp(first + rest),
      totalBytes: first + rest,
    };
  });
}

function main() {
  const args = process.argv.slice(2);
  const dirAt = args.indexOf("--next-dir");
  const nextDir = path.resolve(dirAt >= 0 ? args[dirAt + 1]! : ".next");
  const report = args.includes("--report");

  if (
    !fs.existsSync(path.join(nextDir, "build-manifest.json")) ||
    !fs.existsSync(path.join(nextDir, "server", "app"))
  ) {
    console.log(
      `No production build in ${nextDir} — run \`pnpm build\` first.`,
    );
    process.exit(1);
  }

  const gzCache = new Map<string, number>();
  const gzBytes = (file: string) => {
    let n = gzCache.get(file);
    if (n === undefined) {
      n = zlib.gzipSync(fs.readFileSync(path.join(nextDir, file))).length;
      gzCache.set(file, n);
    }
    return n;
  };

  const pages = pageSizes(buildPageChunks(nextDir), gzBytes);
  if (pages.length === 0) {
    console.log("No page manifests found under .next/server/app — FAIL");
    process.exit(1);
  }
  pages.sort((a, b) => b.totalBytes - a.totalBytes);

  if (report) {
    console.log(
      "Bundle sizes (gzipped KB rounded up: first load + lazy = total; bytes):",
    );
    for (const p of pages)
      console.log(
        `  ${String(p.firstLoadKb).padStart(4)} + ${String(p.lazyKb).padStart(4)} = ${String(p.totalKb).padStart(4)}  ${String(p.totalBytes).padStart(7)} B  ${p.route}`,
      );
    return;
  }

  const chunksDir = path.join(nextDir, "static", "chunks");
  const bigChunks = fs
    .readdirSync(chunksDir)
    .filter((f) => f.endsWith(".js"))
    .map((f) => ({
      name: f,
      kb: Math.round(fs.statSync(path.join(chunksDir, f)).size / 1024),
    }))
    .filter((c) => c.kb > CHUNK_ERROR_KB);

  const overPages = pages.filter((p) => overLimit(p));

  console.log("Bundle check (JS per page, gzipped: first load + lazy chunks):");
  console.log(
    `  A page over ${PAGE_LIMIT_KB} KB fails, and any chunk over ${CHUNK_ERROR_KB} KB raw`,
  );
  console.log(`  ${pages.length} pages; heaviest:`);
  const shown = [
    ...pages.slice(0, REPORT_TOP),
    ...overPages.filter((p) => !pages.slice(0, REPORT_TOP).includes(p)),
  ];
  for (const p of shown)
    console.log(
      `  ${overLimit(p) ? "[OVER]" : "      "} ${String(p.totalKb).padStart(4)} KB (${p.firstLoadKb} + ${p.lazyKb} lazy)  ${p.route}  ${p.totalBytes} B`,
    );
  for (const c of bigChunks)
    console.log(`  [OVER] chunk ${c.name}: ${c.kb} KB raw`);

  if (overPages.length > 0 || bigChunks.length > 0) {
    console.log(
      `\n${overPages.length} page(s) over the limit, ${bigChunks.length} chunk(s) too large — FAIL`,
    );
    console.log(
      "Look for a client file importing a server module (node built-ins get shimmed into the bundle) or a library that belongs behind next/dynamic.",
    );
    process.exit(1);
  }
  console.log("\nAll pages within the limit — PASS");
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main();
