/**
 * Recommendations page — who can hide a recommendation, and that quick
 * successive dismissals all stick. The page and its dismissals hook run for
 * real; only the data layer (tRPC, the signed-in user) and the ranked list
 * are stubbed.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import type { Recommendation } from "@/lib/pure/advice/recommendations";
import { renderWithApp } from "../helpers/render-with-app";

let role: "admin" | "viewer" = "viewer";

const rec = (id: string, title: string): Recommendation => ({
  id,
  area: "moneyMoves",
  urgency: "soon",
  title,
  action: `Do ${title}`,
  context: "",
  impact: null,
  focus: { topic: "milestone", milestoneId: "protection" },
  source: "moneyGuy",
});
const twoRecommendations = [rec("a", "First"), rec("b", "Second")];
const recommendations = [...twoRecommendations];
const results: { id: string; title: string; status: string }[] = [];
vi.mock("@/lib/hooks/use-recommendations", () => ({
  useRecommendations: () => ({
    isLoading: false,
    error: null,
    recommendations,
    dismissed: [],
    results,
  }),
}));
let planYears: unknown[] | undefined;
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode: "projected" }),
}));
vi.mock("@/lib/hooks/use-dashboard-projection", () => ({
  useDashboardProjection: () => ({
    data: planYears && { result: { projectionByYear: planYears } },
  }),
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
import {
  holdMutation,
  mutationCalls,
  resetTrpcMock,
  setQuery,
} from "./trpc-mock";

// Each click sends its own change; the server merges it (settings router).
const DISMISS = "settings.appSettings.setDismissal";
const dismissals = () =>
  mutationCalls(DISMISS) as { id: string; value: unknown }[];

async function renderPage() {
  const { RecommendationsContent } =
    await import("@/app/(dashboard)/recommendations/recommendations-content");
  return renderWithApp(<RecommendationsContent />, { role });
}

describe("RecommendationsContent", () => {
  beforeEach(() => {
    planYears = undefined;
    recommendations.splice(0, recommendations.length, ...twoRecommendations);
    results.splice(0, results.length);
    resetTrpcMock();
    setQuery("settings.appSettings.list", []);
    // The writes never settle: the test reads what each click sent.
    holdMutation(DISMISS);
  });

  it("viewers see the recommendations but no snooze or dismiss controls", async () => {
    role = "viewer";
    await renderPage();
    expect(screen.getAllByText("Do First").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Snooze" })).toBeNull();
    expect(
      screen.getByText(
        "Estimates from the figures and assumptions you entered. Not financial, tax or legal advice.",
      ),
    ).toBeInTheDocument();
  });

  it("says under the advice whether its amount fits the monthly budget", async () => {
    role = "viewer";
    recommendations.splice(0, recommendations.length, {
      ...rec("a", "First"),
      budgetFit: { left: 1_500, shortBy: 400 },
    });
    await renderPage();
    expect(
      screen.getByText(
        "Doesn't fit your monthly budget, which leaves $1,500.00 before savings goals: $400.00 short.",
      ),
    ).toBeInTheDocument();
  });

  it("later FOO steps sit under After that, not in the area cards", async () => {
    role = "viewer";
    recommendations.push({ ...rec("foo6", "Step six"), later: true });
    await renderPage();
    expect(screen.getByText("Start here")).toBeInTheDocument();
    expect(screen.getByText("After that")).toBeInTheDocument();
    expect(screen.getAllByText("Do Step six")).toHaveLength(1);
  });

  it("with no later step there is no After that heading", async () => {
    role = "viewer";
    await renderPage();
    expect(screen.queryByText("After that")).toBeNull();
  });

  it("each dismissal sends only its own change (the server merges them)", async () => {
    role = "admin";
    await renderPage();
    const dismiss = (n: number) => {
      fireEvent.click(screen.getAllByRole("button", { name: "Dismiss" })[n]!);
      fireEvent.submit(
        screen.getByRole("textbox", { name: "Why dismiss" }).closest("form")!,
      );
    };
    dismiss(0);
    dismiss(1);
    await waitFor(() => expect(dismissals()).toHaveLength(2));
    expect(dismissals().map((c) => c.id)).toEqual(["a", "b"]);
    expect(dismissals()[0]!.value).toMatchObject({ until: null });
  });

  // A new household: no item fires because nothing can be judged yet, so the
  // page asks for the data instead of saying there is nothing to do.
  it("with no items and milestones still unknown, asks for their data first", async () => {
    role = "viewer";
    recommendations.splice(0, recommendations.length);
    results.push(
      { id: "foo4", title: "Emergency fund", status: "unknown" },
      { id: "foo5", title: "Retirement accounts", status: "unknown" },
      { id: "foo1", title: "Deductibles covered", status: "reached" },
    );
    await renderPage();
    expect(screen.queryByText("Nothing to do right now.")).toBeNull();
    expect(
      screen.getByText("2 milestones need data first."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Add it on Milestones →" }),
    ).toHaveAttribute("href", "/milestones");
  });

  it("with no items and every milestone judged, there is nothing to do", async () => {
    role = "viewer";
    recommendations.splice(0, recommendations.length);
    results.push({
      id: "foo1",
      title: "Deductibles covered",
      status: "reached",
    });
    await renderPage();
    expect(screen.getByText("Nothing to do right now.")).toBeInTheDocument();
  });

  // Retiring this year with 4 work months left: year 0 is a split retirement
  // year that still saves. 1,000 a year invested at its 10% for that one year
  // is 1,000, by 2026, the first retirement year.
  it("a split retirement year 0 still saves: its yearly amount is shown by that year", async () => {
    role = "viewer";
    recommendations.splice(0, recommendations.length, {
      ...rec("a", "First"),
      impact: { kind: "perYear", amount: 1_000 },
    });
    planYears = [
      {
        year: 2026,
        phase: "decumulation",
        workShare: 4 / 12,
        annualizedReturnRate: 0.1,
      },
      { year: 2027, phase: "decumulation", annualizedReturnRate: 0.1 },
    ];
    await renderPage();
    const shown = screen.getAllByTitle(/kept invested each year/)[0]!;
    expect(shown.textContent).toBe(
      "About $1,000.00 by 2026 if invested each year",
    );
  });
});
