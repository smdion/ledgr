/**
 * The Taxes page says beside its figures that state income tax is left out,
 * in the words of the "doesn't include" list.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { STATE_TAX_NOT_COVERED } from "@/lib/config/plan-exclusions";
import { seededPage } from "../baseline/screen-mount";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/taxes/taxes-content")).TaxesContent,
);

describe("Taxes page", () => {
  it("says state income tax is left out", async () => {
    await page.mount();
    expect(screen.getByText(STATE_TAX_NOT_COVERED)).toBeTruthy();
  });
});
