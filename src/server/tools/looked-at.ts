/** What a lookup looked at, in plain words, with the exact query or options under it: the panel
 *  lists these below the answer. */
import { z } from "zod/v4";
import type { LookedAt } from "@/lib/config/chat-stream";
import {
  extraSavingChange,
  retirementSpendingChange,
  retireYearsChange,
} from "@/lib/config/display-labels/what-if";
import { cardOf, pageInput, pageTool } from "./page";
import { queryInput, queryTool } from "./query";
import { planInput, planTool } from "./try-plan";

const explainInput = z.looseObject({ query: z.string().optional() });

export function lookedAtOf(name: string, input: unknown): LookedAt {
  if (name === queryTool.name) {
    const { purpose, sql } = queryInput.parse(input);
    return { said: purpose, detail: sql };
  }
  if (name === pageTool.name) {
    const { topic, options } = pageInput.parse(input);
    const asked = options && Object.keys(options).length > 0;
    return {
      said: `Read ${cardOf(topic)}`,
      ...(asked && { detail: JSON.stringify(options) }),
    };
  }
  if (name === planTool.name) {
    const change = planInput.parse(input);
    const said = [
      change.retire_years !== 0 && retireYearsChange(change.retire_years),
      change.retirement_spending_monthly !== 0 &&
        retirementSpendingChange(change.retirement_spending_monthly),
      change.extra_saving_monthly !== 0 &&
        extraSavingChange(change.extra_saving_monthly),
    ].filter(Boolean);
    return {
      said: said.length
        ? `Tried the plan with a change: ${said.join(", ")}`
        : "Ran the saved plan",
    };
  }
  const { query } = explainInput.parse(input);
  return {
    said: "Read Ledgr's own documentation",
    ...(query && { detail: query }),
  };
}
