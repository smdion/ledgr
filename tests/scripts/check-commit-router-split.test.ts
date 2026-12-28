/**
 * check-commit's notAMove on a router split, run on real git diffs: whole
 * procedures move to a part the parent mounts once. Also a move's
 * bookkeeping: bare file names, size entries, generated files and re-wraps.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  notAMove,
  renamePair,
  parseNumstat,
  structuralMoves,
} from "../../scripts/check-commit";
import { initGitRepo } from "../helpers/git-repo";

describe("notAMove: a router split moves whole procedures to a new part", () => {
  let dir: string;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  const write = (files: Record<string, string[] | null>) => {
    for (const [file, lines] of Object.entries(files)) {
      const full = path.join(dir, file);
      if (lines === null) fs.rmSync(full, { force: true });
      else {
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, `${lines.join("\n")}\n`);
      }
    }
  };
  const procedure = (name: string, call: string) => [
    `  ${name}: protectedProcedure.input(z${name}).query(async ({ ctx, input }) => {`,
    `    const rows = await ${call}(ctx.db, input.year);`,
    "    return rows.map((row) => row.amount);",
    "  }),",
  ];
  const [a, b, c] = [
    procedure("a", "loadA"),
    procedure("b", "loadB"),
    procedure("c", "loadC"),
  ];
  const trpc =
    'import { createTRPCRouter, protectedProcedure } from "../trpc";';
  const parent = (props: string[], imports: string[] = []) => [
    trpc,
    'import { loadA, loadB, loadC, za, zb, zc } from "./lib";',
    ...imports,
    "",
    "export const fooRouter = createTRPCRouter({",
    ...props,
    "});",
  ];
  const part = (open: string, props: string[], close = "});") => [
    open.includes("createTRPCRouter")
      ? trpc
      : 'import { protectedProcedure } from "../trpc";',
    'import { loadB, loadC, zb, zc } from "./lib";',
    "",
    open,
    ...props,
    close,
  ];
  const ROUTER = "export const barRouter = createTRPCRouter({";
  const OBJECT = "export const barProcedures = {";
  /** notAMove on the change from the base router to `files`. */
  const split = (files: Record<string, string[] | null>) => {
    git("checkout", "-q", "-f", "main");
    git("clean", "-qfd");
    write(files);
    git("add", "-A");
    return notAMove(
      parseNumstat(git("diff", "--cached", "-M", "--numstat")),
      git("diff", "--cached", "-M", "-U1000000"),
    );
  };
  const FOO = "src/routers/foo.ts";
  const BAR = "src/routers/bar.ts";
  const mounted = (mount = "  bar: barRouter,") =>
    parent([...a, mount], ['import { barRouter } from "./bar";']);

  beforeAll(() => {
    dir = initGitRepo("ledgr-router-split-");
    write({ [FOO]: parent([...a, ...b, ...c]) });
    git("add", "-A");
    git("commit", "-q", "-m", "base");
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("passes procedures moved whole into a createTRPCRouter part the parent mounts", () => {
    expect(
      split({ [FOO]: mounted(), [BAR]: part(ROUTER, [...b, ...c]) }),
    ).toBeUndefined();
    const moves = structuralMoves(
      parseNumstat(git("diff", "--cached", "-M", "--numstat")),
      git("diff", "--cached", "-M", "-U1000000"),
    );
    expect(moves.routers).toEqual([
      {
        from: FOO,
        to: BAR,
        name: "barRouter",
        kind: "router",
        properties: 2,
        code: { old: 8, new: 8 },
      },
    ]);
  });

  it("passes a procedures object the parent spreads, and a part that skips a procedure", () => {
    expect(
      split({
        [FOO]: parent(
          [...a, "  ...barProcedures,"],
          ['import { barProcedures } from "./bar";'],
        ),
        [BAR]: part(OBJECT, [...b, ...c], "};"),
      }),
    ).toBeUndefined();
    expect(
      split({
        [FOO]: parent(
          [...a, ...b, "  bar: barRouter,"],
          ['import { barRouter } from "./bar";'],
        ),
        [BAR]: part(ROUTER, c),
      }),
    ).toBeUndefined();
    // Two parts, each mounted once.
    expect(
      split({
        [FOO]: parent(
          [...a, "  bar: barRouter,", "  baz: bazRouter,"],
          [
            'import { barRouter } from "./bar";',
            'import { bazRouter } from "./baz";',
          ],
        ),
        [BAR]: part(ROUTER, b),
        "src/routers/baz.ts": part(
          "export const bazRouter = createTRPCRouter({",
          c,
        ),
      }),
    ).toBeUndefined();
  });

  it("fails the part without its mount", () => {
    // The shape needs the wrapper and mount cut: without a mount it isn't one.
    expect(
      split({ [FOO]: parent(a), [BAR]: part(ROUTER, [...b, ...c]) }),
    ).toMatch(/changed line\(s\)|not whole top-level statements/);
  });

  it("fails an extra line in the part or the parent", () => {
    const fails = (files: Record<string, string[] | null>) =>
      expect(split(files)).toMatch(
        /changed line\(s\)|not whole top-level statements/,
      );
    fails({
      [FOO]: mounted(),
      [BAR]: [...part(ROUTER, [...b, ...c]), "export const extra = 1;"],
    });
    fails({
      [FOO]: [...mounted(), "export const extra = 1;"],
      [BAR]: part(ROUTER, [...b, ...c]),
    });
    // A property of the part's own that came from nowhere.
    fails({
      [FOO]: mounted(),
      [BAR]: part(ROUTER, [
        ...b,
        ...c,
        "  d: protectedProcedure.query(() => 1),",
      ]),
    });
    // A second mount of the same part.
    fails({
      [FOO]: parent(
        [...a, "  bar: barRouter,", "  again: barRouter,"],
        ['import { barRouter } from "./bar";'],
      ),
      [BAR]: part(ROUTER, [...b, ...c]),
    });
  });

  it("fails a procedure changed on the way", () => {
    expect(
      split({
        [FOO]: mounted(),
        [BAR]: part(ROUTER, [
          ...b,
          ...c.map((l) => l.replace("row.amount", "row.amount * 2")),
        ]),
      }),
    ).toMatch(/changed line\(s\)|not whole top-level statements/);
  });

  it("fails procedures reordered in the part", () => {
    expect(
      split({ [FOO]: mounted(), [BAR]: part(ROUTER, [...c, ...b]) }),
    ).toMatch(/changed line\(s\)|not whole top-level statements/);
  });

  it("fails a wrapper or a mount that does more", () => {
    const fails = (files: Record<string, string[] | null>) =>
      expect(split(files)).toMatch(
        /changed line\(s\)|not whole top-level statements/,
      );
    fails({
      [FOO]: mounted(),
      [BAR]: part(
        "export const barRouter = withLogging(createTRPCRouter({",
        [...b, ...c],
        "}));",
      ),
    });
    fails({
      [FOO]: mounted(),
      [BAR]: part("export const barRouter: AnyRouter = createTRPCRouter({", [
        ...b,
        ...c,
      ]),
    });
    fails({
      [FOO]: mounted(),
      [BAR]: part(ROUTER, [...b, ...c], "}).interop();"),
    });
    fails({
      [FOO]: mounted("  bar: withAudit(barRouter),"),
      [BAR]: part(ROUTER, [...b, ...c]),
    });
    // A router spread, or a procedures object mounted under a key.
    fails({
      [FOO]: mounted("  ...barRouter,"),
      [BAR]: part(ROUTER, [...b, ...c]),
    });
    fails({
      [FOO]: parent(
        [...a, "  bar: barProcedures,"],
        ['import { barProcedures } from "./bar";'],
      ),
      [BAR]: part(OBJECT, [...b, ...c], "};"),
    });
    // Mounted somewhere other than the literal the procedures left.
    fails({
      [FOO]: parent(
        [...a, "  nested: createTRPCRouter({ bar: barRouter }),"],
        ['import { barRouter } from "./bar";'],
      ),
      [BAR]: part(ROUTER, [...b, ...c]),
    });
  });
});

describe("notAMove: a move's bookkeeping and bare names", () => {
  const renamed = parseNumstat(
    "1\t1\tsrc/lib/{calculators/engine/tax-gross-up.ts => pure/engine/withdrawal-solver.ts}\n1\t1\tdocs/DESIGN.md\n2\t2\tsize-baseline.json\n1\t1\tsrc/lib/generated/engine-hash.ts",
  );
  const file = (name: string, body: string[]) => [
    `diff --git a/${name} b/${name}`,
    `--- a/${name}`,
    `+++ b/${name}`,
    "@@ -1 +1 @@",
    ...body,
  ];

  it("reads a renamed file's bare name as a path", () => {
    expect(
      renamePair(
        "src/lib/{calculators/engine/tax-gross-up.ts => pure/engine/withdrawal-solver.ts}",
      ),
    ).toEqual([
      "src/lib/calculators/engine/tax-gross-up.ts",
      "src/lib/pure/engine/withdrawal-solver.ts",
    ]);
    const diff = file("docs/DESIGN.md", [
      "-The solver lives in tax-gross-up.ts.",
      "+The solver lives in withdrawal-solver.ts.",
    ]).join("\n");
    expect(notAMove(renamed, diff)).toBeUndefined();
  });

  it("leaves size entries, the generated hash and AUTO-GEN counts to their own checks", () => {
    const diff = [
      ...file("size-baseline.json", [
        '-    "a": 500,',
        '+    "a": 498,',
        '-    "b": 410',
        '+    "b": 412',
      ]),
      ...file("src/lib/generated/engine-hash.ts", [
        "-export const ENGINE_HASH = 1;",
        "+export const ENGINE_HASH = 2;",
      ]),
      ...file("docs/DESIGN.md", [
        "-**<!-- AUTO-GEN:engineModules -->33<!-- /AUTO-GEN --> modules**",
        "+**<!-- AUTO-GEN:engineModules -->34<!-- /AUTO-GEN --> modules**",
      ]),
    ].join("\n");
    expect(notAMove(renamed, diff)).toBeUndefined();
  });

  it("leaves the generated router catalog to docs:verify-api", () => {
    const catalog = (name: string) =>
      file(name, [
        "-**12 procedures across 1 routers.**",
        "+**12 procedures across 2 routers.**",
        "-## `perf`",
        "+## `perf/summary`",
      ]);
    expect(
      notAMove(renamed, catalog("docs/API_ROUTERS.md").join("\n")),
    ).toBeUndefined();
    expect(notAMove(renamed, catalog("docs/DESIGN.md").join("\n"))).toMatch(
      /neither imports nor path rewrites/,
    );
  });

  it("passes a line prettier re-wrapped because its path changed length", () => {
    const diff = file("docs/DESIGN.md", [
      '-  const x: import("@/lib/pure/types/calculators").T | undefined;',
      "+  const x:",
      '+    | import("@/lib/pure/types/calculators").T',
      "+    | undefined;",
    ]).join("\n");
    expect(notAMove(renamed, diff)).toBeUndefined();
  });

  it("passes a call prettier broke into arguments with trailing commas", () => {
    const diff = file("docs/DESIGN.md", [
      "-vi." +
        'mock("@/lib/calculators/a", async (orig) => ({ ...(await orig()) }));',
      "+vi." + "mock(",
      '+  "@/lib/pure/tax/a",',
      "+  async (orig) => ({",
      "+    ...(await orig()),",
      "+  }),",
      "+);",
    ]).join("\n");
    expect(notAMove(renamed, diff)).toBeUndefined();
  });

  it("lets a file the move creates or deletes bring or take its comments", () => {
    const diff = [
      "diff --git a/src/lib/old-barrel.ts b/src/lib/old-barrel.ts",
      "deleted file mode 100644",
      "--- a/src/lib/old-barrel.ts",
      "+++ /dev/null",
      "@@ -1,2 +0,0 @@",
      "-// Barrel re-export.",
      '-export * from "./types/a";',
    ].join("\n");
    expect(notAMove(renamed, diff)).toBeUndefined();
    const edited = file("docs/DESIGN.md", [
      "+// a new comment in a kept file",
    ]).join("\n");
    expect(notAMove(renamed, edited)).toMatch(
      /neither imports nor path rewrites/,
    );
  });

  it("still refuses an identifier rename or a logic change", () => {
    const diff = file("docs/DESIGN.md", [
      "-call computeGrossUp() first",
      "+call solveWithdrawal() first",
    ]).join("\n");
    expect(notAMove(renamed, diff)).toMatch(
      /neither imports nor path rewrites/,
    );
  });
  it("refuses an operator or a string changed inside a re-wrap", () => {
    const wrapped = (one: string, two: string[]) =>
      file("docs/DESIGN.md", [`-${one}`, ...two.map((l) => `+${l}`)]).join(
        "\n",
      );
    // Bitwise to logical OR.
    expect(
      notAMove(
        renamed,
        wrapped("const f = a | b;", ["const f =", "  a || b;"]),
      ),
    ).toMatch(/neither imports nor path rewrites/);
    // A space inside a string.
    expect(
      notAMove(
        renamed,
        wrapped('const s = label("a b");', [
          "const s = label(",
          '  "ab",',
          ");",
        ]),
      ),
    ).toMatch(/neither imports nor path rewrites/);
  });
});
