/** What the chat says when a call to Claude fails, by cause. */
export type ChatFailure =
  | "connection"
  | "key"
  | "model"
  | "billing"
  | "spendLimit"
  | "refusedRequest"
  | "tooLong"
  | "rateLimit"
  | "busy"
  | "anthropicFault"
  | "unknown";

/** Each cause's words. Only an admin can put right what `forAdmin` marks: anyone else reads
 *  ASK_THE_ADMIN in its place. */
export const CHAT_FAILURE_SAYS: Record<
  ChatFailure,
  { says: string; forAdmin?: true }
> = {
  connection: {
    says: "Your Ledgr server couldn't connect to Anthropic. Check its internet connection, then try again.",
    forAdmin: true,
  },
  key: {
    says: "Anthropic refused the chat's key. Check it in Settings → Integrations.",
    forAdmin: true,
  },
  model: {
    says: "Anthropic didn't accept the chat's model setting. Check it in Settings → Integrations.",
    forAdmin: true,
  },
  billing: {
    says: "Anthropic refused the request because of billing. Check the API credit and payment method in the Claude Console.",
    forAdmin: true,
  },
  spendLimit: {
    says: "The Anthropic API account reached its spend limit. Raise the limit in the Claude Console, or wait until it resets.",
    forAdmin: true,
  },
  refusedRequest: {
    says: "Claude refused the request. Check the API credit and spend limit in the Claude Console. If both are fine, close the chat and open it again to start a new conversation.",
    forAdmin: true,
  },
  tooLong: {
    says: "This conversation is too long for Claude. Close the chat and open it again to start a new one.",
  },
  rateLimit: {
    says: "The chat reached Anthropic's rate limit. Wait a minute, then try again.",
  },
  busy: {
    says: "Claude is busy right now. Try again in a few minutes.",
  },
  anthropicFault: {
    says: "Anthropic had a problem. Try again in a few minutes.",
  },
  unknown: {
    says: "The chat couldn't get an answer from Claude. Try again.",
  },
};

export const ASK_THE_ADMIN =
  "The chat can't use Claude right now. Ask the admin to check it.";
