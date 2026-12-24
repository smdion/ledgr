/**
 * A save refused because its row was deleted reloads the page's data, so the deleted row
 * leaves the screen. The real Providers run against a stubbed fetch.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { Providers } from "@/app/providers";
import { trpc } from "@/lib/trpc";

afterEach(() => {
  vi.unstubAllGlobals();
});

function Page() {
  const debts = trpc.debts.list.useQuery();
  const payOff = trpc.debts.markPaidOff.useMutation();
  return (
    <>
      <p>{debts.data ? `${debts.data.length} debts` : "Loading"}</p>
      <button onClick={() => payOff.mutate({ id: 1, date: "2026-01-05" })}>
        Paid off
      </button>
    </>
  );
}

describe("Providers on a save of a deleted row", () => {
  it("reloads the list that still shows it", async () => {
    const t = initTRPC.create();
    const stored = [{ id: 1 }];
    const router = t.router({
      debts: t.router({
        list: t.procedure.query(() => [...stored]),
        markPaidOff: t.procedure.mutation(() => {
          throw new TRPCError({ code: "NOT_FOUND", message: "Debt not found" });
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
    vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <Providers>
        <Page />
      </Providers>,
    );
    expect(await screen.findByText("1 debts")).toBeInTheDocument();
    stored.pop();
    fireEvent.click(screen.getByRole("button", { name: "Paid off" }));
    expect(await screen.findByText("0 debts")).toBeInTheDocument();
  });
});
