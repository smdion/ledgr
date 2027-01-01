/** RothBasisStatus (tax-buckets/roth-basis-status.tsx): the stored row's status. */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RothBasisStatus } from "@/app/(dashboard)/tax-buckets/roth-basis-status";

const meta = {
  year: 2026,
  contributionBasis: 0,
  conversionBasis: 3000,
  isSeeded: false,
  updatedAt: "2026-03-01T12:00:00.000Z",
};

describe("RothBasisStatus", () => {
  it("dates a saved row, and marks one carried forward as not reviewed", () => {
    const { rerender } = render(<RothBasisStatus meta={meta} />);
    expect(screen.getByText("updated 2026-03-01 for 2026")).toBeTruthy();
    rerender(<RothBasisStatus meta={{ ...meta, isSeeded: true }} />);
    expect(
      screen.getByText("carried forward from 2025, not yet reviewed for 2026"),
    ).toBeTruthy();
  });
});
