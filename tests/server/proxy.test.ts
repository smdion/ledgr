/**
 * The proxy turns a page request without a session away to /login.
 * Only `next dev` (devBypass) and DEMO_ONLY skip sign-in, as everywhere else.
 * Every page response it passes on carries a Content Security Policy with a
 * fresh nonce, and hands that nonce to the render (Next reads it from the
 * request's policy header; the root layout reads `x-nonce`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { tryToParsePath } from "next/dist/lib/try-to-parse-path";
// next/server exports this class as a type only.
import { NextFetchEvent } from "next/dist/server/web/spec-extension/fetch-event";

type Authorized = (args: {
  auth: unknown;
  request: NextRequest;
}) => boolean | Response;
type Handler = (request: NextRequest) => Response | Promise<Response>;
const captured = vi.hoisted(() => ({
  authorized: null as Authorized | null,
  handlerCalls: 0,
}));
vi.mock("next-auth", () => ({
  default: (config: { callbacks?: { authorized?: Authorized } }) => {
    captured.authorized = config.callbacks?.authorized ?? null;
    // The handler form: the handler runs on every request this mock sees.
    // `authorized` is tested on its own; e2e auth-flow tests the real wrapper.
    return {
      auth: (handler: Handler) => (request: NextRequest) => {
        captured.handlerCalls += 1;
        return handler(request);
      },
    };
  },
}));
vi.mock("@/server/auth.config", () => ({
  authConfig: { providers: [], pages: { signIn: "/login" } },
  SIGN_IN_PAGE: "/login",
}));

const session = { user: { name: "A" }, expires: "2099-01-01T00:00:00Z" };
const pageRequest = (path: string) =>
  new NextRequest(new URL(path, "http://localhost:3000"));

async function loadProxy() {
  vi.resetModules();
  captured.authorized = null;
  captured.handlerCalls = 0;
  return import("@/proxy");
}

async function authorized() {
  await loadProxy();
  // Set by the mocked NextAuth while the module loads.
  const callback = captured.authorized as Authorized | null;
  if (!callback) throw new Error("no authorized callback");
  return callback;
}

type Proxy = Awaited<ReturnType<typeof loadProxy>>["proxy"];

async function call(proxy: Proxy, path: string): Promise<Response> {
  const request = pageRequest(path);
  const event = new NextFetchEvent({ request, page: path, context: undefined });
  const response = await proxy(request, event);
  if (!(response instanceof Response)) throw new Error("no response");
  return response;
}

async function respond(path: string): Promise<Response> {
  const { proxy } = await loadProxy();
  return call(proxy, path);
}

function scriptSources(policy: string | null): string[] {
  const directive = (policy ?? "")
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith("script-src "));
  if (!directive) throw new Error(`no script-src in: ${policy}`);
  return directive.split(/\s+/).slice(1);
}

function nonceOf(policy: string | null): string {
  const source = scriptSources(policy).find((s) => s.startsWith("'nonce-"));
  if (!source) throw new Error(`no nonce in: ${policy}`);
  return source.slice("'nonce-".length, -1);
}

beforeEach(() => vi.stubEnv("NODE_ENV", "production"));
afterEach(() => vi.unstubAllEnvs());

describe("proxy: authorized", () => {
  it("sends a request with no session to the sign-in page", async () => {
    const request = pageRequest("/paycheck?x=1");
    const answer = (await authorized())({ auth: null, request });
    if (!(answer instanceof Response)) throw new Error("not a redirect");
    const location = new URL(answer.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("callbackUrl")).toBe(
      "http://localhost:3000/paycheck?x=1",
    );
  });

  it("lets a signed-in request through", async () => {
    const request = pageRequest("/");
    expect((await authorized())({ auth: session, request })).toBe(true);
  });

  it("lets every request through under next dev, as the layout does", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const request = pageRequest("/");
    expect((await authorized())({ auth: null, request })).toBe(true);
  });
});

describe("proxy: Content Security Policy", () => {
  it("sends a policy whose scripts need the page's nonce, not 'unsafe-inline'", async () => {
    const response = await respond("/");
    const policy = response.headers.get("content-security-policy");
    const sources = scriptSources(policy);
    expect(sources).toContain("'self'");
    expect(sources).not.toContain("'unsafe-inline'");
    expect(sources).not.toContain("'unsafe-eval'");
    expect(nonceOf(policy)).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });

  it("keeps inline styles allowed", async () => {
    const policy = (await respond("/")).headers.get("content-security-policy");
    expect(policy).toContain("style-src 'self' 'unsafe-inline'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
  });

  it("allows eval only under next dev", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const policy = (await respond("/")).headers.get("content-security-policy");
    expect(scriptSources(policy)).toContain("'unsafe-eval'");
  });

  it("hands the render the same nonce and policy", async () => {
    const response = await respond("/budget");
    const policy = response.headers.get("content-security-policy");
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(
      nonceOf(policy),
    );
    expect(
      response.headers.get("x-middleware-request-content-security-policy"),
    ).toBe(policy);
  });

  it("draws a new nonce for every request", async () => {
    const { proxy } = await loadProxy();
    const nonces = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const response = await call(proxy, "/");
      nonces.add(nonceOf(response.headers.get("content-security-policy")));
    }
    expect(nonces.size).toBe(5);
  });

  it("covers the sign-in page without asking for a session", async () => {
    const response = await respond("/login");
    expect(captured.handlerCalls).toBe(0);
    nonceOf(response.headers.get("content-security-policy"));
  });

  it("covers a DEMO_ONLY server's pages without asking for a session", async () => {
    vi.stubEnv("DEMO_ONLY", "true");
    const response = await respond("/");
    expect(captured.handlerCalls).toBe(0);
    nonceOf(response.headers.get("content-security-policy"));
  });
});

describe("proxy: matcher", () => {
  // Compiled as Next compiles a matcher's source (path-to-regexp).
  async function matches() {
    const { config } = await loadProxy();
    const [pattern] = config.matcher;
    const { regexStr } = tryToParsePath(pattern ?? "");
    if (!regexStr) throw new Error(`matcher does not parse: ${pattern}`);
    return (path: string) => new RegExp(regexStr).test(path);
  }

  it("runs on every page, the sign-in page included", async () => {
    const match = await matches();
    for (const path of ["/", "/paycheck", "/demo", "/login", "/no-such-page"])
      expect(match(path)).toBe(true);
  });

  it("leaves the API and static files alone", async () => {
    const match = await matches();
    for (const path of [
      "/api/trpc/x",
      "/api/versions/import",
      "/icon.svg",
      "/favicon.ico",
      "/_next/static/chunk.js",
      "/_next/image",
      "/api",
      "/api/",
    ])
      expect(match(path)).toBe(false);
  });

  it("covers a path that only starts like an exclusion", async () => {
    const match = await matches();
    for (const path of [
      "/apix",
      "/api-docs",
      "/favicon.icox",
      "/faviconxico",
      "/icon.svgx",
      "/_next/staticx",
      "/_next/imagex",
    ])
      expect(match(path)).toBe(true);
  });
});

describe("next.config: the API's policy", () => {
  type HeaderRule = {
    source: string;
    headers: { key: string; value: string }[];
  };

  async function policyRules(): Promise<HeaderRule[]> {
    const { default: nextConfig } = await import("../../next.config.mjs");
    if (!nextConfig.headers) throw new Error("next.config sets no headers");
    const rules: HeaderRule[] = await nextConfig.headers();
    return rules.filter((r) =>
      r.headers.some((h) => h.key === "Content-Security-Policy"),
    );
  }

  it("sets a policy only on the API, so no page gets two", async () => {
    expect((await policyRules()).map((r) => r.source)).toEqual(["/api/:path*"]);
  });

  it("lets the API's responses run no script at all", async () => {
    const [rule] = await policyRules();
    const policy =
      rule?.headers.find((h) => h.key === "Content-Security-Policy")?.value ??
      "";
    expect(policy).toContain("default-src 'none'");
    expect(policy).not.toContain("script-src");
    expect(policy).toContain("frame-ancestors 'none'");
  });
});
