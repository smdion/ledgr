/**
 * check-commit's notAMove on code moved between files: a split into a new
 * part, and a procedure's body moved whole into a service function.
 */
import { describe, expect, it } from "vitest";
import { notAMove, parseNumstat } from "../../scripts/check-commit";

describe("notAMove: a split moves code between files", () => {
  const numstat = parseNumstat(
    "0\t3\tsrc/server/helpers/big.ts\n4\t0\tsrc/lib/pure/area/part.ts",
  );
  const split = (oldSide: string[], newSide: string[]) =>
    [
      "diff --git a/src/lib/pure/area/part.ts b/src/lib/pure/area/part.ts",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/src/lib/pure/area/part.ts",
      "@@ -0,0 +1,4 @@",
      ...newSide,
      "diff --git a/src/server/helpers/big.ts b/src/server/helpers/big.ts",
      "--- a/src/server/helpers/big.ts",
      "+++ b/src/server/helpers/big.ts",
      "@@ -10,3 +9,0 @@",
      ...oldSide,
    ].join("\n");
  const body = ["function total(a: number) {", "  return a * 2;", "}"];

  it("passes code moved verbatim into a new part, exported there", () => {
    const newSide = [
      '+import { x } from "@/lib/x";',
      "+export function total(a: number) {",
      "+  return a * 2;",
      "+}",
    ];
    expect(
      notAMove(
        numstat,
        split(
          body.map((l) => `-${l}`),
          newSide,
        ),
      ),
    ).toBeUndefined();
  });

  it("fails a split that changes a line on the way", () => {
    const newSide = ["+function total(a: number) {", "+  return a * 3;", "+}"];
    expect(
      notAMove(
        numstat,
        split(
          body.map((l) => `-${l}`),
          newSide,
        ),
      ),
    ).toMatch(/2 changed line\(s\)/);
  });

  it("fails code deleted rather than moved", () => {
    expect(
      notAMove(
        numstat,
        split(
          body.map((l) => `-${l}`),
          [],
        ),
      ),
    ).toBe("git sees no rename and no code moved between files");
    const partial = ["+function total(a: number) {", "+}"];
    expect(
      notAMove(
        numstat,
        split(
          body.map((l) => `-${l}`),
          partial,
        ),
      ),
    ).toMatch(/1 changed line\(s\).*return a \* 2/);
  });

  it("passes whole declarations moved in another order, the old file exporting what it keeps", () => {
    const two = ["function half(a: number) {", "  return a / 2;", "}"];
    const oldFile = [
      "diff --git a/src/server/helpers/big.ts b/src/server/helpers/big.ts",
      "--- a/src/server/helpers/big.ts",
      "+++ b/src/server/helpers/big.ts",
      "@@ -1,9 +1,3 @@",
      "-function keep() {",
      "+export function keep() {",
      "   return 1;",
      " }",
      ...body.map((l) => `-${l}`),
      ...two.map((l) => `-${l}`),
    ];
    const part = [
      "diff --git a/src/lib/pure/area/part.ts b/src/lib/pure/area/part.ts",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/src/lib/pure/area/part.ts",
      "@@ -0,0 +1,7 @@",
      '+import { keep } from "@/server/helpers/big";',
      ...two.map((l) => `+${l}`),
      "+",
      ...body.map((l) => `+${l}`),
    ];
    expect(notAMove(numstat, [...part, ...oldFile].join("\n"))).toBeUndefined();
  });

  it("fails an edit a moved function's own lines hide: an argument, a cast, a brace", () => {
    const call = [
      "function total(row: Row, a: number) {",
      "  if (a > 0) {",
      "    return add(",
      "      row as ContribRow,",
      "      a,",
      "    );",
      "  }",
      "  return 0;",
      "}",
    ];
    const moved = (edit: (lines: string[]) => string[]) =>
      notAMove(
        numstat,
        split(
          call.map((l) => `-${l}`),
          edit(call).map((l) => `+${l}`),
        ),
      );
    expect(moved((l) => l)).toBeUndefined();
    // A dropped argument on its own line.
    expect(moved((l) => l.filter((x) => x !== "      a,"))).toMatch(
      /1 changed line\(s\).*a,/,
    );
    // A changed cast on its own line.
    expect(
      moved((l) => l.map((x) => x.replace("ContribRow", "CapPassRow"))),
    ).toMatch(/2 changed line\(s\).*as/);
    // A removed closing brace.
    expect(moved((l) => l.filter((x) => x !== "  }"))).toMatch(
      /1 changed line\(s\).*\}/,
    );
  });

  it("fails two statements swapped inside a moved function", () => {
    const steps = [
      "function total(a: number) {",
      "  log(a);",
      "  save(a);",
      "  return a;",
      "}",
    ];
    const swapped = [steps[0]!, steps[2]!, steps[1]!, steps[3]!, steps[4]!];
    expect(
      notAMove(
        numstat,
        split(
          steps.map((l) => `-${l}`),
          swapped.map((l) => `+${l}`),
        ),
      ),
    ).toMatch(/not whole top-level statements kept in order/);
  });

  it("lets a split take its doc comments and reword the old header", () => {
    const oldSide = [
      "-/** Doubles it. */",
      ...body.map((l) => `-${l}`),
      "-// old header",
    ];
    const newSide = [
      "+/** Doubles it. */",
      "+export function total(a: number) {",
      "+  return a * 2;",
      "+}",
    ];
    expect(notAMove(numstat, split(oldSide, newSide))).toBeUndefined();
  });

  describe("a moved statement that gains export and is re-wrapped (owner v0.10.3 Q23)", () => {
    // 80 characters as it was; 87 once exported, so prettier wraps it.
    const journey = [
      "function journey(input: MilestoneInput, now: MilestoneYear): MilestoneResult[] {",
      "  const out: MilestoneResult[] = []; // the steps",
      '  out.push(step("zero", now.netWorth, 0));',
      "  return out;",
      "}",
    ];
    const rewrapped = [
      "export function journey(",
      "  input: MilestoneInput,",
      "  now: MilestoneYear,",
      "): MilestoneResult[] {",
      ...journey.slice(1),
    ];
    const moved = (lines: string[], extra: string[] = []) =>
      notAMove(
        numstat,
        split(
          [...journey, ...extra].map((l) => `-${l}`),
          [
            '+import { step } from "@/lib/pure/area/steps";',
            ...lines.map((l) => `+${l}`),
          ],
        ),
      );
    const edit = (from: string, to: string) =>
      rewrapped.map((l) => l.replace(from, to));

    it("passes it, compared token by token", () => {
      expect(moved(rewrapped)).toBeUndefined();
    });

    it("fails a changed identifier", () => {
      expect(moved(edit("now: MilestoneYear", "today: MilestoneYear"))).toMatch(
        /changed line\(s\)/,
      );
      expect(moved(edit("now.netWorth", "now.liquid"))).toMatch(
        /changed line\(s\)/,
      );
    });

    it("fails a changed literal", () => {
      expect(moved(edit('"zero"', '"one"'))).toMatch(/changed line\(s\)/);
      expect(moved(edit("now.netWorth, 0", "now.netWorth, 1"))).toMatch(
        /changed line\(s\)/,
      );
    });

    it("fails an added statement", () => {
      const added = [
        ...rewrapped.slice(0, 5),
        "  out.length = 0;",
        ...rewrapped.slice(5),
      ];
      expect(moved(added)).toMatch(/changed line\(s\)/);
    });

    it("fails any token added beside export, or a comment changed inside", () => {
      const asAsync = ["export async function journey(", ...rewrapped.slice(1)];
      expect(moved(asAsync)).toMatch(/changed line\(s\)/);
      expect(moved(edit("// the steps", "// the milestones"))).toMatch(
        /changed line\(s\)/,
      );
    });

    it("fails a statement exported in place and re-wrapped", () => {
      const inPlace = [
        "diff --git a/src/server/helpers/big.ts b/src/server/helpers/big.ts",
        "--- a/src/server/helpers/big.ts",
        "+++ b/src/server/helpers/big.ts",
        "@@ -1,8 +1,8 @@",
        `-${journey[0]}`,
        ...rewrapped.slice(0, 4).map((l) => `+${l}`),
        ...journey.slice(1).map((l) => ` ${l}`),
        ...body.map((l) => `-${l}`),
        "diff --git a/src/lib/pure/area/part.ts b/src/lib/pure/area/part.ts",
        "new file mode 100644",
        "--- /dev/null",
        "+++ b/src/lib/pure/area/part.ts",
        "@@ -0,0 +1,3 @@",
        ...body.map((l) => `+${l}`),
      ].join("\n");
      expect(notAMove(numstat, inPlace)).toMatch(/changed line\(s\)/);
    });
  });

  it("reads a register row's code cells as paths, and only those", () => {
    const row = (fn: string, gap: string) =>
      `| LIM-20 | Periods per year | ${fn} | Owner design | ${gap} |`;
    const register = (before: string, after: string) =>
      [
        split(
          body.map((l) => `-${l}`),
          body.map((l) => `+${l}`),
        ),
        "diff --git a/docs/CALCULATIONS.md b/docs/CALCULATIONS.md",
        "--- a/docs/CALCULATIONS.md",
        "+++ b/docs/CALCULATIONS.md",
        "@@ -9 +9 @@",
        `-${before}`,
        `+${after}`,
      ].join("\n");
    const was = row("`server/helpers/big.ts:total`", "None");
    expect(
      notAMove(
        numstat,
        register(was, row("`lib/pure/area/part.ts:total`, `jobPay`", "None")),
      ),
    ).toBeUndefined();
    expect(
      notAMove(
        numstat,
        register(was, row("`lib/pure/area/part.ts:total`", "Fixed")),
      ),
    ).toMatch(/2 changed line\(s\)/);
  });

  it("doesn't count a line edited in place as moved", () => {
    const oneFile = [
      "diff --git a/src/b.ts b/src/b.ts",
      "--- a/src/b.ts",
      "+++ b/src/b.ts",
      "@@ -1 +1 @@",
      "-  return total * 2;",
      "+  return total * 3;",
    ].join("\n");
    expect(notAMove(parseNumstat("1\t1\tsrc/b.ts"), oneFile)).toBe(
      "git sees no rename and no code moved between files",
    );
  });
});

describe("notAMove: a procedure's body moves to a service function", () => {
  const numstat = parseNumstat(
    "1\t7\tsrc/server/routers/foo.ts\n7\t0\tsrc/server/services/foo/summary.ts",
  );
  const body = [
    "const rows = await load(ctx.db, input.year);",
    "const total = rows.reduce(",
    "  (sum, row) => sum + row.amount,",
    "  0,",
    ");",
    "return { rows, total };",
  ];
  /** The same body in the service: re-indented, and prettier joins a call. */
  const moved = [
    "const rows = await load(ctx.db, input.year);",
    "const total = rows.reduce((sum, row) => sum + row.amount, 0);",
    "return { rows, total };",
  ];
  const diff = ({
    params = "{ ctx, input }",
    replacement = "({ ctx, input }) => computeFoo(ctx, input)",
    signature = "export async function computeFoo(ctx: Context, input: Input) {",
    inService = moved,
  }: {
    params?: string;
    replacement?: string[] | string;
    signature?: string;
    inService?: string[];
  } = {}) =>
    [
      "diff --git a/src/server/routers/foo.ts b/src/server/routers/foo.ts",
      "--- a/src/server/routers/foo.ts",
      "+++ b/src/server/routers/foo.ts",
      "@@ -1,12 +1,6 @@",
      ' import { protectedProcedure } from "../trpc";',
      '+import { computeFoo } from "@/server/services/foo/summary";',
      " export const fooRouter = createTRPCRouter({",
      "   foo: protectedProcedure",
      "     .input(x)",
      `-    .query(async (${params}) => {`,
      ...body.map((l) => `-      ${l}`),
      "-    }),",
      ...(typeof replacement === "string"
        ? [`+    .query(${replacement}),`]
        : replacement.map((l) => `+${l}`)),
      " });",
      "diff --git a/src/server/services/foo/summary.ts b/src/server/services/foo/summary.ts",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/src/server/services/foo/summary.ts",
      "@@ -0,0 +1,7 @@",
      '+import type { Context } from "@/server/trpc";',
      "+",
      "+/** The foo summary. */",
      `+${signature}`,
      ...inService.map((l) => `+  ${l}`),
      "+}",
    ].join("\n");

  it("passes a body moved whole, the router calling it with its parameter", () => {
    expect(
      notAMove(
        numstat,
        diff({
          params: "ctx",
          replacement: "(ctx) => computeFoo(ctx)",
          signature: "export async function computeFoo(ctx: Context) {",
          inService: moved.map((l) => l.replace("input.year", "ctx.year")),
        }).replace(
          "await load(ctx.db, input.year);\n-",
          "await load(ctx.db, ctx.year);\n-",
        ),
      ),
    ).toBeUndefined();
  });

  it("passes a body moved whole, the router passing on destructured { ctx, input }", () => {
    expect(notAMove(numstat, diff())).toBeUndefined();
    // Prettier may break the call over lines.
    expect(
      notAMove(
        numstat,
        diff({
          replacement: [
            "    .query(({ ctx, input }) =>",
            "      computeFoo(ctx, input),",
            "    ),",
          ],
        }),
      ),
    ).toBeUndefined();
  });

  it("passes a body whose string holds the word this, and fails one that reads this", () => {
    const withLine = (line: string) =>
      diff({ inService: [line, ...moved] }).replace(
        "-      const rows",
        `-      ${line}\n-      const rows`,
      );
    expect(
      notAMove(numstat, withLine('log("near this age");')),
    ).toBeUndefined();
    expect(notAMove(numstat, withLine("log(this.year);"))).toMatch(
      /changed line\(s\)|not whole top-level statements/,
    );
  });

  it("passes a body whose returned expression loses prettier's parentheses, and fails one that changes them", () => {
    const withReturn = (old: string[], now: string) =>
      diff({ inService: [...moved.slice(0, 2), now] }).replace(
        "-      return { rows, total };",
        old.map((l) => `-      ${l}`).join("\n"),
      );
    const wrapped = ["return (", "  rows.length > 0 && total > 0", ");"];
    expect(
      notAMove(
        numstat,
        withReturn(wrapped, "return rows.length > 0 && total > 0;"),
      ),
    ).toBeUndefined();
    expect(
      notAMove(
        numstat,
        withReturn(
          ["return (rows.length + 1) * total;"],
          "return rows.length + 1 * total;",
        ),
      ),
    ).toMatch(/changed line\(s\)|not whole top-level statements/);
  });

  it("fails a body with one statement changed", () => {
    expect(
      notAMove(
        numstat,
        diff({ inService: moved.map((l) => l.replace(", 0)", ", 1)")) }),
      ),
    ).toMatch(/changed line\(s\)|not whole top-level statements/);
  });

  it("fails a body with one statement dropped", () => {
    expect(
      notAMove(numstat, diff({ inService: [moved[0]!, moved[2]!] })),
    ).toMatch(/changed line\(s\)|not whole top-level statements/);
  });

  it("fails a body moved partially", () => {
    const partial = [
      "diff --git a/src/server/routers/foo.ts b/src/server/routers/foo.ts",
      "--- a/src/server/routers/foo.ts",
      "+++ b/src/server/routers/foo.ts",
      "@@ -1,9 +1,6 @@",
      " export const fooRouter = createTRPCRouter({",
      "   foo: protectedProcedure.query(async ({ ctx, input }) => {",
      "-    const rows = await load(ctx.db, input.year);",
      "-    const total = rows.reduce((sum, row) => sum + row.amount, 0);",
      "+    const { rows, total } = await computeFoo(ctx, input);",
      "     return { rows, total };",
      "   }),",
      " });",
      "diff --git a/src/server/services/foo/summary.ts b/src/server/services/foo/summary.ts",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/src/server/services/foo/summary.ts",
      "@@ -0,0 +1,4 @@",
      "+export async function computeFoo(ctx: Context, input: Input) {",
      "+  const rows = await load(ctx.db, input.year);",
      "+  const total = rows.reduce((sum, row) => sum + row.amount, 0);",
      "+}",
    ].join("\n");
    expect(notAMove(numstat, partial)).toMatch(
      /changed line\(s\)|not whole top-level statements/,
    );
  });

  it("fails a replacement that does more than call", () => {
    const fails = (replacement: string[] | string) =>
      expect(notAMove(numstat, diff({ replacement }))).toMatch(
        /changed line\(s\)|not whole top-level statements/,
      );
    fails([
      "    .query(({ ctx, input }) => {",
      "      log(input);",
      "      return computeFoo(ctx, input);",
      "    }),",
    ]);
    fails([
      "    .query(async ({ ctx, input }) => {",
      "      await ready(ctx);",
      "      return computeFoo(ctx, input);",
      "    }),",
    ]);
    fails("async ({ ctx, input }) => computeFoo(ctx, await prepare(input))");
    // Arguments swapped against the function's parameters.
    fails("({ ctx, input }) => computeFoo(input, ctx)");
    // A bound name not passed on.
    fails("({ ctx, input }) => computeFoo(ctx)");
    // Its value thrown away.
    fails([
      "    .query(({ ctx, input }) => {",
      "      computeFoo(ctx, input);",
      "    }),",
    ]);
  });

  it("fails a destination function with an extra statement", () => {
    expect(
      notAMove(numstat, diff({ inService: [...moved, "log(total);"] })),
    ).toMatch(/changed line\(s\)|not whole top-level statements/);
    expect(
      notAMove(numstat, diff({ inService: ["log(input);", ...moved] })),
    ).toMatch(/changed line\(s\)|not whole top-level statements/);
  });
});
