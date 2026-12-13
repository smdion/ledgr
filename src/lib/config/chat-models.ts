/** The chat's model choice: the effort levels it can ask for and the
 *  default. The models come from the Models API; the admin allows some. */
export const CHAT_EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

export type ChatEffort = (typeof CHAT_EFFORTS)[number];

export const CHAT_EFFORT_LABELS: Readonly<Record<ChatEffort, string>> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Maximum",
};

/** A model with what the Models API says it takes. */
export type ChatModelOption = {
  id: string;
  name: string;
  /** The effort levels it takes; none when it has no effort setting. */
  efforts: readonly ChatEffort[];
  /** Its cap on a reply's tokens; null when the API doesn't say. */
  maxTokens: number | null;
};

/** Allowed and in use until the admin chooses. */
export const DEFAULT_CHAT_MODEL: ChatModelOption = {
  id: "claude-sonnet-5-5",
  name: "Claude Sonnet 5.5",
  efforts: CHAT_EFFORTS,
  maxTokens: null,
};

export const DEFAULT_CHAT_EFFORT: ChatEffort = "medium";
