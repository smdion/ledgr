// The chat panel's own text: its title and the intro it shows before the first question.
import { formatList } from "@/lib/utils/format-list";

/** What the chat answers, each topic with the lookups that answer it: a topic of the `page` tool,
 *  or another tool. A test holds this list to both, so the intro names every one and no other. */
export const CHAT_TOPICS = [
  {
    words: "retirement",
    tools: [
      "retirement_verdict",
      "nest_egg",
      "plan_settings",
      "retirement_withdrawal",
      "year_detail",
      "coast_fire",
      "tax_buckets",
      "tax_buckets_at_retirement",
      "stress_test",
      "projection_health",
      "strategy_comparison",
    ],
  },
  { words: "what-ifs of your plan", tools: ["try_plan"] },
  { words: "pay and savings", tools: ["paycheck", "savings_rate"] },
  {
    words: "budget and spending",
    tools: [
      "budget",
      "query",
      "spending_by_category",
      "compare_spending_years",
      "emergency_fund",
    ],
  },
  { words: "net worth", tools: ["net_worth_history", "compare_years"] },
  {
    words: "investments",
    tools: ["asset_mix", "investment_performance", "portfolio_balances"],
  },
  { words: "how Ledgr works", tools: ["explain_ledgr"] },
] as const;

export const CHAT_PANEL = {
  title: "Ask about your figures",
  /** The intro's lines: what the chat can do, what it can't, and that it is in beta. */
  intro: [
    `Ask about your own figures: ${formatList(CHAT_TOPICS.map((topic) => topic.words))}.`,
    "It can't change your settings or data.",
    "Nothing double-checks its figures, and it can be wrong. Check a figure that matters on its page.",
    "Chat is in beta: it doesn't cover every page yet.",
  ],
  /** The fold under an answer, over the queries and pages it came from. */
  lookedAt: "What I looked at",
  clears: "The conversation clears when you close this panel.",
} as const;
