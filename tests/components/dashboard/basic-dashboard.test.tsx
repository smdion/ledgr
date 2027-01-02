/**
 * The Basic view's cards: what the to-do card shows and counts, and a question's row while it
 * loads, after it fails, and for somebody who can't edit. The figures themselves are pinned on
 * whole households by tests/baseline/screens.test.tsx, their words by basic-answers.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import type { Recommendation } from "@/lib/pure/advice/recommendations";
import type { AnswerState } from "@/components/dashboard/basic/use-basic-answers";
import { QuestionRow } from "@/components/dashboard/basic/question-row";
import { WhatToDoNowCard } from "@/components/dashboard/basic/what-to-do-now-card";
import { renderWithApp } from "../../helpers/render-with-app";

const advice = vi.hoisted(
  (): {
    isLoading: boolean;
    error: Error | null;
    refetch: () => void;
    recommendations: Recommendation[];
    results: { id: string; title: string }[];
  } => ({
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    recommendations: [],
    results: [{ id: "match", title: "Employer match" }],
  }),
);
vi.mock("@/lib/hooks/use-recommendations", () => ({
  useRecommendations: () => advice,
}));

const rec = (
  id: string,
  urgency: Recommendation["urgency"],
): Recommendation => ({
  id,
  area: "moneyMoves",
  urgency,
  title: id,
  action: `Do ${id}`,
  context: "",
  impact: null,
  focus: { topic: "milestone", milestoneId: "protection" },
  source: "moneyGuy",
});

beforeEach(() => {
  Object.assign(advice, {
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    recommendations: [],
  });
});

describe("What to Do Now", () => {
  const show = (...recommendations: Recommendation[]) => {
    advice.recommendations = recommendations;
    renderWithApp(<WhatToDoNowCard />, { role: "viewer" });
  };

  it("shows the urgent ones, where each comes from, and counts the rest", () => {
    show(rec("match", "now"), rec("b", "soon"), rec("c", "soon"));
    expect(
      screen.getByRole("heading", { name: "What to Do Now" }),
    ).toBeTruthy();
    expect(screen.getByText("Do match")).toBeInTheDocument();
    expect(screen.getByText("Employer match")).toBeInTheDocument();
    expect(screen.queryByText("Do b")).toBeNull();
    expect(
      screen.getByRole("link", { name: "2 for soon → Recommendations" }),
    ).toHaveAttribute("href", "/recommendations");
  });

  it("shows three at most, and counts the other urgent ones", () => {
    show(...["a", "b", "c", "d", "e"].map((id) => rec(id, "now")));
    expect(screen.getAllByText(/^Do /)).toHaveLength(3);
    expect(
      screen.getByRole("link", { name: "2 more now → Recommendations" }),
    ).toBeInTheDocument();
  });

  it("nothing urgent is one line", () => {
    show();
    expect(
      screen.getByRole("heading", { name: "No urgent recommendations." }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Recommendations →" }),
    ).toBeInTheDocument();
  });

  it("a failed load says so and offers a retry, never that nothing is urgent", () => {
    advice.error = new Error("down");
    show();
    expect(screen.queryByText("No urgent recommendations.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(advice.refetch).toHaveBeenCalledOnce();
  });
});

describe("a question's row", () => {
  const row = (state: AnswerState, role: "admin" | "viewer" = "admin") =>
    renderWithApp(<QuestionRow id="goals" state={state} />, { role });
  const query = { isLoading: true, error: null, refetch: vi.fn() };

  it("answered: one link that reads the state, the question, the answer and the page", () => {
    row({
      kind: "answer",
      light: "red",
      answer: "Travel is $320 short",
      notes: ["In Nov 2027", "no other goal is short"],
    });
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/savings");
    expect(link).toHaveTextContent(
      /Needs action: Will your savings goals make it\?.*Travel is \$320 short.*In Nov 2027 · no other goal is short.*Savings →/,
    );
  });

  it("loading shows the question and no answer", () => {
    row({ kind: "pending", query });
    expect(
      screen.getByText("Will your savings goals make it?"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("failed says so, and Retry asks again", () => {
    row({
      kind: "pending",
      query: { ...query, isLoading: false, error: new Error("down") },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't load this answer. Try again.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(query.refetch).toHaveBeenCalledOnce();
  });

  it("needs something: an admin gets where to add it, a viewer the page", () => {
    const needs: AnswerState = {
      kind: "needs",
      needs: "No savings goals yet",
      fix: { href: "/savings", label: "Add a goal" },
    };
    const { unmount } = row(needs);
    expect(screen.getByRole("link")).toHaveTextContent("Add a goal →");
    unmount();
    row(needs, "viewer");
    expect(screen.getByRole("link")).toHaveTextContent("Savings →");
  });
});
