/**
 * The Milestones page: the wins first and in full, Money Guy's steps before the levels, what is on
 * pace, and a projection that failed to load said as such.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { MilestonesContent } from "@/app/(dashboard)/milestones/milestones-content";
import { evaluateMilestones } from "@/lib/pure/advice/milestones/milestones";
import { makeInput } from "../fixtures/milestones";
import { renderWithApp } from "../helpers/render-with-app";

const state = vi.hoisted(() => ({
  projectionError: null as Error | null,
  retry: vi.fn(),
}));

vi.mock("@/lib/hooks/use-milestones", () => ({
  useMilestones: () => {
    const input = makeInput(state.projectionError ? { projection: null } : {});
    return {
      isLoading: false,
      projectionLoading: false,
      projectionQueries: [
        {
          error: state.projectionError,
          isLoading: false,
          refetch: state.retry,
        },
      ],
      error: null,
      refetch: vi.fn(),
      input,
      results: evaluateMilestones(input),
    };
  },
}));
vi.mock("@/app/(dashboard)/milestones/use-first-reached", () => ({
  useFirstReached: () => () => null,
}));
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode: "projected" }),
}));
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

beforeEach(() => {
  state.projectionError = null;
  state.retry.mockClear();
});

const show = () =>
  renderWithApp(<MilestonesContent isDemoOnly={false} />, { role: "viewer" });
const row = (title: string) =>
  screen.queryByRole("button", { name: new RegExp(`^${title}`) });

describe("MilestonesContent", () => {
  it("shows the wins first, then the steps before the levels, then what is on pace", () => {
    show();
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings.slice(0, 4)).toEqual([
      "What You've Reached",
      "Financial Order of Operations",
      "Levels of Wealth",
      "On Pace",
    ]);
    const wins = within(screen.getByRole("list", { name: "Reached so far" }));
    expect(wins.getByText("Reaching zero")).toBeVisible();
    // The count is what the card shows: each dated win and each rule met.
    const card = screen.getByText("What You've Reached").closest(".shadow-sm")!;
    const shown = within(card as HTMLElement).getAllByRole("listitem").length;
    expect(card).toHaveTextContent(`${shown} milestones reached`);
  });

  it("opens a win and a coming milestone into how each is figured", () => {
    show();
    const win = screen.getByRole("button", { name: /Reaching zero/ });
    fireEvent.click(win);
    expect(win).toHaveAttribute("aria-expanded", "true");
    const coming = screen.getByRole("button", { name: /Liquid millionaire/ });
    expect(coming).toHaveTextContent(/^20\d\d/);
    fireEvent.click(coming);
    expect(coming).toHaveAttribute("aria-expanded", "true");
  });

  it("names what a coming year is for: the next income multiple", () => {
    show();
    expect(
      screen.getByRole("button", { name: /^2031 ?3\.0× income/ }),
    ).toBeVisible();
  });

  it("leaves Money Guy's two cards out of another source", () => {
    show();
    fireEvent.click(screen.getByRole("radio", { name: "Bogleheads" }));
    expect(screen.queryByText("Levels of Wealth")).toBeNull();
    expect(screen.queryByText("Financial Order of Operations")).toBeNull();
  });

  it("says when the projection failed, offers a retry, and keeps the progress", () => {
    state.projectionError = new Error("down");
    show();
    expect(
      screen.getByText("Couldn't load the expected dates. Try again."),
    ).toBeInTheDocument();
    expect(row("Liquid millionaire")).not.toHaveTextContent("Not enough data");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(state.retry).toHaveBeenCalledOnce();
  });
});
