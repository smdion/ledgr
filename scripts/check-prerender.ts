/**
 * After `pnpm build`: fail if the build prerendered any page. Every page
 * renders per request: its scripts carry the request's Content Security
 * Policy nonce (src/proxy.ts), and the sign-in and dashboard pages depend on
 * the running server (its Authentik issuer, the signed-in user, the
 * database). A prerendered page would have no nonce, so the browser would
 * refuse its scripts. Only file routes (`/icon.svg`) and Next's
 * `/_global-error` can be prerendered.
 *
 * Usage: pnpm tsx scripts/check-prerender.ts
 */
import * as fs from "fs";
import { APP_DIR, pageFiles, routeOf } from "./page-routes";

const MANIFEST = ".next/prerender-manifest.json";

function fail(message: string): never {
  console.error(`::error::${message}`);
  process.exit(1);
}

if (!fs.existsSync(MANIFEST))
  fail(`${MANIFEST} not found: run this after \`pnpm build\`.`);

const manifest: unknown = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
const routes =
  manifest &&
  typeof manifest === "object" &&
  "routes" in manifest &&
  manifest.routes &&
  typeof manifest.routes === "object" &&
  "dynamicRoutes" in manifest
    ? Object.keys(manifest.routes)
    : null;
// Without both keys the format changed, and this check would pass by
// reading nothing.
if (!routes)
  fail(
    `${MANIFEST} has no "routes" and "dynamicRoutes"; its format changed, update this check.`,
  );

const pageRoutes = pageFiles(APP_DIR).map(routeOf);
if (pageRoutes.length === 0)
  fail(`No pages found under ${APP_DIR}; update this check.`);

/** A file route's last segment has an extension; a page's never does. */
const isFileRoute = (route: string) => /\.[a-z0-9]+$/i.test(route);
/** Next's page for a failed root layout: a client component with its own
 *  <html>, so it can't read the request. Its HTML shows; its button doesn't run. */
const GLOBAL_ERROR = "/_global-error";
const prerendered = routes.filter((r) => !isFileRoute(r) && r !== GLOBAL_ERROR);
if (prerendered.length > 0)
  fail(
    `Prerendered at build time, but every page must render per request: ${prerendered.join(", ")}. ` +
      "The root layout reads the request's nonce (headers()); a page that opts out of that renders without it.",
  );

console.log(
  `No prerendered page (${pageRoutes.length} pages and /_not-found; prerendered files: ${routes.join(", ") || "none"}).`,
);
