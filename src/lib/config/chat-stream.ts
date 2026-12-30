/** What POST /api/chat streams once it has taken a question: one JSON event
 *  a line. A request it refuses gets a plain `{ error }` with a status. */
export const CHAT_STREAM_TYPE = "application/x-ndjson";

/** One thing the chat looked at for an answer: plain words, and the exact query under it. */
export type LookedAt = { said: string; detail?: string };

export type ChatStreamEvent =
  /** More of the reply being written. */
  | { type: "text"; text: string }
  /** The text so far led to a tool call and isn't the answer. */
  | { type: "discard" }
  /** Keeps the connection open while the model is quiet. */
  | { type: "ping" }
  /** The last event: the whole answer, or why there is none. */
  | { type: "answer"; answer: string; lookedAt: LookedAt[] }
  | { type: "error"; error: string };
