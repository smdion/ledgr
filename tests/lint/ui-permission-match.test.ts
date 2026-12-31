/**
 * A screen checks for an admin before it offers a save (RULES § Security
 * 1). For each `trpc.<path>.useMutation` in src/ whose procedure is an admin's
 * (from the router catalog), the same file, or a file up to 3 imports above
 * it, must call `isAdmin(`. A pair that matches nowhere is listed in
 * REVIEWED_MATCHES, with how it is checked instead.
 *
 * A save called through a destructured router (`const { savingsGoals } =
 * trpc.savings;`) is read too. Limit: a check above only shows that some
 * importer makes it, not that the check guards this control.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readRouterCatalog } from "../../scripts/gen-api-docs";

const ROOT = path.resolve(__dirname, "../..");
const SRC = path.join(ROOT, "src");
const IMPORT_LEVELS = 3;

/** `file`'s saves, each checked another way for `reason`. */
const reviewed = (file: string, reason: string, saves: string[]) =>
  Object.fromEntries(saves.map((save) => [`${file} ${save}`, reason]));

/** Pairs checked another way, each with its reason. */
const REVIEWED_MATCHES: Record<string, string> = {
  ...reviewed(
    "src/app/(dashboard)/brokerage/brokerage-sections.tsx",
    "type references only; the calls sit in use-brokerage-page.ts, which checks and passes canEdit props",
    ["performance.updateCostBasis", "brokerage.setContributionIncrease"],
  ),
  ...reviewed(
    "src/components/budget/api-category-picker.tsx",
    "opened only on canEdit from BudgetPageContext (isAdmin, budget-content.tsx)",
    ["budget.linkToApi", "budget.unlinkFromApi"],
  ),
  ...reviewed(
    "src/components/profiles/salary/salary-profile-edit-actions.ts",
    "canEdit from profiles-content.tsx: isAdmin",
    [
      "salaryProfile.update",
      "salaryProfile.patchEntry",
      "salaryProfile.removeEntry",
    ],
  ),
};

/** Whether a procedure type is an admin's; undefined for one this test doesn't know. */
function adminOnly(procType: string): boolean | undefined {
  if (procType === "protectedProcedure" || procType === "publicProcedure")
    return false;
  return /^admin\w*Procedure$/.test(procType) ? true : undefined;
}

const MUTATION = /\btrpc((?:\.\w+)+)\.useMutation\b/g;
/** `const { a, b } = trpc.<path>;`: names that stand for `trpc.<path>.<name>`. */
const ALIAS = /\bconst\s*\{([\w\s,]+)\}\s*=\s*trpc((?:\.\w+)*)\s*;/g;

/** The procedure paths a file's text saves through, its aliases read. */
function savesIn(text: string): string[] {
  const saves = [...text.matchAll(MUTATION)].map((m) => m[1]!.slice(1));
  for (const [, names, base] of text.matchAll(ALIAS))
    for (const name of names!.split(",").map((n) => n.trim()))
      for (const [, rest] of text.matchAll(
        new RegExp(`(?<![.\\w])${name}((?:\\.\\w+)+)\\.useMutation\\b`, "g"),
      ))
        saves.push(`${base!.slice(1)}${base ? "." : ""}${name}${rest}`);
  return saves;
}

const checksAdmin = (text: string) => /\bisAdmin\(/.test(text);

/** The src file an import names (`@/…` or relative), or undefined for a package. */
function resolveImport(
  from: string,
  spec: string,
  texts: Map<string, string>,
): string | undefined {
  const base = spec.startsWith("@/")
    ? `src/${spec.slice(2)}`
    : spec.startsWith(".")
      ? path.posix.join(path.posix.dirname(from), spec)
      : undefined;
  if (base === undefined) return undefined;
  return ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
    .map((ending) => base + ending)
    .find((file) => texts.has(file));
}

/** The files that import each src file. */
function importersOf(texts: Map<string, string>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [file, text] of texts)
    for (const [, spec] of text.matchAll(/from "([^"]+)"/g)) {
      const target = resolveImport(file, spec!, texts);
      if (target) out.set(target, [...(out.get(target) ?? []), file]);
    }
  return out;
}

/** Whether a file that imports `file`, up to IMPORT_LEVELS above, checks for an admin. */
function checkedAbove(
  file: string,
  texts: Map<string, string>,
  importers: Map<string, string[]>,
): boolean {
  const seen = new Set([file]);
  let frontier = [file];
  for (let level = 0; level < IMPORT_LEVELS; level++) {
    const next: string[] = [];
    for (const target of frontier)
      for (const other of importers.get(target) ?? [])
        if (!seen.has(other)) {
          seen.add(other);
          next.push(other);
          if (checksAdmin(texts.get(other)!)) return true;
        }
    frontier = next;
  }
  return false;
}

/** Every "<file> <procedure>" pair of an admin's save with no check found. */
function unmatchedPairs(
  texts: Map<string, string>,
  gates: Map<string, boolean | undefined>,
): Set<string> {
  const out = new Set<string>();
  const importers = importersOf(texts);
  for (const [file, text] of texts) {
    const saves = savesIn(text).filter((save) => gates.get(save) !== false);
    if (saves.length === 0 || checksAdmin(text)) continue;
    if (checkedAbove(file, texts, importers)) continue;
    for (const save of saves) out.add(`${file} ${save}`);
  }
  return out;
}

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (/\.tsx?$/.test(entry.name)) yield full;
  }
}

describe("each screen checks for an admin before a save", () => {
  const catalog = readRouterCatalog(path.join(SRC, "server/routers"));
  const mutations = catalog.filter((p) => p.kind === "mutation");
  const gates = new Map(mutations.map((p) => [p.path, adminOnly(p.procType)]));
  const texts = new Map(
    [...sourceFiles(SRC)].map((f) => [
      path.relative(ROOT, f),
      fs.readFileSync(f, "utf8"),
    ]),
  );
  const unmatched = unmatchedPairs(texts, gates);

  it("reads every mutation's gate from the router", () => {
    expect(mutations.length).toBeGreaterThan(200);
    expect(
      mutations
        .filter((p) => adminOnly(p.procType) === undefined)
        .map((p) => `${p.path} (${p.procType})`),
    ).toEqual([]);
  });

  it("finds a check for every save, or the pair is listed", () => {
    expect([...unmatched].filter((p) => !(p in REVIEWED_MATCHES))).toEqual([]);
  });

  it("lists only pairs that still exist and still match nowhere", () => {
    expect(
      Object.keys(REVIEWED_MATCHES).filter((pair) => !unmatched.has(pair)),
    ).toEqual([]);
  });

  it("flags a planted screen that calls a save without a check", () => {
    const planted = "src/components/planted/planted-save.tsx";
    const pair = `${planted} budget.createItem`;
    const save = "const p = trpc.budget.createItem.useMutation();";
    const withPlant = (extra: Record<string, string>) =>
      unmatchedPairs(new Map([...texts, ...Object.entries(extra)]), gates);

    expect(withPlant({ [planted]: save }).has(pair)).toBe(true);
    expect(withPlant({ [planted]: `${save}\nisAdmin(user);` }).has(pair)).toBe(
      false,
    );
    // A parent that checks clears it too.
    expect(
      withPlant({
        [planted]: save,
        "src/components/planted/planted-page.tsx": `import { X } from "./planted-save";\nisAdmin(user);`,
      }).has(pair),
    ).toBe(false);
  });

  it("reads a save called through a destructured router", () => {
    const planted = "src/components/planted/planted-alias.tsx";
    const save =
      "const { savingsGoals } = trpc.savings;\nconst m = savingsGoals.setEmergencyFund.useMutation();";
    expect(
      unmatchedPairs(new Map([...texts, [planted, save]]), gates).has(
        `${planted} savings.savingsGoals.setEmergencyFund`,
      ),
    ).toBe(true);
  });
});
