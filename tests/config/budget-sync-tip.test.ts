/** The Budget page's Pull and Push tips name the column a sync writes: the linked one. */
import { describe, expect, it } from "vitest";
import {
  budgetApiServiceLabel,
  syncTip,
} from "@/lib/config/display-labels/budget-api";

describe("the Pull and Push tips", () => {
  const columns = ["Lean", "Comfortable"];

  it.each(["ynab", "actual"])("name the linked column for %s", (service) => {
    const app = budgetApiServiceLabel(service);
    expect(syncTip("pull", service, columns, 1)).toBe(
      `Pull linked goal targets from ${app} into "Comfortable"`,
    );
    expect(syncTip("push", service, columns, 1)).toBe(
      `Push "Comfortable" amounts to ${app} as goal targets`,
    );
  });

  it("say the linked column when none is named", () => {
    expect(syncTip("pull", "ynab", columns, null)).toContain(
      "into the linked column",
    );
    expect(syncTip("push", "ynab", columns, 5)).toContain(
      "Push the linked column",
    );
  });
});
