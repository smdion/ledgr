/**
 * check-commit's notAMove on a stage cut from a long function, run on real
 * git diffs: statements move in order into a stage, and the call left in
 * their place passes exactly the names the stage reads and returns.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  notAMove,
  parseNumstat,
  structuralMoves,
} from "../../scripts/check-commit";
import { initGitRepo } from "../helpers/git-repo";

describe("notAMove: a stage cut from a long function (owner v0.10.3 Q1)", () => {
  let dir: string;
  let cases = 0;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  const write = (files: Record<string, string[]>) => {
    for (const [file, lines] of Object.entries(files)) {
      const full = path.join(dir, file);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, `${lines.join("\n")}\n`);
    }
  };
  /** The staged change from `base` (committed alone) to `after`. */
  const change = (
    base: Record<string, string[]>,
    after: Record<string, string[]>,
  ) => {
    cases += 1;
    git("checkout", "-q", "-f", "--orphan", `case-${cases}`);
    git("read-tree", "--empty");
    git("clean", "-qfdx");
    write(base);
    git("add", "-A");
    git("commit", "-q", "-m", "base");
    write(after);
    git("add", "-A");
    return [
      parseNumstat(git("diff", "--cached", "-M", "--numstat")),
      git("diff", "--cached", "-M", "-U1000000"),
    ] as const;
  };
  const cut = (
    base: Record<string, string[]>,
    after: Record<string, string[]>,
  ) => notAMove(...change(base, after));
  const REFUSED = /changed line\(s\)|not whole top-level statements/;

  const YEAR = "src/lib/pure/engine/year.ts";
  const STAGE = "src/lib/pure/engine/stages/rmd.ts";
  /** The statements the stage takes, as they read in the year function. */
  const rmdRun = [
    "let total = 0;",
    "const byPerson: number[] = [];",
    "for (const person of people) {",
    "  const amount = computeRmd(balances.of(person), ageInYear(person, year));",
    "  if (amount > 0) {",
    "    byPerson.push(amount);",
    "    total += amount;",
    "  }",
    "}",
    "const rmd = roundToCents(total);",
  ];
  const indent = (lines: string[], by = "  ") => lines.map((l) => by + l);
  const yearFile = (body: string[], imports: string[]) => [
    ...imports,
    'import type { Context, Result } from "./types";',
    "",
    "export function runYear(ctx: Context, year: number): Result {",
    "  const { people, balances } = ctx;",
    "  const start = balances.total;",
    "  // The year's RMD, per person.",
    ...indent(body),
    "  // What is left.",
    "  const left = start - rmd;",
    // The stage's own `amount` (in its loop) is another binding.
    "  const amount = left / 2;",
    "  return { rmd, byPerson, left, amount };",
    "}",
  ];
  const RULES =
    'import { ageInYear, computeRmd, roundToCents } from "./rules";';
  const base = { [YEAR]: yearFile(rmdRun, [RULES]) };
  const stageFile = ({
    run = rmdRun,
    params = [
      'people: Context["people"],',
      'balances: Context["balances"],',
      "year: number,",
    ],
    ret = ["", "return { rmd, byPerson };"],
  }: { run?: string[]; params?: string[]; ret?: string[] } = {}) => [
    'import { ageInYear, computeRmd, roundToCents } from "../rules";',
    'import type { Context } from "../types";',
    "",
    "/** The year's RMD, per person. */",
    "export function rmdStage(",
    ...indent(params),
    ") {",
    ...indent(run),
    ...indent(ret).map((l) => (l.trim() === "" ? "" : l)),
    "}",
  ];
  const STAGE_IMPORT = 'import { rmdStage } from "./stages/rmd";';
  const after = (
    call = "const { rmd, byPerson } = rmdStage(people, balances, year);",
    stage = stageFile(),
  ) => ({
    [YEAR]: yearFile([call], [STAGE_IMPORT]),
    [STAGE]: stage,
  });

  beforeAll(() => {
    dir = initGitRepo("ledgr-stage-cut-");
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("passes statements moved in order into a stage, called with a destructure of what it returns", () => {
    expect(cut(base, after())).toBeUndefined();
    const moves = structuralMoves(...change(base, after()));
    expect(moves.stages).toEqual([
      {
        from: YEAR,
        to: STAGE,
        start: { line: 3, character: 0 },
        name: "rmdStage",
        // The call; the signature (5 lines), the blank line, return and `}`.
        wrapper: { old: 1, new: 8 },
        body: { old: rmdRun.length, new: rmdRun.length },
        bodyCode: { old: rmdRun.length, new: rmdRun.length },
        statements: 4,
        returned: ["rmd", "byPerson"],
      },
    ]);
    expect(moves.bodies).toEqual([]);
  });

  it("passes a stage that returns nothing, called as a statement", () => {
    const logged = [
      'import { record } from "./log";',
      "",
      "export function runYear(ctx: Context, year: number): number {",
      "  const total = ctx.total * 2;",
      ...indent(["record(ctx.log, year, total);", "ctx.seen.add(year);"]),
      "  return total;",
      "}",
    ];
    const stage = [
      'import { record } from "../log";',
      "",
      "export function logStage(ctx: Context, year: number, total: number) {",
      "  record(ctx.log, year, total);",
      "  ctx.seen.add(year);",
      "}",
    ];
    expect(
      cut(
        { [YEAR]: logged },
        {
          [YEAR]: [
            'import { logStage } from "./stages/log";',
            ...logged.slice(1, 4),
            "  logStage(ctx, year, total);",
            ...logged.slice(6),
          ],
          "src/lib/pure/engine/stages/log.ts": stage,
        },
      ),
    ).toBeUndefined();
  });

  it("fails a statement reordered on the way", () => {
    const run = [rmdRun[1]!, rmdRun[0]!, ...rmdRun.slice(2)];
    expect(cut(base, after(undefined, stageFile({ run })))).toMatch(REFUSED);
  });

  it("fails a line edited on the way, or a variable renamed", () => {
    const edited = rmdRun.map((l) => l.replace("+= amount", "+= amount * 2"));
    expect(cut(base, after(undefined, stageFile({ run: edited })))).toMatch(
      REFUSED,
    );
    const renamed = rmdRun.map((l) => l.replace(/\btotal\b/g, "sum"));
    expect(cut(base, after(undefined, stageFile({ run: renamed })))).toMatch(
      REFUSED,
    );
  });

  it("fails a new branch in the stage", () => {
    const branched = [
      "if (people.length === 0) total = -1;",
      ...rmdRun.slice(1),
    ];
    expect(
      cut(
        base,
        after(undefined, stageFile({ run: [rmdRun[0]!, ...branched] })),
      ),
    ).toMatch(REFUSED);
    // A new branch at the call.
    expect(
      cut(base, {
        ...after(),
        [YEAR]: yearFile(
          [
            "if (year < 0) throw new Error();",
            "const { rmd, byPerson } = rmdStage(people, balances, year);",
          ],
          [STAGE_IMPORT],
        ),
      }),
    ).toMatch(REFUSED);
  });

  it("fails a stage that leaves out a name the rest reads, or reads one it isn't passed", () => {
    expect(
      cut(
        base,
        after(
          "const { rmd } = rmdStage(people, balances, year);",
          stageFile({ ret: ["", "return { rmd };"] }),
        ),
      ),
    ).toMatch(REFUSED);
    expect(
      cut(
        base,
        after(
          "const { rmd, byPerson } = rmdStage(people, balances);",
          stageFile({
            params: [
              'people: Context["people"],',
              'balances: Context["balances"],',
            ],
          }),
        ),
      ),
    ).toMatch(REFUSED);
  });

  it("fails a call that does more than call, or passes another name", () => {
    expect(
      cut(
        base,
        after(
          "const { rmd, byPerson } = rmdStage(people, balances, year + 1);",
        ),
      ),
    ).toMatch(REFUSED);
    expect(
      cut(
        base,
        after(
          "const { rmd, byPerson } = rmdStage(people, ctx.balances, year);",
        ),
      ),
    ).toMatch(REFUSED);
    expect(
      cut(
        base,
        after(
          "const { rmd, byPerson: rmdByPerson } = rmdStage(people, balances, year);",
        ),
      ),
    ).toMatch(REFUSED);
  });

  /** A function whose middle statements wrap, so its call shares lines
   *  with them (`  people,`, `);`), as prettier writes both. */
  const wrapped = (body: string[], extra: string[] = []) => [
    'import { sum } from "./lib";',
    "",
    "export function runYear(ctx: Context): number {",
    "  const { people, balances } = ctx;",
    ...indent(body),
    "  return total + rest;",
    "}",
    ...extra,
  ];
  const wrappedRun = [
    "const total = sum(",
    "  people,",
    "  balances,",
    ");",
    "const rest = sum(",
    "  balances,",
    "  people,",
    ");",
  ];
  const wrappedCall = [
    "const { total, rest } = totalStage(",
    "  people,",
    "  balances,",
    ");",
  ];
  const wrappedStage = (run = wrappedRun) => [
    "",
    "function totalStage(people: People, balances: Balances) {",
    ...indent(run),
    "",
    "  return { total, rest };",
    "}",
  ];

  it("passes a stage whose call shares lines with what it took (git matches them)", () => {
    expect(
      cut(
        { [YEAR]: wrapped(wrappedRun) },
        {
          [YEAR]: wrapped(wrappedCall).map((l) =>
            l.replace(
              '"./lib";',
              '"./lib";\nimport { totalStage } from "./stages/total";',
            ),
          ),
          "src/lib/pure/engine/stages/total.ts": [
            'import { sum } from "../lib";',
            ...wrappedStage().map((l) =>
              l.startsWith("function") ? `export ${l}` : l,
            ),
          ],
        },
      ),
    ).toBeUndefined();
  });

  it("passes a stage cut into a new function in the same file, and holds it to the same rules", () => {
    const base = { [YEAR]: wrapped(wrappedRun) };
    expect(
      cut(base, { [YEAR]: wrapped(wrappedCall, wrappedStage()) }),
    ).toBeUndefined();
    const moves = structuralMoves(
      ...change(base, { [YEAR]: wrapped(wrappedCall, wrappedStage()) }),
    );
    expect(moves.stages).toEqual([
      expect.objectContaining({ from: YEAR, to: YEAR, name: "totalStage" }),
    ]);
    // An edited line, a reordered statement, a new branch: no stage, so
    // nothing moved.
    const SAME_FILE_REFUSED = new RegExp(
      `${REFUSED.source}|no code moved between files`,
    );
    const edited = wrappedRun.map((l) =>
      l.replace("  balances,", "  balances!,"),
    );
    expect(
      cut(base, { [YEAR]: wrapped(wrappedCall, wrappedStage(edited)) }),
    ).toMatch(SAME_FILE_REFUSED);
    const reordered = [...wrappedRun.slice(4), ...wrappedRun.slice(0, 4)];
    expect(
      cut(base, { [YEAR]: wrapped(wrappedCall, wrappedStage(reordered)) }),
    ).toMatch(SAME_FILE_REFUSED);
    expect(
      cut(base, {
        [YEAR]: wrapped(
          wrappedCall,
          wrappedStage(["if (!people) return;", ...wrappedRun]),
        ),
      }),
    ).toMatch(SAME_FILE_REFUSED);
    // The old statements left in place beside the call.
    expect(
      cut(base, {
        [YEAR]: wrapped(
          [...wrappedRun.slice(0, 4), ...wrappedCall],
          wrappedStage(),
        ),
      }),
    ).toMatch(SAME_FILE_REFUSED);
  });

  it("fails a call left somewhere other than where the statements were", () => {
    const later = [
      'import { sum } from "./lib";',
      "",
      "export function runYear(ctx: Context): number {",
      "  const { people, balances } = ctx;",
      "  const seen = people.length;",
      ...indent(wrappedRun),
      "  return total + rest + seen;",
      "}",
    ];
    const moved = [
      'import { sum } from "./lib";',
      "",
      "export function runYear(ctx: Context): number {",
      "  const { people, balances } = ctx;",
      ...indent(wrappedCall),
      "  const seen = people.length;",
      "  return total + rest + seen;",
      "}",
      ...wrappedStage(),
    ];
    expect(cut({ [YEAR]: later }, { [YEAR]: moved })).toMatch(REFUSED);
  });

  /** A per-person callback, as computeContributionSummary's: `around` sits
   *  in the enclosing function, `body` in the callback. */
  const perPerson = (
    body: string[],
    around: string[] = [],
    extra: string[] = [],
  ) => [
    "export async function summary(ctx: Context) {",
    "  const { people } = ctx;",
    "  let rate = ctx.rate;",
    ...indent(around),
    "  const rows = await Promise.all(",
    "    people.map(async (person) => {",
    ...indent(body, "      "),
    "      const total = pay + match;",
    "      return { total };",
    "    }),",
    "  );",
    "  return rows;",
    "}",
    ...extra,
  ];
  const payRun = [
    "const pay = person.salary * rate;",
    "const match = Math.min(",
    "  pay,",
    "  person.cap,",
    ");",
  ];
  const payCall = [
    "const { pay, match } = payStage(",
    "  person,",
    "  rate,",
    ");",
  ];
  const payStage = (run = payRun, params = "person: Person, rate: number") => [
    "",
    `function payStage(${params}) {`,
    ...indent(run),
    "",
    "  return { pay, match };",
    "}",
  ];
  const CALLBACK_REFUSED = new RegExp(
    `${REFUSED.source}|no code moved between files`,
  );

  it("passes a stage cut from a callback passed to a call, the callback's own and captured names passed in (owner Q18)", () => {
    const base = { [YEAR]: perPerson(payRun) };
    const after = { [YEAR]: perPerson(payCall, [], payStage()) };
    expect(cut(base, after)).toBeUndefined();
    expect(structuralMoves(...change(base, after)).stages).toEqual([
      expect.objectContaining({ from: YEAR, to: YEAR, name: "payStage" }),
    ]);
  });

  it("fails a callback's stage that changes, or reads a captured name it isn't passed or that is reassigned", () => {
    const base = { [YEAR]: perPerson(payRun) };
    const fails = (after: string[], from = base) =>
      expect(cut(from, { [YEAR]: after })).toMatch(CALLBACK_REFUSED);
    // An edited line, a reordered statement, a new branch.
    fails(
      perPerson(
        payCall,
        [],
        payStage(payRun.map((l) => l.replace("* rate", "* rate * 2"))),
      ),
    );
    fails(perPerson(payCall, [], payStage([...payRun.slice(1), payRun[0]!])));
    fails(
      perPerson(
        payCall,
        [],
        payStage(["if (!person) throw new Error();", ...payRun]),
      ),
    );
    // A captured name not passed in.
    fails(
      perPerson(
        ["const { pay, match } = payStage(person);"],
        [],
        payStage(payRun, "person: Person"),
      ),
    );
    // A captured name the enclosing function reassigns: the stage would
    // read a copy taken when it is called.
    const reassigned = { [YEAR]: perPerson(payRun, ["if (!rate) rate = 1;"]) };
    fails(perPerson(payCall, ["if (!rate) rate = 1;"], payStage()), reassigned);
  });

  it("fails a callback's stage whose call moves out of the callback", () => {
    const base = { [YEAR]: perPerson(payRun) };
    const outside = [
      "export async function summary(ctx: Context) {",
      "  const { people } = ctx;",
      "  let rate = ctx.rate;",
      "  const person = people[0];",
      ...indent(payCall),
      "  const rows = await Promise.all(",
      "    people.map(async (person) => {",
      "      const total = pay + match;",
      "      return { total };",
      "    }),",
      "  );",
      "  return rows;",
      "}",
      ...payStage(),
    ];
    expect(cut(base, { [YEAR]: outside })).toMatch(CALLBACK_REFUSED);
  });

  describe("a moved comment reworded within RULES' three lines (owner v0.10.4 Q3)", () => {
    /** The run with a comment block above its loop. */
    const commented = (comment: string[]) => [
      rmdRun[0]!,
      rmdRun[1]!,
      ...comment,
      ...rmdRun.slice(2),
    ];
    const ONE = ["// Each person's RMD at their age this year."];
    const withComment = { [YEAR]: yearFile(commented(ONE), [RULES]) };
    const stageWith = (comment: string[]) =>
      after(undefined, stageFile({ run: commented(comment) }));
    const COMMENT_REFUSED = new RegExp(
      `${REFUSED.source}|comment of \\d+ lines|comment block\\(s\\) added`,
    );

    it("passes a comment inside the moved code kept, or reworded to three lines or fewer", () => {
      expect(cut(withComment, stageWith(ONE))).toBeUndefined();
      expect(
        cut(
          withComment,
          stageWith([
            "// The RMD each person owes this year,",
            "// at the age they reach in it.",
          ]),
        ),
      ).toBeUndefined();
    });

    it("fails a comment inside the moved code reworded past three lines, or added; one dropped passes", () => {
      const four = ["// One.", "// Two.", "// Three.", "// Four."];
      expect(cut(withComment, stageWith(four))).toMatch(COMMENT_REFUSED);
      expect(cut(base, stageWith(ONE))).toMatch(COMMENT_REFUSED);
      expect(cut(withComment, stageWith([]))).toBeUndefined();
    });

    it("fails a new doc comment past three lines, and a comment block outside the moved code that rewords nothing", () => {
      const longDoc = stageFile().map((l) =>
        l === "/** The year's RMD, per person. */"
          ? "/**\n * One.\n * Two.\n * Three.\n * Four.\n */"
          : l,
      );
      expect(cut(base, after(undefined, longDoc))).toMatch(
        /comment of 4 lines \(at most 3/,
      );
      // One new comment block for the one function it made: its doc
      // comment, or a note, not both.
      const documented = [
        "",
        "/** The total and the rest. */",
        ...wrappedStage().slice(1),
      ];
      const sameFile = { [YEAR]: wrapped(wrappedRun) };
      expect(
        cut(sameFile, { [YEAR]: wrapped(wrappedCall, documented) }),
      ).toBeUndefined();
      expect(
        cut(sameFile, {
          [YEAR]: wrapped(
            ["// A note the move adds.", ...wrappedCall],
            documented,
          ),
        }),
      ).toMatch(/1 comment block\(s\) added that reword none/);
      // The stage's own doc comment, three lines, passes.
      const threeDoc = stageFile().map((l) =>
        l === "/** The year's RMD, per person. */"
          ? "/**\n * One.\n * Two.\n * Three.\n */"
          : l,
      );
      expect(cut(base, after(undefined, threeDoc))).toBeUndefined();
    });
  });

  it("fails a stage that would write or capture a copy of the function's own variable", () => {
    const fn = (body: string[]) => [
      "export function runYear(ctx: Context, year: number): number {",
      "  let spent = ctx.spent;",
      ...indent(body),
      "  return spent;",
      "}",
    ];
    const stage = (params: string, body: string[], ret: string) => ({
      "src/lib/pure/engine/stages/spend.ts": [
        `export function spendStage(${params}) {`,
        ...indent(body),
        ...(ret ? [`  ${ret}`] : []),
        "}",
      ],
    });
    // It assigns `spent`, which the function reads after it.
    const assigns = ["spent += year;"];
    expect(
      cut(
        { [YEAR]: fn([...assigns, "ctx.log(spent);"]) },
        {
          [YEAR]: [
            'import { spendStage } from "./stages/spend";',
            "",
            ...fn(["spendStage(spent, year);", "ctx.log(spent);"]),
          ],
          ...stage("spent: number, year: number", assigns, ""),
        },
      ),
    ).toMatch(REFUSED);
    // A function it creates reads `spent`, which the function changes later.
    const captures = ["const read = () => spent;"];
    expect(
      cut(
        { [YEAR]: fn([...captures, "spent += year;", "ctx.log(read());"]) },
        {
          [YEAR]: [
            'import { spendStage } from "./stages/spend";',
            "",
            ...fn([
              "const { read } = spendStage(spent);",
              "spent += year;",
              "ctx.log(read());",
            ]),
          ],
          ...stage("spent: number", captures, "return { read };"),
        },
      ),
    ).toMatch(REFUSED);
    // It returns from the function.
    const returns = ["if (year < 0) return 0;"];
    expect(
      cut(
        { [YEAR]: fn([...returns, "ctx.log(spent);"]) },
        {
          [YEAR]: [
            'import { spendStage } from "./stages/spend";',
            "",
            ...fn(["spendStage(year);", "ctx.log(spent);"]),
          ],
          ...stage("year: number", returns, ""),
        },
      ),
    ).toMatch(REFUSED);
  });
});
