/** The restore and import confirmations say what they replace, and that sign-ins stay. */
import { it, expect } from "vitest";
import { render } from "@testing-library/react";
import { ReplacesNote } from "@/components/versions/replaces-note";

it("says a restore replaces all current data but who can sign in", () => {
  const { container } = render(
    <ReplacesNote className="mb-1">with the contents of:</ReplacesNote>,
  );
  expect(container.textContent).toBe(
    "This will replace all current data (who can sign in stays as it is) with the contents of:",
  );
});
