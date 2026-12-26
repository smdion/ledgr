/**
 * checkRatchets on code moved whole (a procedure body, a router split, a stage
 * cut, a JSX run cut) and on Known-renamed trailers for a known list's keys.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkRatchets } from "../../scripts/check-ratchets";
import { initGitRepo } from "../helpers/git-repo";

describe("checkRatchets: a body or a router split moved whole (owner Q14)", () => {
  let dir: string;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  const write = (file: string, lines: string[]) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), `${lines.join("\n")}\n`);
  };
  const filler = Array.from(
    { length: 420 },
    (_, i) => `export const f${i} = compute(${i});`,
  );
  const body = [
    ...Array.from(
      { length: 410 },
      (_, i) => `const v${i} = await load(ctx, input, ${i});`,
    ),
    "return v409;",
  ];
  const ROUTER = "src/r.ts";
  const SERVICE = "src/summary.ts";
  const PART = "src/part.ts";
  const imports = [
    'import { createTRPCRouter, protectedProcedure } from "./trpc";',
    'import { compute, load } from "./lib";',
  ];
  const router = (summary: string[], extraImports: string[] = []) => [
    ...imports,
    ...extraImports,
    "",
    ...filler,
    "",
    "export const rRouter = createTRPCRouter({",
    ...summary,
    "});",
  ];
  const inline = [
    "  summary: protectedProcedure.query(async ({ ctx, input }) => {",
    ...body.map((l) => `    ${l}`),
    "  }),",
  ];
  const service = (inner = body.map((l) => `  ${l}`)) => [
    'import type { Ctx, Input } from "./trpc";',
    'import { load } from "./lib";',
    "",
    "export async function computeSummary(",
    "  ctx: Ctx,",
    "  input: Input,",
    ") {",
    ...inner,
    "}",
  ];
  const count = (file: string) =>
    fs.readFileSync(path.join(dir, file), "utf8").split("\n").length - 1;
  /** size-baseline.json at the files' sizes, with the given function entries. */
  const record = (
    files: string[],
    functions: Record<string, Record<string, number>>,
  ) =>
    write("size-baseline.json", [
      JSON.stringify({
        files: Object.fromEntries(files.map((f) => [f, count(f)])),
        functions,
      }),
    ]);
  const commit = (message: string) => {
    git("add", "-A");
    git("commit", "-q", "-m", message);
    return git("rev-parse", "HEAD");
  };
  let base: string;

  beforeAll(() => {
    dir = initGitRepo("ledgr-ratchets-q14-");
    write(ROUTER, router(inline));
    record([ROUTER], { [ROUTER]: { "rRouter.summary.query()": 413 } });
    base = commit("chore: base");
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const movedBody = (inService = service(), fns = { computeSummary: 416 }) => {
    git("checkout", "-q", "-B", "body", base);
    write(
      ROUTER,
      router(
        [
          "  summary: protectedProcedure.query(({ ctx, input }) => computeSummary(ctx, input)),",
        ],
        ['import { computeSummary } from "./summary";'],
      ),
    );
    write(SERVICE, inService);
    record([ROUTER, SERVICE], { [SERVICE]: fns });
    commit(
      `refactor: the summary body moves to a service\n\nMechanical: body moved\nRatchet-raise: size-baseline.json — src/summary.ts +40; src/summary.ts computeSummary +4, its signature`,
    );
  };

  it("passes a body moved whole: imports, signature, brace and call, and its function entry taken over", () => {
    movedBody();
    const report = checkRatchets(base, "HEAD", dir);
    expect(report.failures).toEqual([]);
    expect(report.excused).toEqual([
      expect.stringContaining("files src/r.ts, src/summary.ts"),
      expect.stringContaining(
        "functions in src/summary.ts: 416 recorded lines (longest 416), 413",
      ),
    ]);
  });

  it("fails a body move with an extra line", () => {
    movedBody([...service(), "export const extra = 1;"]);
    expect(checkRatchets(base, "HEAD", dir).failures).toEqual([
      expect.stringContaining(
        "the code lines left across src/r.ts, src/summary.ts change by 4, their import lines by 3",
      ),
    ]);
  });

  it("fails a body with a statement changed: no move, so only imports", () => {
    movedBody(
      service(body.map((l) => `  ${l.replace("input, 7)", "input, 8)")}`)),
    );
    const { failures } = checkRatchets(base, "HEAD", dir);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toMatch(/which adds 3 import lines/);
    expect(failures[1]).toMatch(
      /functions in src\/summary\.ts: 416 .*adds 0 lines of import/,
    );
  });

  it("fails a moved function longer than the arrow it left plus its signature", () => {
    // A blank line inside: the code lines balance, the function entry doesn't.
    const inner = body.map((l) => `  ${l}`);
    movedBody(service([...inner.slice(0, 5), "", ...inner.slice(5)]), {
      computeSummary: 417,
    });
    expect(checkRatchets(base, "HEAD", dir).failures).toEqual([
      expect.stringContaining(
        "src/summary.ts computeSummary(): 417, rRouter.summary.query() 413 +3 for its signature",
      ),
    ]);
  });

  const procs = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, k) => {
      const i = from + k;
      return [
        `  p${i}: protectedProcedure.query(async ({ ctx }) => {`,
        `    const rows = await load(ctx, ${i});`,
        "    return rows.length;",
        "  }),",
      ];
    }).flat();
  let longRouter = "";
  const split = (partLines: string[], keep = procs(0, 110)) => {
    git("checkout", "-q", "-B", "split", longRouter);
    write(ROUTER, [
      ...imports,
      'import { partRouter } from "./part";',
      "",
      "export const rRouter = createTRPCRouter({",
      ...keep,
      "  part: partRouter,",
      "});",
    ]);
    write(PART, partLines);
    record([ROUTER, PART], {});
    commit(
      "refactor: r splits\n\nMechanical: split\nRatchet-raise: size-baseline.json — src/part.ts +20, its wrapper and mount",
    );
  };
  const part = (
    open = "export const partRouter = createTRPCRouter({",
    props = procs(110, 220),
    close = "});",
  ) => [...imports, "", open, ...props, close];

  it("passes a router split: imports, the part's wrapper and its mount", () => {
    git("checkout", "-q", "-B", "split-base", base);
    write(ROUTER, [
      ...imports,
      "",
      "export const rRouter = createTRPCRouter({",
      ...procs(0, 220),
      "});",
    ]);
    record([ROUTER], {});
    const start = commit("chore: a long router");
    longRouter = start;
    split(part());
    const report = checkRatchets(start, "HEAD", dir);
    expect(report.failures).toEqual([]);
    expect(report.excused).toEqual([
      expect.stringContaining("files src/part.ts, src/r.ts"),
    ]);

    // An extra line in the part.
    split([...part(), "export const extra = 1;"]);
    expect(checkRatchets(start, "HEAD", dir).failures).toEqual([
      expect.stringContaining("change by 4, their import lines by 3"),
    ]);
    // Procedures reordered on the way: no split, so only imports.
    split(part(undefined, [...procs(111, 220), ...procs(110, 111)]));
    expect(checkRatchets(start, "HEAD", dir).failures).toEqual([
      expect.stringMatching(/which adds 3 import lines/),
    ]);
    // A wrapper that does more.
    split(
      part(
        "export const partRouter = withLogging(createTRPCRouter({",
        undefined,
        "}));",
      ),
    );
    expect(checkRatchets(start, "HEAD", dir).failures).toEqual([
      expect.stringMatching(/which adds 3 import lines/),
    ]);
  });

  const YEAR = "src/year.ts";
  const STAGE = "src/stage.ts";
  const vs = (from: number, to: number, edit = (l: string) => l) =>
    Array.from({ length: to - from }, (_, k) =>
      edit(`const v${from + k} = load(a, ${from + k});`),
    );
  const yearFn = (inner: string[], extraImports: string[] = []) => [
    'import { load } from "./lib";',
    ...extraImports,
    "",
    "export function runYear(ctx: { a: number }) {",
    "  const a = ctx.a;",
    ...inner.map((l) => `  ${l}`),
    "  return v449 + v899;",
    "}",
  ];
  let longYear = "";
  const staged = (
    stageBody = vs(0, 450).map((l) => `  ${l}`),
    vStage = 454,
  ) => {
    git("checkout", "-q", "-B", "stage", longYear);
    write(
      YEAR,
      yearFn(
        ["const { v449 } = vStage(a);", ...vs(450, 900)],
        ['import { vStage } from "./stage";'],
      ),
    );
    write(STAGE, [
      'import { load } from "./lib";',
      "",
      "export function vStage(a: number) {",
      ...stageBody,
      "",
      "  return { v449 };",
      "}",
    ]);
    record([YEAR, STAGE], {
      [YEAR]: { runYear: 455 },
      [STAGE]: { vStage },
    });
    commit(
      "refactor: the v stage\n\nMechanical: stage cut\nRatchet-raise: size-baseline.json — src/stage.ts +20; src/stage.ts vStage +10, a stage",
    );
  };

  it("passes a stage cut (owner v0.10.3 Q1): imports, signature, return, brace and call, its entry its moved lines and those", () => {
    git("checkout", "-q", "-B", "stage-base", base);
    write(YEAR, yearFn(vs(0, 900)));
    record([YEAR], { [YEAR]: { runYear: 904 } });
    longYear = commit("chore: a long year");
    staged();
    const report = checkRatchets(longYear, "HEAD", dir);
    expect(report.failures).toEqual([]);
    expect(report.excused).toEqual([
      expect.stringContaining("files src/stage.ts, src/year.ts"),
      expect.stringContaining("src/stage.ts vStage"),
    ]);

    // A blank line inside: the code lines balance, the entry doesn't.
    const inner = vs(0, 450).map((l) => `  ${l}`);
    staged([...inner.slice(0, 5), "", ...inner.slice(5)], 455);
    expect(checkRatchets(longYear, "HEAD", dir).failures).toEqual([
      expect.stringContaining(
        "src/stage.ts vStage(): 455, its 450 moved lines +4 for its signature and return",
      ),
    ]);
    // A statement edited on the way: no stage, so only imports.
    staged(vs(0, 450, (l) => `  ${l.replace("a, 7)", "a, 8)")}`));
    expect(checkRatchets(longYear, "HEAD", dir).failures).toEqual([
      expect.stringMatching(/files .*: 914 .*which adds 2 import lines/),
      expect.stringMatching(/functions .*: 909 .*adds 0 lines of import/),
    ]);
  });

  const ROW = "src/row.tsx";
  const UI_PART = "src/part.tsx";
  const tds = (from: number, to: number, edit = (l: string) => l) =>
    Array.from({ length: to - from }, (_, k) =>
      edit(`<td>{a + ${from + k}}</td>`),
    );
  const rowFn = (inner: string[], extraImports: string[] = []) => [
    ...extraImports,
    ...(extraImports.length > 0 ? [""] : []),
    "export function Row({ a }: { a: number }) {",
    "  return (",
    "    <tr>",
    ...inner.map((l) => `      ${l}`),
    "    </tr>",
    "  );",
    "}",
  ];
  let longRow = "";
  const jsxCut = (run = tds(0, 450).map((l) => `      ${l}`), part = 456) => {
    git("checkout", "-q", "-B", "jsx", longRow);
    write(
      ROW,
      rowFn(
        ["<Part a={a} />", ...tds(450, 900)],
        ['import { Part } from "./part";'],
      ),
    );
    write(UI_PART, [
      "export function Part({ a }: { a: number }) {",
      "  return (",
      "    <>",
      ...run,
      "    </>",
      "  );",
      "}",
    ]);
    record([ROW, UI_PART], { [ROW]: { Row: 457 }, [UI_PART]: { Part: part } });
    commit(
      "refactor: the first cells are a part\n\nMechanical: JSX run cut\nRatchet-raise: size-baseline.json — src/part.tsx +20; src/part.tsx Part +10, a UI cut",
    );
  };

  it("passes a JSX run cut into a component (owner v0.10.4 Q3): imports, its function's lines and the call, its entry its moved lines and those", () => {
    git("checkout", "-q", "-B", "jsx-base", base);
    write(ROW, rowFn(tds(0, 900)));
    record([ROW], { [ROW]: { Row: 906 } });
    longRow = commit("chore: a long row");
    jsxCut();
    const report = checkRatchets(longRow, "HEAD", dir);
    expect(report.failures).toEqual([]);
    expect(report.excused).toEqual([
      expect.stringContaining("files src/part.tsx, src/row.tsx"),
      expect.stringContaining("src/part.tsx Part"),
    ]);

    // A cell edited on the way: no cut, so only imports.
    jsxCut(tds(0, 450, (l) => `      ${l.replace("a + 7}", "a + 8}")}`));
    expect(checkRatchets(longRow, "HEAD", dir).failures).toEqual([
      expect.stringMatching(/files .*: 915 .*which adds 1 import lines/),
      expect.stringMatching(/functions .*adds 0 lines of import/),
    ]);
  });
});

describe("checkRatchets: Known-renamed", () => {
  let dir: string;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  const LIST = "tests/lint/violations.test.ts";
  const list = (built: string[], known: Record<string, number>) =>
    [
      `const BUILT_AT_LOAD = [${built.map((e) => JSON.stringify(e)).join(", ")}];`,
      `const KNOWN_COUNTS = { ${Object.entries(known)
        .map(([k, n]) => `${JSON.stringify(k)}: { count: ${n} }`)
        .join(", ")} };`,
    ].join("\n");
  const write = (text: string) => fs.writeFileSync(path.join(dir, LIST), text);
  const commit = (message: string) => {
    git("add", "-A");
    git("commit", "-q", "-m", message);
    return git("rev-parse", "HEAD");
  };
  const trailer = (from: string, to: string) =>
    `Known-renamed: ${LIST} — ${from} => ${to}`;
  let base: string;

  beforeAll(() => {
    dir = initGitRepo("ledgr-known-renamed-");
    fs.mkdirSync(path.join(dir, "tests/lint"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src/r.ts"), "export const r = 1;\n");
    write(list(["src/r.ts rRouter", "src/s.ts sInput"], { "src/r.ts k": 2 }));
    base = commit("chore: base");
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("passes a renamed entry, on its path or its file's rename", () => {
    git("checkout", "-q", "-B", "ok", base);
    write(list(["src/r.ts rInput", "src/s.ts sInput"], { "src/r.ts k": 2 }));
    commit(
      `refactor: name it\n\nBecause.\n\n${trailer("src/r.ts rRouter", "src/r.ts rInput")}`,
    );
    git("mv", "src/r.ts", "src/q.ts");
    write(list(["src/q.ts rInput", "src/s.ts sInput"], { "src/q.ts k": 2 }));
    commit("refactor: r becomes q\n\nMechanical: rename");
    const report = checkRatchets(base, "HEAD", dir);
    expect(report.failures).toEqual([]);
    expect(report.excused).toEqual([
      expect.stringContaining(
        `BUILT_AT_LOAD › src/r.ts rInput: added, by "Known-renamed:`,
      ),
    ]);
  });

  it("fails a rename that also raises the count", () => {
    git("checkout", "-q", "-B", "count", base);
    write(list(["src/r.ts rRouter", "src/s.ts sInput"], { "src/r.ts j": 3 }));
    commit(
      `refactor: name it\n\nBecause.\n\n${trailer("src/r.ts k", "src/r.ts j")}`,
    );
    const { failures, excused } = checkRatchets(base, "HEAD", dir);
    expect(excused).toEqual([]);
    expect(failures).toEqual([
      expect.stringContaining("the count changed (2 → 3)"),
      expect.stringContaining("KNOWN_COUNTS › src/r.ts j: added"),
    ]);
  });

  it("fails a trailer naming a key that did not disappear", () => {
    git("checkout", "-q", "-B", "kept", base);
    write(
      list(["src/r.ts rRouter", "src/r.ts rInput", "src/s.ts sInput"], {
        "src/r.ts k": 2,
      }),
    );
    commit(
      `refactor: name it\n\nBecause.\n\n${trailer("src/r.ts rRouter", "src/r.ts rInput")}`,
    );
    const { failures, excused } = checkRatchets(base, "HEAD", dir);
    expect(excused).toEqual([]);
    expect(failures).toEqual([
      expect.stringContaining("src/r.ts rRouter is still in"),
      expect.stringContaining("BUILT_AT_LOAD › src/r.ts rInput: added"),
    ]);
  });

  it("fails a rename beside another rise in its list", () => {
    git("checkout", "-q", "-B", "other", base);
    write(
      list(["src/r.ts rInput", "src/s.ts sInput", "src/t.ts tInput"], {
        "src/r.ts k": 2,
      }),
    );
    commit(
      `refactor: name it\n\nBecause.\n\n${trailer("src/r.ts rRouter", "src/r.ts rInput")}`,
    );
    const { failures, excused } = checkRatchets(base, "HEAD", dir);
    expect(excused).toEqual([]);
    expect(failures).toContainEqual(
      expect.stringContaining("another entry of BUILT_AT_LOAD rose"),
    );
  });

  it("fails a rename whose trailer is in another commit", () => {
    git("checkout", "-q", "-B", "elsewhere", base);
    write(list(["src/r.ts rInput", "src/s.ts sInput"], { "src/r.ts k": 2 }));
    commit("refactor: name it\n\nBecause.");
    fs.writeFileSync(path.join(dir, "src/r.ts"), "export const r = 2;\n");
    commit(
      `chore: other\n\nBecause.\n\n${trailer("src/r.ts rRouter", "src/r.ts rInput")}`,
    );
    const { failures, excused } = checkRatchets(base, "HEAD", dir);
    expect(excused).toEqual([]);
    expect(failures).toEqual([
      expect.stringContaining("BUILT_AT_LOAD › src/r.ts rInput: added"),
      expect.stringContaining("src/r.ts rRouter is not one entry"),
    ]);
  });
});
