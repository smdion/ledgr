/** What POST /api/chat answered, read as data and never trusted in shape:
 *  a refusal is one JSON object, a taken question a stream of events. */
import { CHAT_STREAM_TYPE, type LookedAt } from "@/lib/config/chat-stream";

/** The reply, or why there is none. */
export type ChatReply =
  { answer: string; lookedAt?: LookedAt[] } | { error: string };

/** What the answer says was looked at; an entry in another shape is left out. */
function lookedAtOf(value: unknown): LookedAt[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const fields = fieldsOf(entry);
    const said = fields.get("said");
    const detail = fields.get("detail");
    if (typeof said !== "string") return [];
    return [{ said, ...(typeof detail === "string" && { detail }) }];
  });
}

export const UNREACHABLE =
  "Ledgr couldn't be reached, or its answer couldn't be read.";
const NOT_AVAILABLE = "The chat isn't available on this server yet.";
const NO_ANSWER = "The chat couldn't answer.";

function fieldsOf(value: unknown): Map<string, unknown> {
  return new Map<string, unknown>(
    value !== null && typeof value === "object" ? Object.entries(value) : [],
  );
}

function errorOf(fields: Map<string, unknown>): ChatReply {
  const error = fields.get("error");
  return { error: typeof error === "string" ? error : NO_ANSWER };
}

/** Reads the events to the one that ends the reply, telling `onText` all the
 *  text written so far as it grows. */
async function readEvents(
  body: ReadableStream<Uint8Array>,
  onText: (written: string) => void,
): Promise<ChatReply> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  let written = "";
  for (;;) {
    const { done, value } = await reader.read();
    // A stream that stops before its last event is a lost answer.
    if (done) return { error: UNREACHABLE };
    const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const event = fieldsOf(JSON.parse(line));
      const type = event.get("type");
      const answer = event.get("answer");
      const text = event.get("text");
      if (type === "answer" && typeof answer === "string") {
        const lookedAt = lookedAtOf(event.get("lookedAt"));
        return lookedAt.length > 0 ? { answer, lookedAt } : { answer };
      }
      if (type === "error") return errorOf(event);
      if (type === "discard") written = "";
      else if (type === "text" && typeof text === "string") written += text;
      else continue;
      onText(written);
    }
  }
}

/** Throws where the connection fails or a line isn't JSON. */
export async function readChatReply(
  response: Response,
  onText: (written: string) => void,
): Promise<ChatReply> {
  if (response.status === 404) return { error: NOT_AVAILABLE };
  const type = response.headers.get("Content-Type");
  if (response.body && type?.startsWith(CHAT_STREAM_TYPE))
    return readEvents(response.body, onText);
  return errorOf(fieldsOf(await response.json()));
}
