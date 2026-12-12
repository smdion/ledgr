/** The Claude models the chat runs on; the admin picks one. */
export const CHAT_MODEL_IDS = ["claude-sonnet-5-5"] as const;

export type ChatModelId = (typeof CHAT_MODEL_IDS)[number];

/** The effort levels the chat can ask a model for. */
export type ChatEffort = "low" | "medium" | "high";

/** The effort the chat asks each model for, the same on every request of
 *  a question so the cached prefix holds. */
export const CHAT_MODEL_EFFORT: Readonly<Record<ChatModelId, ChatEffort>> = {
  "claude-sonnet-5-5": "medium",
};

export const DEFAULT_CHAT_MODEL: ChatModelId = "claude-sonnet-5-5";
