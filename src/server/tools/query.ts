/** The chat's `query` tool: one SELECT over copies of the household's tables. */
import { z } from "zod/v4";
import { defineTool } from "./registry";

export const queryInput = z.strictObject({
  purpose: z
    .string()
    .min(1)
    .max(200)
    .describe(
      "What this looks up, in plain words the person will read: 'Spending at restaurants by month, 2026'.",
    ),
  sql: z.string().min(1).max(8000),
  older_from_year: z
    .int()
    .optional()
    .describe(
      "Only when the question needs transactions from before the synced years: the first year to read from the budget app.",
    ),
});

export const queryTool = defineTool({
  name: "query",
  description:
    "Runs one SQLite SELECT over the household's tables (listed in your instructions) and returns its rows, at most 200. Use it for spending, balances, history, totals, averages and any arithmetic; WITH, window functions, median() and percentile() work. It can't change anything. If a result looks odd or empty, look again: list the distinct categories or payees first.",
  input: queryInput,
  procedure: "chat.getDataRows",
  args: ({ sql, older_from_year }) => ({ sql, olderFromYear: older_from_year }),
  shape: (result) => result,
});
