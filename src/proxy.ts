import {
  NextResponse,
  type NextFetchEvent,
  type NextRequest,
} from "next/server";
import NextAuth, { type NextAuthRequest } from "next-auth";
import { authConfig, SIGN_IN_PAGE } from "@/server/auth.config";
import { devBypass } from "@/server/auth-mode";

const isDemoOnly = process.env.DEMO_ONLY === "true";

/** A page's policy: a script runs only from this server or with the
 *  request's nonce. Inline styles stay allowed (charts and layout set them). */
function pagePolicy(nonce: string): string {
  // React's dev build reads server error stacks back with eval.
  const allowEval =
    process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${allowEval}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");
}

/** Passes the request on under a fresh nonce. Next reads the nonce from the
 *  request's policy header and stamps its own scripts with it; the root
 *  layout reads `x-nonce` for its theme script. */
function withPagePolicy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(
    crypto.getRandomValues(new Uint8Array(16)),
  ).toString("base64");
  const policy = pagePolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

// The edge-compatible auth config (no DB imports). A page request without a
// session goes to the sign-in page; the dashboard layout, tRPC and the API
// routes still check the session with the full config (auth.ts).
const { auth } = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    // Only `next dev` skips sign-in (auth-mode.ts), as the layout does.
    // With a handler, NextAuth runs it unless this returns a Response:
    // `false` would not block, so a refusal returns the redirect.
    authorized: ({ auth: session, request }) => {
      if (devBypass() !== null || !!session?.user) return true;
      const signIn = request.nextUrl.clone();
      signIn.pathname = SIGN_IN_PAGE;
      signIn.search = "";
      signIn.searchParams.set("callbackUrl", request.nextUrl.href);
      return NextResponse.redirect(signIn);
    },
  },
});

// Typed with the event, so NextAuth's proxy form (not its route form) applies.
const signedIn = auth((request: NextAuthRequest, _event: NextFetchEvent) =>
  withPagePolicy(request),
);

// In demo-only mode, and on the sign-in page, no session is asked for.
export function proxy(request: NextRequest, event: NextFetchEvent) {
  if (isDemoOnly || request.nextUrl.pathname === SIGN_IN_PAGE)
    return withPagePolicy(request);
  return signedIn(request, event);
}

export const config = {
  // Every page. Not the API (a proxy buffers request bodies, which would cut
  // an import's upload) nor the static files a page loads. Each exclusion
  // is a whole path segment or file, so `/apix` still gets the policy.
  matcher: [
    "/((?!(?:api|_next/static|_next/image)(?:/|$)|(?:favicon\\.ico|icon\\.svg)$).*)",
  ],
};
