/**
 * A screen checks the permission its save needs (RULES § Permission &
 * Security Gates, rule 1). For each `trpc.<path>.useMutation` in src/, the
 * procedure's gate (from the router catalog) must be checked in the same
 * file, or in a file up to 3 imports above it: `hasPermission(…, "<gate>")`,
 * or `isAdmin(` for an admin gate. A pair that matches nowhere is listed:
 * REVIEWED_MATCHES when the check is made another way (each with its
 * reason), MISMATCH_KNOWN when it is a real mismatch the owner fixes later.
 *
 * A save called through a destructured router (`const { savingsGoals } =
 * trpc.savings;`) is read too. Limit: a gate checked above only shows that
 * some importer checks it, not that the check guards this control.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readRouterCatalog } from "../../scripts/gen-api-docs";
import { PERMISSIONS } from "../../src/lib/config/permissions";

const ROOT = path.resolve(__dirname, "../..");
const SRC = path.join(ROOT, "src");
const IMPORT_LEVELS = 3;

/** Real mismatches; a fix drops its line. */
const MISMATCH_KNOWN: Record<string, string> = {};

/** `file`'s saves, each checked another way for `reason`. */
const reviewed = (file: string, reason: string, saves: string[]) =>
  Object.fromEntries(saves.map((save) => [`${file} ${save}`, reason]));

const WIZARD =
  "the dashboard shows the setup wizard only to an admin, who holds every permission";

/** Pairs whose gate is checked another way, each with its reason. */
const REVIEWED_MATCHES: Record<string, string> = {
  ...reviewed(
    "src/app/(dashboard)/brokerage/brokerage-sections.tsx",
    "type references only; the calls sit in use-brokerage-page.ts, which checks brokerage and performance and passes canEdit props",
    ["performance.updateCostBasis", "brokerage.setContributionIncrease"],
  ),
  ...reviewed(
    "src/components/budget/api-category-picker.tsx",
    "opened only on canEdit from BudgetPageContext (budget, budget-content.tsx)",
    ["budget.linkToApi", "budget.unlinkFromApi"],
  ),
  ...reviewed(
    "src/components/contributions/use-contribution-accounts-mutations.ts",
    "contribution-accounts.tsx passes each handler only for an admin, who holds every permission",
    [
      "contributionProfile.setAccountActiveFields",
      "performance.performanceAccounts.update",
      "performance.performanceAccounts.create",
      "performance.performanceAccounts.delete",
    ],
  ),
  ...reviewed(
    "src/components/profiles/contribution/inline-sections.tsx",
    "canEdit from profiles-content.tsx: hasPermission(user, contributionProfile)",
    [
      "contributionProfile.setAccountActiveFields",
      "paycheck.deductions.create",
      "contributionProfile.setDeductionActiveFields",
    ],
  ),
  ...reviewed(
    "src/components/profiles/contribution/use-inline-editor.ts",
    "canEdit from profiles-content.tsx: hasPermission(user, contributionProfile)",
    [
      "paycheck.deductions.create",
      "paycheck.deductions.update",
      "contributionProfile.update",
      "contributionProfile.setAccountActiveFields",
      "contributionProfile.setDeductionActiveFields",
    ],
  ),
  ...reviewed(
    "src/components/profiles/contribution/use-new-profile-save.ts",
    "canEdit from profiles-content.tsx: hasPermission(user, contributionProfile)",
    ["contributionProfile.create"],
  ),
  ...reviewed(
    "src/components/profiles/salary/salary-profile-edit-actions.ts",
    "canEdit from profiles-content.tsx: hasPermission(user, contributionProfile)",
    [
      "salaryProfile.update",
      "salaryProfile.patchEntry",
      "salaryProfile.removeEntry",
    ],
  ),
  ...reviewed(
    "src/components/settings/integrations/use-integration-budget-mutations.ts",
    "Settings › Integrations returns early for a non-admin (integrations.tsx)",
    [
      "budget.linkToApi",
      "budget.unlinkFromApi",
      "budget.createItem",
      "budget.setSyncDirection",
    ],
  ),
  ...reviewed(
    "src/components/settings/integrations/use-integration-contribution-account-mutations.ts",
    "Settings › Integrations returns early for a non-admin (integrations.tsx)",
    ["budget.linkContributionAccount", "budget.unlinkContributionAccount"],
  ),
  ...reviewed(
    "src/components/settings/integrations/use-integration-savings-mutations.ts",
    "Settings › Integrations returns early for a non-admin (integrations.tsx)",
    [
      "savings.linkGoalToApi",
      "savings.unlinkGoalFromApi",
      "savings.linkReimbursementCategory",
      "savings.savingsGoals.create",
    ],
  ),
  ...reviewed(
    "src/components/settings/integrations-sec.tsx",
    "Settings › Integrations returns early for a non-admin (integrations.tsx)",
    ["sec.refreshNow"],
  ),
  ...reviewed(
    "src/components/settings/integrations-simplefin.tsx",
    "Settings › Integrations returns early for a non-admin (integrations.tsx)",
    ["simplefin.syncNow"],
  ),
  ...reviewed(
    "src/components/settings/integrations.tsx",
    "the tab returns early for a non-admin; an admin holds every permission",
    ["sync.syncAll"],
  ),
  ...reviewed("src/components/onboarding/onboarding-wizard.tsx", WIZARD, [
    "salaryProfile.patchEntry",
    "sync.syncAll",
  ]),
  ...reviewed("src/components/onboarding/wizard-navigation.ts", WIZARD, [
    "salaryProfile.patchEntry",
  ]),
  ...reviewed("src/components/onboarding/wizard-saves.ts", WIZARD, [
    "salaryProfile.patchEntry",
    "sync.syncAll",
  ]),
};

/** The gate a procedure type stands for; null for an ungated one. */
function gateOf(procType: string): string | null | undefined {
  if (procType === "protectedProcedure" || procType === "publicProcedure")
    return null;
  if (/^admin\w*Procedure$/.test(procType)) return "admin";
  const permission = procType.replace(/Procedure$/, "");
  return (PERMISSIONS as readonly string[]).includes(permission)
    ? permission
    : undefined;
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

/** The gates a file's text checks. */
function gatesIn(text: string): Set<string> {
  const gates = new Set(
    [...text.matchAll(/hasPermission\([^"]*"(\w+)"\)/g)].map((m) => m[1]!),
  );
  if (/\bisAdmin\(/.test(text)) gates.add("admin");
  return gates;
}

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

/** The gates checked in files that import `file`, up to IMPORT_LEVELS above. */
function gatesAbove(
  file: string,
  texts: Map<string, string>,
  importers: Map<string, string[]>,
): Set<string> {
  const out = new Set<string>();
  const seen = new Set([file]);
  let frontier = [file];
  for (let level = 0; level < IMPORT_LEVELS; level++) {
    const next: string[] = [];
    for (const target of frontier)
      for (const other of importers.get(target) ?? [])
        if (!seen.has(other)) {
          seen.add(other);
          next.push(other);
          for (const gate of gatesIn(texts.get(other)!)) out.add(gate);
        }
    frontier = next;
  }
  return out;
}

/** Every "<file> <procedure>" pair whose gate no check matches. */
function unmatchedPairs(
  texts: Map<string, string>,
  gates: Map<string, string | null | undefined>,
): Set<string> {
  const out = new Set<string>();
  const importers = importersOf(texts);
  for (const [file, text] of texts) {
    const saves = savesIn(text);
    if (saves.length === 0) continue;
    const own = gatesIn(text);
    let above: Set<string> | undefined;
    for (const save of saves) {
      const gate = gates.get(save);
      if (gate === null || own.has(gate ?? "")) continue;
      above ??= gatesAbove(file, texts, importers);
      if (gate !== undefined && above.has(gate)) continue;
      out.add(`${file} ${save}`);
    }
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

describe("each screen checks the gate of the save it calls", () => {
  const catalog = readRouterCatalog(path.join(SRC, "server/routers"));
  const mutations = catalog.filter((p) => p.kind === "mutation");
  const gates = new Map(mutations.map((p) => [p.path, gateOf(p.procType)]));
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
        .filter((p) => gateOf(p.procType) === undefined)
        .map((p) => `${p.path} (${p.procType})`),
    ).toEqual([]);
  });

  it("finds a check for every save, or the pair is listed", () => {
    expect(
      [...unmatched].filter(
        (pair) => !(pair in REVIEWED_MATCHES) && !(pair in MISMATCH_KNOWN),
      ),
    ).toEqual([]);
  });

  it("lists only pairs that still exist and still match nowhere", () => {
    expect(
      [...Object.keys(REVIEWED_MATCHES), ...Object.keys(MISMATCH_KNOWN)].filter(
        (pair) => !unmatched.has(pair),
      ),
    ).toEqual([]);
  });

  it("lists no pair as both reviewed and known", () => {
    expect(
      Object.keys(MISMATCH_KNOWN).filter((pair) => pair in REVIEWED_MATCHES),
    ).toEqual([]);
  });

  it("flags a planted screen that calls an admin save without a check", () => {
    const planted = "src/components/planted/planted-save.tsx";
    const save =
      "const m = trpc.assets.updateAsset.useMutation();\nconst p = trpc.budget.createItem.useMutation();";
    const withPlant = (extra: Record<string, string>) =>
      unmatchedPairs(new Map([...texts, ...Object.entries(extra)]), gates);

    // No check anywhere: both saves are flagged.
    expect([...withPlant({ [planted]: save })]).toEqual(
      expect.arrayContaining([
        `${planted} assets.updateAsset`,
        `${planted} budget.createItem`,
      ]),
    );
    // A permission check doesn't clear an admin save, and an admin check
    // doesn't clear a permission save.
    const wrong = withPlant({
      [planted]: `${save}\nhasPermission(user, "budget");`,
    });
    expect(wrong.has(`${planted} assets.updateAsset`)).toBe(true);
    expect(wrong.has(`${planted} budget.createItem`)).toBe(false);
    const adminOnly = withPlant({ [planted]: `${save}\nisAdmin(user);` });
    expect(adminOnly.has(`${planted} assets.updateAsset`)).toBe(false);
    expect(adminOnly.has(`${planted} budget.createItem`)).toBe(true);
    // A parent that checks both gates clears both.
    const parent = withPlant({
      [planted]: save,
      "src/components/planted/planted-page.tsx": `import { X } from "./planted-save";\nisAdmin(user); hasPermission(user, "budget");`,
    });
    expect(parent.has(`${planted} assets.updateAsset`)).toBe(false);
    expect(parent.has(`${planted} budget.createItem`)).toBe(false);
  });

  it("reads a save called through a destructured router", () => {
    const planted = "src/components/planted/planted-alias.tsx";
    const save =
      "const { savingsGoals } = trpc.savings;\nconst m = savingsGoals.setEmergencyFund.useMutation();";
    const unmatched = (text: string) =>
      unmatchedPairs(new Map([...texts, [planted, text]]), gates);

    expect(
      unmatched(save).has(`${planted} savings.savingsGoals.setEmergencyFund`),
    ).toBe(true);
    expect(
      unmatched(`${save}\nhasPermission(user, "savings");`).has(
        `${planted} savings.savingsGoals.setEmergencyFund`,
      ),
    ).toBe(false);
  });
});
