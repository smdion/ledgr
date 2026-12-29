import { TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "@/server/routers";
import { createContext } from "@/server/trpc";
import { withRequestWork } from "@/lib/perf/call-work";
import { MAX_JSON_BODY_BYTES, withBodyLimit } from "@/lib/http/body-limit";
import { UNBUFFERED_HEADERS } from "@/lib/http/keep-alive";

/** tRPC reads the body with a call's input, so a longer one fails each call that takes one. */
const limited = (req: Request) =>
  withBodyLimit(
    req,
    MAX_JSON_BODY_BYTES,
    new TRPCError({
      code: "PAYLOAD_TOO_LARGE",
      message: "The request is too large",
    }),
  );

const handler = (req: Request) =>
  withRequestWork(req, () =>
    fetchRequestHandler({
      endpoint: "/api/trpc",
      req: limited(req),
      router: appRouter,
      createContext,
      responseMeta: () => ({ headers: UNBUFFERED_HEADERS }),
    }),
  );

export { handler as GET, handler as POST };
