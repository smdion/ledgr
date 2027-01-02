/**
 * After any successful save, every loaded figure is refreshed: the ones on screen now, the others
 * when their page next opens. The real Providers run against a stubbed fetch.
 */
import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { initTRPC } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { Providers } from "@/app/providers";
import { useHomeImprovementEdits } from "@/app/(dashboard)/house/home-improvements-card";
import { useFirstReached } from "@/app/(dashboard)/milestones/use-first-reached";
import { UserProvider } from "@/lib/context/user-context";
import { useViewChoice } from "@/lib/hooks/use-view-choice";
import { trpc } from "@/lib/trpc";

/** What the server holds, and how often the Dashboard's figure was asked for. */
const server = { improvements: 0, settings: 0, recorded: 0, figureReads: 0 };
/** Holds the figure's answer back until the test lets it go. */
let figureGate: Promise<void> | null = null;

function serve() {
  const t = initTRPC.create();
  const router = t.router({
    assets: t.router({
      addHomeImprovement: t.procedure.mutation(() => {
        server.improvements += 1;
      }),
      deleteHomeImprovement: t.procedure.mutation(() => {
        server.improvements -= 1;
      }),
    }),
    debts: t.router({
      list: t.procedure.query(async () => {
        server.figureReads += 1;
        const answer = Array.from({ length: server.improvements }, () => ({}));
        await figureGate;
        return answer;
      }),
    }),
    milestones: t.router({
      getFirstReached: t.procedure.query(() => null),
      recordReached: t.procedure.mutation(() => {
        server.recorded += 1;
        return { startedOn: "2027-01-01", reached: {} };
      }),
    }),
    settings: t.router({
      appSettings: t.router({
        list: t.procedure.query(() => []),
        upsert: t.procedure.mutation(() => {
          server.settings += 1;
        }),
      }),
    }),
  });
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
    fetchRequestHandler({
      endpoint: "/api/trpc",
      req: new Request(new URL(url, "http://localhost"), init),
      router,
      createContext: () => ({}),
    }),
  );
}

beforeEach(() => {
  Object.assign(server, {
    improvements: 0,
    settings: 0,
    recorded: 0,
    figureReads: 0,
  });
  figureGate = null;
  localStorage.clear();
  serve();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** A figure no House card names. */
function Figure() {
  const { data } = trpc.debts.list.useQuery();
  return <p>{data ? `figure ${data.length}` : "Loading"}</p>;
}

function HousePage() {
  const { add } = useHomeImprovementEdits("2027");
  return (
    <button
      onClick={() => add.mutate({ year: 2027, description: "Roof", cost: 1 })}
    >
      Add
    </button>
  );
}

function renderPage(page: React.ReactNode) {
  render(
    <Providers>
      <UserProvider user={{ name: "Test", role: "admin" }}>{page}</UserProvider>
    </Providers>,
  );
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("after a successful save", () => {
  it("a figure on screen that the card doesn't name is refreshed", async () => {
    renderPage(
      <>
        <HousePage />
        <Figure />
      </>,
    );
    await screen.findByText("figure 0");
    click("Add");
    expect(await screen.findByText("figure 1")).toBeInTheDocument();
  });

  it("a figure on a closed page is asked for only when it opens again", async () => {
    function Pages() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <HousePage />
          <button onClick={() => setOpen(!open)}>Switch</button>
          {open && <Figure />}
        </>
      );
    }
    renderPage(<Pages />);
    await screen.findByText("figure 0");
    click("Switch");
    click("Add");
    await waitFor(() => expect(server.improvements).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.figureReads).toBe(1);
    click("Switch");
    expect(await screen.findByText("figure 1")).toBeInTheDocument();
  });

  it("a save that waits is pending until the figures are in, others aren't", async () => {
    function Saves() {
      const waits = trpc.assets.addHomeImprovement.useMutation({
        meta: { waitsForRefresh: true },
      });
      const plain = trpc.assets.deleteHomeImprovement.useMutation();
      return (
        <>
          <button
            onClick={() =>
              waits.mutate({ year: 2027, description: "Roof", cost: 1 })
            }
          >
            Waits
          </button>
          <button onClick={() => plain.mutate({ id: 1 })}>Plain</button>
          <p>{`waits ${waits.status}, plain ${plain.status}`}</p>
        </>
      );
    }
    renderPage(
      <>
        <Saves />
        <Figure />
      </>,
    );
    await screen.findByText("figure 0");
    let open = () => {};
    figureGate = new Promise((resolve) => (open = resolve));
    click("Waits");
    await waitFor(() => expect(server.figureReads).toBe(2));
    expect(screen.getByText("waits pending, plain idle")).toBeInTheDocument();
    click("Plain");
    await screen.findByText("waits pending, plain success");
    open();
    await screen.findByText("waits success, plain success");
    expect(screen.getByText("figure 0")).toBeInTheDocument();
  });
});

describe("a save no figure reads", () => {
  it("a tab choice refreshes no figure", async () => {
    function Tabs() {
      const [tab, setTab] = useViewChoice<string>("test_tab", "a");
      return <button onClick={() => setTab("b")}>{`tab ${tab}`}</button>;
    }
    renderPage(
      <>
        <Tabs />
        <Figure />
      </>,
    );
    await screen.findByText("figure 0");
    click("tab a");
    await waitFor(() => expect(server.settings).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.figureReads).toBe(1);
  });

  it("a visit that records a milestone refreshes no figure", async () => {
    function Milestones() {
      useFirstReached([], { isDemoOnly: false });
      return null;
    }
    renderPage(
      <>
        <Milestones />
        <Figure />
      </>,
    );
    await screen.findByText("figure 0");
    await waitFor(() => expect(server.recorded).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.figureReads).toBe(1);
  });
});
