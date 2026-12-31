/**
 * Layer rules (target-architecture § 4.2), checked by `pnpm check:layers`
 * (scripts/check-layers.ts). Today's breaks are recorded in
 * .dependency-cruiser-known-violations.json, which may only shrink.
 *
 * LAYERS is the one manifest: each layer's paths, today's folders first,
 * then the target folders (which match nothing until they exist).
 */
import fs from "node:fs";
import path from "node:path";
import { cruise } from "dependency-cruiser";
import extractTSConfig from "dependency-cruiser/config-utl/extract-ts-config";

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `page.tsx` / `layout.tsx` files without "use client": the server pages. */
function serverPageFiles(dir = "src/app") {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.posix.join(dir, e.name);
    if (e.isDirectory()) return serverPageFiles(full);
    if (!/^(page|layout)\.tsx$/.test(e.name)) return [];
    const head = fs.readFileSync(full, "utf8").slice(0, 200);
    return /^\s*["']use client["']/.test(head) ? [] : [full];
  });
}

const SHAPE_FILES = "shapes/";

const LAYERS = {
  // demo/ is the demo households' data; generated/ holds build-made constants.
  foundation: "^src/lib/(config/|constants(\\.ts$|/)|utils/|demo/|generated/)",
  shapes: `^src/lib/db/${SHAPE_FILES}`,
  pure: "^src/lib/pure/",
  // The engine's public API is its index.ts, and types/index.ts for types.
  engine: "^src/lib/pure/engine/",
  infra: `^src/lib/(db/(?!${SHAPE_FILES})|http/|perf/|budget-api/|simplefin/|sec/|tiingo/|anthropic/|tax-data/|auth/|(crypto|crypto-envelope|logger|rate-limit|env|error-reporting|client-address)\\.ts$)`,
  data: "^src/server/data/",
  services: "^src/server/services/",
  routers: "^src/server/routers/",
  // Chat tools: queries through the person's caller, or the generated docs.
  // chat/ is the loop that asks the model and readings/ holds the pages'
  // answers it is given, both held to the tools' rules.
  tools: "^src/server/(tools|chat|readings)/",
  serverCore: "^src/server/(trpc|auth|auth\\.config|trpc-server)\\.ts$",
  // Request helpers below the server core: the environment, local admins and
  // whose data a request reads.
  serverAuth: "^src/server/(auth-mode|local-admin-login|data-source)\\.ts$",
  apiRoutes: "^src/app/api/",
  serverPages: serverPageFiles().map((f) => `^${escape(f)}$`),
  // Client components under app/ (every app file that isn't a server page
  // or an API route), components/, hooks, context and the tRPC client.
  ui: "^src/(components/|app/|lib/(hooks|context)/|lib/(trpc|privacy-text-guard)\\.ts$)",
  worker: "^src/workers/",
  scripts: "^(scripts/|db-migrate\\.ts$)",
};

/** The src/ modules db-migrate.ts imports: esbuild bundles them into the
 *  image's migrator, which runs with no src/, env or Next. */
const MIGRATOR_SRC =
  "^src/lib/(db/(migrate/(reference-reconcile-core|reference-return-rates|shipped-asset-class|demo-schema-marker|migration-converters|migration-record|converter-rows|converter-refusal|converter-writes|v0102-match-rate|v0102-match-value|v0106-retirement-people|v0106-budget-amounts|v0106-net-pay-snapshot|v0106-credentials|v0106-mapping-ids|v0106-joint-person-ids|v0106-cached-months|v0106-stored-json|v0106-salary-entries|v0106-active-fields|v0106-performance-category|v0106-retired-limits|v0106-after-tax-exempt|v0110-job-entries|v0111-roth-overlay|v0111-lump-sum-targets|v0112-retirement-one-source|v0112-retirement-raise-rate|converter-pg|v0112-bonus-year|v0112-retirement-budget|v0112-budget-changes|v0113-year-adjustment-budget|v0113-sqlite-json-quote|v0113-growth-model|v0113-retirement-person-values|v0113-drop-budget-overrides|v0113-one-active-budget-profile|v0113-filing-status|v0113-more-stocks-mix|v0113-asset-class-source|v0113-vanguard-returns|sql-row-counts|squashed-lines|v0113-drop-preset-tweaks|v0114-drops|v0114-property-tax-years|v0114-correlation-source|v0114-return-source|v0114-converters|v012-intl-history|v0113-fi-rate|v0113-published-mixes|shipped-built-in-mixes|frozen-shape|v0122-one-social-security-amount|v0124-figures-through|v0124-limited-account-scaling|v0126-portfolio-brokerage-only|v0128-(drops|unread-values|social-security-in-amount|link-directions|one-owner|history-rows|page-lifetimes|page-retirement|page-rows|performance-history|changes-by-profile|home|old-shapes|lump-sum-shape|whole-splits|unused-limits|basis-below-zero|held-values|held-match|held-rates|held-relocation|one-settings-row|active-profiles))|shapes/year-adjustment-budget-entry|backup/(version-tables|backup-file|auto-version-schedule)|env-file)|config/(enum-values|budget-apps|filing-status|published-mix|social-security|account-types|account-types\\.types|account-balance|display-labels/performance|app-setting-defaults|contribution-resolution-labels|contribution-settings-place|pay-periods|profile-tabs|push-skip-labels|relocation-reasons)|pure/tax/(rate-tables|stored-year|withholding-tables|tax-multiplier)|pure/investments/(performance-totals|performance-totals-input|annual-rollups|returns|return-capital)|pure/(budget/item-amount|contributions/(contribution-amount|row-pay)|household/profiles|retirement/(relocation-amounts|relocation\\.types|year-adjustment-budget|year-adjustment-gap)|savings/emergency-fund-mark|simulation/inflation-rate)|utils/(match-rate|calendar-date|date|math|clock|time-zone|stored-integer|numbers|assert-never|ceiling|cron)|constants|crypto-envelope)\\.ts$|^src/lib/db/migrate/v09-line-migrations\\.json$";

const L = LAYERS;
const ABOVE_FOUNDATION = `${L.shapes}|${L.pure}|${L.infra}|^src/server/|^src/components/|^src/app/`;
// Resolved npm paths (pnpm's `.pnpm/<pkg>@<v>/node_modules/<pkg>/` too).
const IO_PACKAGES =
  "node_modules/(drizzle-orm|better-sqlite3|postgres|pg|next|react|react-dom|server-only|@trpc/server|@trpc/client|@trpc/react-query)/";

/** Cruise options, shared by the layer check and the Zod reach below. */
const OPTIONS = {
  doNotFollow: { path: "node_modules" },
  exclude: {
    path: "^src/lib/db/sqlite/|schema-sqlite\\.ts$|monte-carlo-worker\\.js$",
  },
  // Type-only imports count: the UI ban covers `import type` from server.
  tsPreCompilationDeps: true,
  tsConfig: { fileName: "tsconfig.scripts.json" },
  enhancedResolveOptions: {
    exportsFields: ["exports"],
    conditionNames: ["import", "require", "node", "default", "types"],
    extensions: [".ts", ".tsx", ".js", ".mjs", ".cjs", ".json"],
  },
};

/** Imports that add nothing to a bundle: `import type`, `import("x").T`. */
const TYPE_LEVEL = ["type-only", "type-import"];

/**
 * The modules that judge a plan or turn a plan age into a year. A reading
 * (server/services/readings/) calls them; a surface words what it returns.
 */
const VERDICT_MODULES = [
  "src/lib/config/simulation-bar.ts",
  "src/lib/pure/advice/report/executive-summary.ts",
  "src/lib/pure/household/plan-age.ts",
  "src/lib/pure/retirement/coast-fire-headline.ts",
  "src/lib/pure/retirement/coast-fire-reading.ts",
  "src/lib/pure/retirement/coast-fire-sentence.ts",
  "src/lib/pure/retirement/nest-egg-display.ts",
  "src/lib/pure/retirement/nest-egg-reading.ts",
  "src/lib/pure/retirement/plan-outcome.ts",
  "src/lib/pure/retirement/plan-verdict-reading.ts",
  "src/lib/pure/simulation/success-rate.ts",
];
// A moved module must move here too, or the rule would stop covering it.
for (const file of VERDICT_MODULES)
  if (!fs.existsSync(file))
    throw new Error(`VERDICT_MODULES names a missing file: ${file}`);

// `reachable` rules follow type-only imports too, and every UI file reaches
// the whole server through lib/trpc.ts's `import type` of the router. So one
// cruise of src with the same options finds each value-import reach first.
const { output: SRC_GRAPH } = await cruise(
  ["src"],
  structuredClone(OPTIONS),
  {},
  {
    tsConfig: extractTSConfig(OPTIONS.tsConfig.fileName),
  },
);

/** The src modules whose value imports reach a resolved path `isTarget` names. */
function reachersOf(isTarget) {
  const isValue = (d) => !d.dependencyTypes.some((t) => TYPE_LEVEL.includes(t));
  const reaches = new Set();
  for (let grew = true; grew;) {
    grew = false;
    for (const m of SRC_GRAPH.modules) {
      if (reaches.has(m.source)) continue;
      const hit = m.dependencies.some(
        (d) => isValue(d) && (isTarget(d.resolved) || reaches.has(d.resolved)),
      );
      if (hit) reaches.add(m.source);
      grew ||= hit;
    }
  }
  return [...reaches].sort();
}
const exactly = (files) => files.map((s) => `^${escape(s)}$`);

/**
 * What a client module must not value-import: Zod itself, and every non-UI
 * src module whose value imports reach it.
 */
const ZOD_REACHERS = [
  "node_modules/zod/",
  ...exactly(
    reachersOf((p) => p.includes("node_modules/zod/")).filter(
      (s) => !new RegExp(LAYERS.ui).test(s),
    ),
  ),
].join("|");

/**
 * What a page or a chat tool must not value-import: a verdict module, and every
 * lib module (not UI) whose value imports reach one, so a wrapper or re-export
 * is the same break. UI files and tools are checked at their own imports.
 */
const VERDICT_REACHERS = exactly([
  ...VERDICT_MODULES,
  ...reachersOf((p) => VERDICT_MODULES.includes(p)).filter(
    (s) =>
      s.startsWith("src/lib/") &&
      !new RegExp(LAYERS.ui).test(s) &&
      !VERDICT_MODULES.includes(s),
  ),
]).join("|");

/** @type {import('dependency-cruiser').IConfiguration} */
const config = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "foundation-is-the-floor",
      severity: "error",
      from: { path: L.foundation },
      to: { path: ABOVE_FOUNDATION },
    },
    {
      name: "shapes-above-foundation-only",
      severity: "error",
      from: { path: L.shapes },
      to: {
        path: `${L.pure}|${L.infra}|^src/server/|^src/components/|^src/app/`,
      },
    },
    {
      name: "pure-has-no-io",
      severity: "error",
      from: { path: L.pure },
      to: {
        path: `${L.infra}|^src/server/|^src/components/|^src/app/|${IO_PACKAGES}`,
      },
    },
    {
      name: "engine-through-index",
      severity: "error",
      comment: "Resolved paths: relative imports count as much as @/ ones.",
      from: { path: "^src/", pathNot: L.engine },
      to: { path: L.engine, pathNot: `${L.engine}(types/)?index\\.ts$` },
    },
    {
      name: "infra-below-server",
      severity: "error",
      from: { path: L.infra },
      to: { path: "^src/server/|^src/components/|^src/app/" },
    },
    {
      name: "data-below-services",
      severity: "error",
      from: { path: L.data },
      to: { path: `${L.services}|${L.routers}|${L.serverCore}` },
    },
    {
      name: "services-below-routers",
      severity: "error",
      from: { path: L.services },
      to: { path: `${L.routers}|${L.serverCore}` },
    },
    {
      name: "server-files-in-a-layer",
      severity: "error",
      comment:
        "A src/server/ file outside every layer is checked by no direction rule (it could import routers): add its folder to LAYERS.",
      from: {
        path: "^src/server/",
        pathNot: [
          L.data,
          L.services,
          L.routers,
          L.tools,
          L.serverCore,
          L.serverAuth,
        ],
      },
      to: {},
    },
    {
      name: "tools-only-through-the-caller",
      severity: "error",
      comment:
        "A tool reads through the app router's caller, so the session, demo and permission checks run; never a router, data, service or the database directly.",
      from: { path: L.tools },
      to: {
        path: `${L.routers}|${L.data}|${L.services}|^src/lib/db/(?!${SHAPE_FILES})`,
        pathNot: "^src/server/routers/index\\.ts$",
      },
    },
    {
      name: "headlines-come-from-readings",
      severity: "error",
      comment:
        "A page or chat tool words a reading (server/services/readings/); it never picks an answer, judges a plan or dates an age itself. Type-only imports pass.",
      from: { path: `${L.ui}|${L.tools}` },
      to: { path: VERDICT_REACHERS, dependencyTypesNot: TYPE_LEVEL },
    },
    {
      name: "nothing-below-imports-tools",
      severity: "error",
      from: {
        path: [L.data, L.services, L.routers, L.serverCore, L.serverAuth],
      },
      to: { path: L.tools },
    },
    {
      name: "lib-files-in-a-layer",
      severity: "error",
      comment:
        "A src/lib/ file outside every layer is checked by no direction rule: add its folder to LAYERS.",
      from: {
        path: "^src/lib/",
        pathNot: [L.foundation, L.shapes, L.pure, L.infra, L.ui],
      },
      to: {},
    },
    {
      name: "server-auth-below-server",
      severity: "error",
      from: { path: L.serverAuth },
      to: { path: "^src/server/", pathNot: L.serverAuth },
    },
    {
      name: "no-router-to-router",
      severity: "error",
      from: {
        path: "^src/server/routers/([^/.]+)",
        pathNot: "^src/server/routers/index\\.ts$",
      },
      to: { path: L.routers, pathNot: "^src/server/routers/$1(/|\\.ts$)" },
    },
    {
      name: "shared-stays-in-group",
      severity: "error",
      from: { path: "^src/server/routers/([^/]+)/" },
      to: {
        path: "^src/server/routers/[^/]+/_shared\\.ts$",
        pathNot: "^src/server/routers/$1/_shared\\.ts$",
      },
    },
    {
      name: "api-routes-use-services",
      severity: "error",
      from: { path: L.apiRoutes },
      to: { path: L.routers, pathNot: "^src/server/routers/index\\.ts$" },
    },
    {
      name: "server-pages-prefetch-only",
      severity: "error",
      from: { path: L.serverPages },
      to: {
        path: `^src/server/|${L.infra}`,
        pathNot:
          "^src/server/((trpc-server|auth|data-source)\\.ts$|data/database-status\\.ts$)",
      },
    },
    {
      name: "ui-never-imports-server",
      severity: "error",
      comment: "Type-only too: the UI reads server types via RouterOutputs.",
      from: {
        path: L.ui,
        pathNot: [...L.serverPages, L.apiRoutes, "^src/lib/trpc\\.ts$"],
      },
      to: { path: `^src/server/|${L.data}` },
    },
    {
      name: "server-never-imports-ui",
      severity: "error",
      comment: "Type-only too: shared shapes live in lib/pure or lib/db.",
      from: { path: `^src/server/|${L.pure}` },
      to: { path: L.ui },
    },
    {
      name: "ui-never-runs-infra",
      severity: "error",
      comment: "lib/db and other infrastructure at runtime; types are allowed.",
      from: { path: L.ui, pathNot: [...L.serverPages, L.apiRoutes] },
      to: { path: L.infra, dependencyTypesNot: ["type-only"] },
    },
    {
      name: "ui-never-bundles-zod",
      severity: "error",
      comment:
        "A value import that reaches Zod puts it in the page's bundle (v0.10.1: +30 KB on Settings and Expenses); type-only imports add nothing. The target is where the import leaves the UI: Zod, or a non-UI module whose value imports reach it.",
      from: { path: L.ui, pathNot: [...L.serverPages, L.apiRoutes] },
      to: { path: ZOD_REACHERS, dependencyTypesNot: TYPE_LEVEL },
    },
    {
      name: "trpc-client-takes-the-router-type",
      severity: "error",
      comment: "lib/trpc.ts is the one UI file that names AppRouter.",
      from: { path: "^src/lib/trpc\\.ts$" },
      to: {
        path: "^src/server/",
        pathNot: "^src/server/routers/index\\.ts$",
      },
    },
    {
      name: "trpc-client-takes-the-router-type",
      severity: "error",
      from: { path: "^src/lib/trpc\\.ts$" },
      to: {
        path: "^src/server/routers/index\\.ts$",
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "worker-is-pure",
      severity: "error",
      from: { path: L.worker },
      to: { path: `^src/server/|${L.infra}|^src/components/` },
    },
    {
      name: "migrator-imports-listed-src",
      severity: "error",
      from: { path: "^db-migrate\\.ts$" },
      to: { path: "^src/", pathNot: MIGRATOR_SRC },
    },
    {
      name: "migrator-src-stays-standalone",
      severity: "error",
      from: { path: MIGRATOR_SRC },
      to: { dependencyTypesNot: ["core"], pathNot: MIGRATOR_SRC },
    },
    {
      name: "scripts-skip-server",
      severity: "error",
      comment:
        "The perf tools (scripts/perf/) reach the app router as a page does: the page timer replays procedures, the page-vitals seed writes a household.",
      from: { path: L.scripts, pathNot: "^scripts/perf/" },
      to: {
        path: "^src/server/",
        pathNot: "^src/server/readings/registry\\.ts$",
      },
    },
    {
      name: "readings-registry-stays-light",
      severity: "error",
      comment:
        "Scripts load the readings registry (check:readings, docs/FIGURES.md), so its value imports reach no router, service, data module or I/O; types pass.",
      from: { path: "^src/server/readings/" },
      to: {
        path: `^src/server/|${L.infra}`,
        pathNot: "^src/server/(readings/|tools/(privacy|figures)\\.ts$)",
        dependencyTypesNot: TYPE_LEVEL,
      },
    },
    {
      name: "ledgr-text-from-readings-only",
      severity: "error",
      comment:
        "Only the readings' envelope builder, mappers and meanings brand text as Ledgr's; everything else takes the LedgrText type.",
      from: { path: "^src/", pathNot: "^src/server/readings/" },
      to: {
        path: "^src/server/readings/ledgr-text\\.ts$",
        dependencyTypesNot: TYPE_LEVEL,
      },
    },
  ],
  options: OPTIONS,
};

export default config;
