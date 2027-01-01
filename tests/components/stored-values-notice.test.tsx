/**
 * What stands in a page's place while a saved value can't be used: each value,
 * where it is set again, and a link for the admin who can set it. Beside it,
 * the unreadable entries of a saved set, which an admin deletes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { StoredProblem } from "@/lib/config/stored-problems";
import { QueryBoundary } from "@/components/ui/query-boundary";
import { UnreadableYears } from "@/components/retirement-projection/unreadable-years";
import { renderWithApp } from "../helpers/render-with-app";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

afterEach(cleanup);

const strategy: StoredProblem = {
  record: 'Retirement Profile "Main plan"',
  problem:
    'the spending strategy is saved as "abc", which isn\'t a choice in Ledgr',
  fix: "retirement",
};
const salary: StoredProblem = {
  record: 'Salary Profile "Pay"',
  problem: "the salary for Acme is saved in a form Ledgr can't read",
  fix: "salary",
};

/** A page whose one query was refused for these values. */
function renderStopped(
  storedProblems: StoredProblem[],
  role: "admin" | "viewer",
) {
  const query = {
    isPending: true,
    isLoading: false,
    isError: true,
    isFetching: false,
    error: { message: "refused", data: { storedProblems } },
    refetch: vi.fn(),
  };
  return renderWithApp(
    <QueryBoundary query={query} what="the plan" fallback={<p>skeleton</p>} />,
    { role },
  );
}

describe("a page that needs a saved value Ledgr can't use", () => {
  it("names the one value and links an admin to where it is set again", () => {
    const { container } = renderStopped([strategy], "admin");
    expect(screen.getByText("This page can't be worked out yet.")).toBeTruthy();
    expect(container.textContent).toContain(
      "Ledgr can't use one saved setting:",
    );
    expect(screen.getByRole("listitem").textContent).toBe(
      'Retirement Profile "Main plan": the spending strategy is saved as "abc", which isn\'t a choice in Ledgr.',
    );
    const link = screen.getByRole("link", { name: "Profiles → Retirement" });
    expect(link.closest("p")!.textContent).toBe(
      "Choose it again on Profiles → Retirement. Nothing was changed, and your other pages still work.",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("asks a viewer to go to an admin, with no link", () => {
    const { container } = renderStopped([strategy], "viewer");
    expect(container.textContent).toContain(
      "Ask an admin to choose it again on Profiles → Retirement. Nothing was changed, and your other pages still work.",
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("gives each of several its own link", () => {
    const { container } = renderStopped([strategy, salary], "admin");
    expect(container.textContent).toContain(
      "Ledgr can't use 2 saved settings:",
    );
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual([
      "Profiles → Retirement",
      "Profiles → Salary",
    ]);
  });
});

describe("the unreadable entries of a saved set", () => {
  const set = {
    profileId: 1,
    overrideType: "accumulation",
  } as const;
  beforeEach(resetTrpcMock);

  it("lets an admin delete them", () => {
    setQuery("retirement.projectionOverrides.listUnreadableYears", ["2031"]);
    renderWithApp(<UnreadableYears set={set} />, { role: "admin" });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(
      mutationCalls("retirement.projectionOverrides.deleteUnreadable"),
    ).toEqual([set]);
  });

  it("shows a viewer which they are, with no button", () => {
    setQuery("retirement.projectionOverrides.listUnreadableYears", ["2031"]);
    const { container } = renderWithApp(<UnreadableYears set={set} />, {
      role: "viewer",
    });
    expect(container.textContent).toContain("2031 in Changes by year is saved");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows nothing when every entry is readable", () => {
    setQuery("retirement.projectionOverrides.listUnreadableYears", []);
    const { container } = renderWithApp(<UnreadableYears set={set} />, {
      role: "admin",
    });
    expect(container.textContent).toBe("");
  });
});
