/**
 * A long streamed query is never silent (src/server/trpc.ts's keep-alive): a proxy such as NGINX
 * closes a connection that sends nothing for 60 seconds, and a Simulation can take minutes. The
 * app's own client (`trpcLinks`) asks the way the pages do, and still reads the answer whole.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTRPCClient } from "@trpc/client";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { STREAM_PING_MS } from "@/lib/http/keep-alive";
import { trpcLinks } from "@/lib/trpc";
import type { AppRouter } from "@/server/routers";
import { createTRPCRouter, publicProcedure, type Context } from "@/server/trpc";

/** NGINX's `proxy_read_timeout` as it ships. */
const PROXY_LIMIT_MS = 60_000;

describe("a streamed query that takes minutes", () => {
  afterEach(() => vi.useRealTimers());

  it("sends something well inside a proxy's limit, and the client reads its answer", async () => {
    vi.useFakeTimers();
    let finish: (answer: { rate: number }) => void = () => {};
    const router = createTRPCRouter({
      projection: createTRPCRouter({
        computeStrategyComparison: publicProcedure.query(
          () => new Promise<{ rate: number }>((resolve) => (finish = resolve)),
        ),
      }),
    });
    const pieces: { at: number; text: string }[] = [];
    const start = Date.now();
    const seen = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        pieces.push({
          at: Date.now() - start,
          text: new TextDecoder().decode(chunk),
        });
        controller.enqueue(chunk);
      },
    });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const response = await fetchRequestHandler({
        endpoint: "/api/trpc",
        req: new Request(url, init),
        router,
        createContext: (): Context => ({
          db: {} as Context["db"],
          session: null,
          source: { kind: "household" },
        }),
      });
      return new Response(response.body?.pipeThrough(seen), response);
    });
    const client = createTRPCClient<AppRouter>({
      links: trpcLinks("http://localhost/api/trpc"),
    });

    const answer = client.projection.computeStrategyComparison.query();
    await vi.advanceTimersByTimeAsync(4 * PROXY_LIMIT_MS);
    finish({ rate: 0.9 });
    await vi.advanceTimersByTimeAsync(0);

    expect(await answer).toEqual({ rate: 0.9 });
    // The first bytes leave before the work is done.
    expect(pieces[0]?.at).toBeLessThan(STREAM_PING_MS);
    const times = pieces.map((p) => p.at);
    const silences = times.slice(1).map((at, i) => at - times[i]!);
    expect(Math.max(...silences)).toBeLessThanOrEqual(PROXY_LIMIT_MS / 2);
    expect(pieces.filter((p) => p.text === " ").length).toBeGreaterThan(10);
  });

  it("asks NGINX not to hold the small pieces back from a second proxy", async () => {
    const { GET } = await import("@/app/api/trpc/[trpc]/route");
    const response = await GET(
      new Request(
        "http://localhost/api/trpc/projection.computeStrategyComparison?batch=1&input=%7B%7D",
        { headers: { "trpc-accept": "application/jsonl" } },
      ),
    );
    expect(response.headers.get("X-Accel-Buffering")).toBe("no");
    await response.body?.cancel();
  });
});
