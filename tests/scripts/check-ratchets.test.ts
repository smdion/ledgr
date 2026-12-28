import { describe, expect, it } from "vitest";
import { unsignedBaselines } from "../../scripts/check-ratchets";
import { claimsIn, excuse, readRaise } from "../../scripts/ratchets/raise";
import type { Rise } from "../../scripts/ratchets/rise";
import { coverageRises, listRises } from "../../scripts/ratchets/code-limits";
import {
  AXE_FILE,
  SUPPRESSION_FILES,
  registerRises,
  suppressionRises,
} from "../../scripts/ratchets/counts";
import {
  attributeMoves,
  groupsOf,
  parseDiff,
  type FileDiff,
} from "../../scripts/ratchets/moves";
import { lines } from "./check-ratchets-helpers";

const diffs = (entries: Record<string, Partial<FileDiff>>) =>
  new Map(
    Object.entries(entries).map(([f, d]) => [
      f,
      { added: d.added ?? [], deleted: d.deleted ?? [] },
    ]),
  );
const alone = (f: string) => f;
const texts = (rises: { text: string }[]) => rises.map((r) => r.text);

describe("parseDiff", () => {
  it("reads added and deleted lines per file, a deleted '-- ' line included", () => {
    const parsed = parseDiff(
      [
        "diff --git a/a.ts b/a.ts",
        "--- a/a.ts",
        "+++ b/a.ts",
        "@@ -1 +1 @@",
        "--- a SQL comment",
        "+new line",
        "diff --git a/b.ts b/b.ts",
        "new file mode 100644",
        "--- /dev/null",
        "+++ b/b.ts",
        "@@ -0,0 +1 @@",
        "+++ counted",
      ].join("\n"),
    );
    expect(parsed.get("a.ts")).toEqual({
      added: ["new line"],
      deleted: ["-- a SQL comment"],
    });
    expect(parsed.get("b.ts")).toEqual({ added: ["++ counted"], deleted: [] });
  });
});

describe("attributeMoves", () => {
  it("joins a moved file and each part of a split to the file they left", () => {
    const old = [...lines("a", 10), ...lines("b", 10)];
    const moves = attributeMoves(
      diffs({
        "src/old.ts": { deleted: old },
        "src/part-a.ts": { added: lines("a", 10) },
        "src/part-b.ts": { added: [...lines("b", 10), "import x from 'y';"] },
        "src/unrelated.ts": { added: lines("z", 10) },
      }),
    );
    expect(Object.fromEntries(moves)).toEqual({
      "src/part-a.ts": "src/old.ts",
      "src/part-b.ts": "src/old.ts",
    });
  });

  it("leaves a file joined to nothing when under half its lines left one file", () => {
    const moves = attributeMoves(
      diffs({
        "src/old.ts": { deleted: lines("a", 4) },
        "src/new.ts": { added: [...lines("a", 4), ...lines("n", 5)] },
        "src/short.ts": { added: ["x = 1;", "}", "import a from 'b';"] },
      }),
    );
    expect(moves.size).toBe(0);
  });

  it("takes git's rename over the line match", () => {
    const moves = attributeMoves(
      diffs({ "src/a.ts": { deleted: ["x"] }, "src/b.ts": { added: ["x"] } }),
      new Map([["src/b.ts", "src/a.ts"]]),
    );
    expect(moves.get("src/b.ts")).toBe("src/a.ts");
  });

  it("groups chained moves together", () => {
    const group = groupsOf(
      new Map([
        ["b", "a"],
        ["c", "b"],
      ]),
    );
    expect(new Set([group("a"), group("b"), group("c")]).size).toBe(1);
    expect(group("d")).toBe("d");
  });
});

describe("suppressionRises", () => {
  const split = groupsOf(new Map([["src/r/a.ts", "src/r.ts"]]));
  const base = { "src/r.ts": { "max-lines": { count: 3 } } };

  it("fails a count that rises, in a file or a new one", () => {
    expect(
      texts(
        suppressionRises(
          "s.json",
          base,
          { "src/r.ts": { "max-lines": { count: 4 } } },
          alone,
        ),
      ),
    ).toEqual(["max-lines in src/r.ts: 4, 3 at the base"]);
    expect(
      suppressionRises(
        "s.json",
        base,
        { ...base, "src/n.ts": { "no-x": { count: 1 } } },
        alone,
      ),
    ).toHaveLength(1);
  });

  it("passes counts handed out over the parts of a split, per rule", () => {
    const head = {
      "src/r.ts": { "max-lines": { count: 1 } },
      "src/r/a.ts": { "max-lines": { count: 2 } },
    };
    expect(suppressionRises("s.json", base, head, split)).toEqual([]);
    const more = {
      ...head,
      "src/r/a.ts": { "max-lines": { count: 2 }, "no-x": { count: 1 } },
    };
    expect(suppressionRises("s.json", base, more, split)).toHaveLength(1);
  });

  it("holds the axe baseline, a rise named by its page and rule", () => {
    expect(SUPPRESSION_FILES).toContain(AXE_FILE);
    const page = { "e2e-b/budget": { "heading-order": { count: 1 } } };
    expect(suppressionRises(AXE_FILE, page, page, alone)).toEqual([]);
    const rises = suppressionRises(
      AXE_FILE,
      page,
      { "e2e-b/budget": { "heading-order": { count: 2 } } },
      alone,
    );
    expect(texts(rises)).toEqual([
      "heading-order in e2e-b/budget: 2, 1 at the base",
    ]);
    const raise = (v: string) =>
      excuse(
        rises[0]!,
        `test: x\n\nWhy.\n\nRatchet-raise: ${AXE_FILE} — ${v}\n`,
      );
    expect(raise("e2e-b/budget heading-order +1, why")).toMatchObject({
      ok: true,
    });
    expect(raise("e2e-b/savings heading-order +1, why")).toMatchObject({
      ok: false,
    });
    expect(raise("e2e-b/budget label +1, why")).toMatchObject({ ok: false });
  });
});

describe("registerRises", () => {
  const base = {
    risk: { "TAX-01": "H", "TAX-02": "M" },
    highRiskWithoutIndependentTest: ["TAX-01"],
    exportsWithoutRow: ["src/lib/calculators/a.ts:foo"],
  };

  it("passes the same register, a moved export and a raised risk", () => {
    expect(registerRises(base, base)).toEqual([]);
    expect(
      registerRises(base, {
        risk: { "TAX-01": "H", "TAX-02": "H", "TAX-03": "L" },
        highRiskWithoutIndependentTest: [],
        exportsWithoutRow: ["src/lib/pure/a.ts:foo"],
      }),
    ).toEqual([]);
  });

  it("fails a lowered risk, a new high-risk row and a new export", () => {
    expect(
      texts(
        registerRises(base, {
          risk: { "TAX-01": "M", "TAX-02": "M" },
          highRiskWithoutIndependentTest: ["TAX-01", "TAX-02"],
          exportsWithoutRow: ["src/lib/calculators/a.ts:foo", "src/b.ts:bar"],
        }),
      ),
    ).toEqual([
      "TAX-01: risk H → M",
      "TAX-02: added to highRiskWithoutIndependentTest",
      "src/b.ts:bar: added to exportsWithoutRow",
    ]);
  });
});

describe("coverageRises", () => {
  const config = (t: string, exclude: string) =>
    `export default { test: { coverage: { exclude: [${exclude}], thresholds: { ${t} } } } };`;
  const base = config(`lines: 85, branches: 70`, `"src/a.ts"`);

  it("passes raised thresholds, new keys and a moved exclude", () => {
    expect(
      coverageRises(
        base,
        config(
          `lines: 90, branches: 70, "src/lib/pure/**": { lines: 95 }`,
          `"src/b.ts"`,
        ),
        new Map([["src/b.ts", "src/a.ts"]]),
      ),
    ).toEqual([]);
  });

  it("reads a path threshold under the folder it moved to", () => {
    const at = (glob: string, lines: number) =>
      config(`"${glob}": { lines: ${lines} }`, ``);
    const moves = new Map([["src/b/engine/x.ts", "src/a/engine/x.ts"]]);
    expect(
      coverageRises(
        at("src/a/engine/**", 90),
        at("src/b/engine/**", 90),
        moves,
      ),
    ).toEqual([]);
    expect(
      texts(
        coverageRises(
          at("src/a/engine/**", 90),
          at("src/b/engine/**", 85),
          moves,
        ),
      ),
    ).toEqual(["coverage threshold src/a/engine/**.lines: 90 → 85"]);
    expect(
      coverageRises(
        at("src/a/engine/**", 90),
        at("src/b/engine/**", 90),
        new Map(),
      ),
    ).toHaveLength(1);
  });

  it("fails a lowered or removed threshold and a new exclude", () => {
    expect(
      texts(
        coverageRises(
          base,
          config(`lines: 80`, `"src/a.ts", "src/c.ts"`),
          new Map(),
        ),
      ),
    ).toEqual([
      "coverage threshold lines: 85 → 80",
      "coverage threshold branches: 70 → removed",
      "coverage exclude added: src/c.ts",
    ]);
  });
});

describe("listRises", () => {
  const base = `
const EXEMPT: Record<string, string> = { "src/a.ts": "reason" };
const SITES_KNOWN: Record<string, { count: number; reason: string }> = (() => {
  const reason = "why";
  return { "src/r.ts": { count: 3, reason } };
})();
const BUILT_AT_LOAD = ["src/r.ts schemaA"];
const KNOWN_GAPS: Record<string, string[]> = { "*/x.list": ["unordered"] };
function findX() {
  return scan(/x/, "rule", { additionalExempt: new Set(["src/f.ts"]) });
}
`;
  const moves = new Map([
    ["src/r/a.ts", "src/r.ts"],
    ["src/r/b.ts", "src/r.ts"],
  ]);

  it("passes the same lists and entries whose file moved or split", () => {
    expect(listRises("v.ts", base, base, new Map())).toEqual([]);
    const moved = base
      .replace(
        `{ "src/r.ts": { count: 3, reason } }`,
        `{ "src/r/a.ts": { count: 2, reason }, "src/r/b.ts": { count: 1, reason } }`,
      )
      .replace(`["src/r.ts schemaA"]`, `["src/r/b.ts schemaA"]`);
    expect(listRises("v.ts", base, moved, moves)).toEqual([]);
  });

  it("fails every kind of growth", () => {
    const grown = base
      .replace(
        `"src/a.ts": "reason"`,
        `"src/a.ts": "reason", "src/n.ts": "new"`,
      )
      .replace(`count: 3`, `count: 4`)
      .replace(
        `["src/r.ts schemaA"]`,
        `["src/r.ts schemaA", "src/r.ts schemaB"]`,
      )
      .replace(`["unordered"]`, `["unordered", "money"]`)
      .replace(`new Set(["src/f.ts"])`, `new Set(["src/f.ts", "src/g.ts"])`);
    expect(texts(listRises("v.ts", base, grown, new Map()))).toEqual([
      "EXEMPT › src/n.ts: added",
      "BUILT_AT_LOAD › src/r.ts schemaB: added",
      "KNOWN_GAPS › */x.list › money: added",
      "findX.additionalExempt › src/g.ts: added",
      "SITES_KNOWN › src/r.ts: 3 → 4",
    ]);
  });
});

describe("unsignedBaselines", () => {
  const file = "tests/baseline/__baseline__/el-h1/paycheck.json";
  const commit = (line: string, files = [file]) => ({
    sha: "abcdef1234",
    message: `fix: x\n\nWhy.\n\n${line}`,
    files,
  });

  it("passes a file changed by a commit with a Figure-change line, or an older one's", () => {
    for (const line of [
      "Figure-change: one filer: $1 → $2, the cause",
      "Baseline-rerecord: __baseline__/** — owner-signed",
    ])
      expect(unsignedBaselines([file], [commit(line)])).toEqual([]);
  });

  it("reports a file no signed commit changes", () => {
    const signed = "Figure-change: one filer: $1 → $2, the cause";
    expect(unsignedBaselines([file], [commit("")])).toEqual([file]);
    expect(
      unsignedBaselines([file], [commit(""), commit(signed, ["src/a.ts"])]),
    ).toEqual([file]);
  });
});

describe("Ratchet-raise claims", () => {
  const claims = (text: string) =>
    claimsIn(text).map(({ path, n }) => ({ path, n }));

  it("reads the ratchet files before the dash, and nothing without a reason", () => {
    expect(readRaise("a.json, b.json — x.ts +1, why")?.files).toEqual([
      "a.json",
      "b.json",
    ]);
    expect(readRaise("c.json")).toBeUndefined();
  });

  it("pairs each path with its +N, the reason in parentheses left out", () => {
    expect(
      claims(
        "owner rule of 2026-11-05, import lines only: src/a.ts +43 (moved from src/b.ts, which drops 39; together +4)",
      ),
    ).toEqual([{ path: "src/a.ts", n: 43 }]);
    expect(
      claims(
        "src/a.ts split: parts plus what is left +11 (11 import lines added); src/b.ts: +1 import line",
      ),
    ).toEqual([
      { path: "src/a.ts", n: 11 },
      { path: "src/b.ts", n: 1 },
    ]);
  });

  it("gives an 'each +N' to the paths after it, until one has its own", () => {
    expect(
      claims(
        "+3 import lines each, one import that wraps: components/a.tsx (x); lib/b.ts (y); and +1 import line on server/c.ts",
      ),
    ).toEqual([
      { path: "components/a.tsx", n: 3 },
      { path: "lib/b.ts", n: 3 },
      { path: "server/c.ts", n: 1 },
    ]);
  });

  it("reads `<name> <a> → <b>` as +(b − a)", () => {
    expect(claims("milestones 282 → 284, brokerage 240 → 242 KB")).toEqual([
      { path: undefined, n: 2 },
      { path: undefined, n: 2 },
      { path: undefined, n: undefined },
    ]);
    expect(claims("src/a.ts 870 -> 872")).toEqual([{ path: "src/a.ts", n: 2 }]);
  });
});

describe("excuse", () => {
  const counted = (paths: string[], by: number): Rise => ({
    file: "counts.json",
    id: paths.join(),
    text: "t",
    by,
    entry: { paths, names: [] },
  });
  const raise = (value: string, body = "Why.") =>
    `refactor: x\n\n${body}\n\nRatchet-raise: ${value}\n`;

  it("passes a trailer naming the entry with at least its rise", () => {
    const rise = counted(["src/server/x.ts"], 2);
    expect(
      excuse(rise, raise("counts.json — src/server/x.ts +2, why")),
    ).toMatchObject({ ok: true });
    expect(
      excuse(rise, raise("counts.json — server/x.ts: +3, why")),
    ).toMatchObject({ ok: true });
  });

  it("doesn't excuse one entry by a trailer for another", () => {
    const rise = counted(["src/server/x.ts"], 2);
    for (const value of [
      "counts.json — src/server/y.ts +5, why",
      "counts.json — x.ts +5, why",
      "others.json — src/server/x.ts +5, why",
      "counts.json — owner OK",
    ])
      expect(excuse(rise, raise(value))).toEqual({
        ok: false,
        why: "no Ratchet-raise trailer in this commit names the entry",
      });
  });

  it("fails a +N below the rise", () => {
    expect(
      excuse(counted(["src/x.ts"], 3), raise("counts.json — src/x.ts +2, why")),
    ).toEqual({
      ok: false,
      why: "its Ratchet-raise trailer gives +2, the entry rose +3",
    });
  });

  it("names a rule or an export by its word beside the path", () => {
    const rule: Rise = {
      ...counted(["src/x.tsx"], 1),
      entry: { paths: ["src/x.tsx"], names: [["no-raw-input"]] },
    };
    expect(
      excuse(rule, raise("counts.json — x.tsx no-raw-input: +1, why")),
    ).toMatchObject({ ok: true });
    expect(excuse(rule, raise("counts.json — x.tsx: +1, why"))).toMatchObject({
      ok: false,
    });
    const exp: Rise = {
      file: "scripts/calculation-register-baseline.json",
      id: "e",
      text: "t",
      entry: { paths: [], names: [["mapping.ts"], ["isPull"]] },
    };
    const reg = (v: string) =>
      excuse(exp, raise(`scripts/calculation-register-baseline.json — ${v}`));
    expect(reg("sync/mapping.ts:isPull joins the list")).toMatchObject({
      ok: true,
    });
    expect(reg("sync/mapping.ts:isPullOnly joins the list")).toMatchObject({
      ok: false,
    });
  });

  it("reads the body's `- <path> <a> -> <b>` list only when the trailer names no entry", () => {
    const rise = counted(["src/x.ts"], 2);
    const body = "Counts:\n- src/x.ts 870 -> 872 (+2)\n- src/y.ts 10 -> 11";
    expect(
      excuse(rise, raise("counts.json — the listed files", body)),
    ).toMatchObject({ ok: true });
    expect(
      excuse(rise, raise("counts.json — src/y.ts +1, why", body)),
    ).toMatchObject({ ok: false });
  });
});
