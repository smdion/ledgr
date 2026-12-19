/** The most bytes a JSON request can send: about five times the largest save of a very large
 *  household (tests/server/request-size.test.ts builds them). */
export const MAX_JSON_BODY_BYTES = 4 * 1024 * 1024;

/** The request with its body counted as it is read: a read past `limit` bytes fails with
 *  `tooLarge`. The count holds whatever length the request claims. */
export function withBodyLimit(
  request: Request,
  limit: number,
  tooLarge: Error,
): Request {
  if (!request.body) return request;
  let read = 0;
  const body = request.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        read += chunk.byteLength;
        if (read > limit) controller.error(tooLarge);
        else controller.enqueue(chunk);
      },
    }),
  );
  // Built from its parts: Next gives a route a Proxy, which `new Request` can't copy.
  const parts: RequestInit & { duplex: "half" } = {
    method: request.method,
    headers: request.headers,
    signal: request.signal,
    body,
    duplex: "half",
  };
  return new Request(request.url, parts);
}
