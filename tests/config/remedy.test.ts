import { describe, it, expect } from "vitest";
import { remedyText, type Remedy } from "@/lib/config/display-labels";
import { isAdmin } from "@/lib/config/roles";

const step: Remedy = {
  how: "Open the box and turn the key.",
  what: "turn the key",
};

describe("remedyText", () => {
  it("gives an admin the step", () => {
    expect(remedyText(step, isAdmin({ role: "admin" }))).toBe(
      "Open the box and turn the key.",
    );
  });

  it("tells a viewer an admin can take it", () => {
    expect(remedyText(step, isAdmin({ role: "viewer" }))).toBe(
      "An admin can turn the key.",
    );
  });
});
