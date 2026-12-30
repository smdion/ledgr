/** The demo-only server's bar: Switch Profile goes to the chooser. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { resetTrpcMock } from "./trpc-mock";
import { DemoBanner } from "@/components/layout/demo-banner";

describe("DemoBanner", () => {
  beforeEach(() => {
    resetTrpcMock();
    push.mockClear();
  });

  it("Switch Profile goes to the chooser", async () => {
    render(<DemoBanner profileName="Single income" />);
    fireEvent.click(screen.getByRole("button", { name: "Switch Profile" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/demo"));
  });

  it("never prints", () => {
    const { container } = render(<DemoBanner profileName="Single income" />);
    expect(container.firstElementChild!.classList).toContain("print:hidden");
  });
});
