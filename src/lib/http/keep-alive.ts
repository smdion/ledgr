/** What keeps a proxy from closing a long streamed answer (a Simulation, the chat). */

/** How often a quiet stream says it is alive: well under the 60 seconds of silence after which
 *  NGINX, as it ships, closes a connection. */
export const STREAM_PING_MS = 15_000;

/** Tells NGINX to pass each piece on as it comes. It otherwise holds small pieces back, so a
 *  second proxy in front of it would hear nothing and close the connection. */
export const UNBUFFERED_HEADERS = { "X-Accel-Buffering": "no" };
