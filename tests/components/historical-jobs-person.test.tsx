/** The job form's person: never a made-up one when no people are listed. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/context/user-context", () => ({
  useUser: () => ({ role: "admin", name: "Test", permissions: [] }),
  isAdmin: () => true,
}));
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";
import { JobsSettings } from "@/components/historical/jobs";

/** Opens the new job form with `people` listed, fills it in and sends it. */
function addJob(people: { id: number; name: string }[]) {
  setQuery("people.list", people);
  setQuery("jobs.list", []);
  const { container } = render(<JobsSettings />);
  fireEvent.click(screen.getByRole("button", { name: /add/i }));
  fireEvent.change(screen.getByLabelText("Employer"), {
    target: { value: "Acme" },
  });
  fireEvent.change(screen.getByLabelText("Start Date"), {
    target: { value: "2024-01-01" },
  });
  fireEvent.submit(container.querySelector("form")!);
}

describe("the new job form's person", () => {
  beforeEach(() => resetTrpcMock());

  it("with no people listed, says to add a person and saves nothing", () => {
    addJob([]);
    expect(screen.getByText("Add a person first")).toBeInTheDocument();
    expect(mutationCalls("jobs.create")).toEqual([]);
  });

  it("saves the first person listed unless another is picked", () => {
    addJob([{ id: 7, name: "Alex" }]);
    expect(mutationCalls("jobs.create")).toEqual([
      expect.objectContaining({ personId: 7, employerName: "Acme" }),
    ]);
  });
});
