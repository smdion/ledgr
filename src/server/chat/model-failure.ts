/** A failed call to Claude: its cause, read from the API error's code, type and status, and
 *  what the log gets of it. The error's message is never read, shown or logged. */
import Anthropic from "@anthropic-ai/sdk";
import {
  ASK_THE_ADMIN,
  CHAT_FAILURE_SAYS,
  type ChatFailure,
} from "@/lib/config/chat-failures";

/** Codes of a rate-limit error that no wait of a minute clears. */
const SPEND_LIMIT_CODES: ReadonlySet<string> = new Set([
  "contract_spend_limit_reached",
  "enforced_spend_limit_reached",
]);

/** No API credit can arrive as `invalid_request_error` too, which names no cause. */
const BY_TYPE: Partial<
  Record<NonNullable<Anthropic.APIError["type"]>, ChatFailure>
> = {
  authentication_error: "key",
  permission_error: "key",
  not_found_error: "model",
  billing_error: "billing",
  invalid_request_error: "refusedRequest",
  rate_limit_error: "rateLimit",
  overloaded_error: "busy",
  timeout_error: "anthropicFault",
  api_error: "anthropicFault",
};

/** For an error whose body names no type BY_TYPE holds. */
const BY_STATUS: Partial<Record<number, ChatFailure>> = {
  400: "refusedRequest",
  401: "key",
  402: "billing",
  403: "key",
  404: "model",
  429: "rateLimit",
  529: "busy",
};

function causeOf(error: unknown): ChatFailure {
  if (error instanceof Anthropic.APIConnectionError) return "connection";
  if (!(error instanceof Anthropic.APIError)) return "unknown";
  const { errorCode, type } = error;
  const status: number = error.status ?? 0;
  if (errorCode && SPEND_LIMIT_CODES.has(errorCode)) return "spendLimit";
  // The status alone says a request is too large, whatever type its body names.
  if (status === 413) return "tooLong";
  return (
    (type ? BY_TYPE[type] : undefined) ??
    BY_STATUS[status] ??
    (status >= 500 ? "anthropicFault" : "unknown")
  );
}

/** What the person is told: what to check, for an admin; else to ask one, or to wait. */
export function failureMessage(error: unknown, isAdmin: boolean): string {
  const { says, forAdmin } = CHAT_FAILURE_SAYS[causeOf(error)];
  return forAdmin && !isAdmin ? ASK_THE_ADMIN : says;
}

/** The log's fields for a failed call. */
export function failureForLog(error: unknown) {
  const cause = causeOf(error);
  if (!(error instanceof Anthropic.APIError)) return { cause };
  return {
    cause,
    status: error.status ?? null,
    type: error.type,
    code: error.errorCode,
    requestId: error.requestID ?? null,
  };
}
