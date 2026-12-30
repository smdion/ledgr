/** One group's card, whoever's it is: its money in cents, and the match it shows. */
import { describe, expect, it } from "vitest";
import { contributionCard } from "@/lib/pure/contributions/contribution-card";
import {
  contributionGroup,
  groupViews,
  newGroupEntry,
} from "@/lib/pure/contributions/contribution-group";

const plan = {
  accountType: "401k",
  subType: null,
  label: null,
  parentCategory: "Retirement",
  performanceAccountId: null,
  targetAnnual: null,
  allocationPriority: 0,
};

describe("contributionCard", () => {
  it.each([
    { whose: "a person's", isJoint: false },
    { whose: "a joint", isJoint: true },
  ])("$whose card never shows more match than is available", ({ isJoint }) => {
    const entry = {
      ...newGroupEntry(contributionGroup(plan, null), plan, isJoint),
      employee: 3000.004,
      bonus: 500,
      match: 600,
    };
    const card = (matchAvailable: number) =>
      contributionCard("k", { ...entry, matchAvailable }, [], {
        limit: 0,
        limitCoverage: null,
        isMaxedOut: false,
        views: groupViews(entry, 0, 0, false),
      });
    expect(card(500)).toMatchObject({
      employeeContrib: 3500,
      employerMatch: 600,
      employerMatchAvailable: 600,
      totalContrib: 4100,
      overBy: 0,
      capMessages: [],
      isJoint,
    });
    expect(card(900).employerMatchAvailable).toBe(900);
  });
});
