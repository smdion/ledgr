import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { StoredProblem } from "@/lib/config/stored-problems";
import { renderWithApp } from "../helpers/render-with-app";
import { resetTrpcMock, setMutationResult, setQuery } from "./trpc-mock";

// Once a backup has gone in, the Versions page names the saved values its plan
// can't use, each with the screen that sets it again, and the links it
// cleared, until dismissed.

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const problem: StoredProblem = {
  record: 'Retirement Profile "Main plan"',
  problem:
    'the spending strategy is saved as "abc", which isn\'t a choice in Ledgr',
  fix: "retirement",
};
const linkNote = { table: "savings_goals", column: "parent_goal_id", rows: 2 };
const LINK_LINE = "savings goals, parent goal id (2 rows)";

async function renderPage() {
  const { VersionsContent } =
    await import("@/app/(dashboard)/versions/versions-content");
  return renderWithApp(<VersionsContent />, { role: "admin" });
}

describe("Versions page: what a restored backup needs", () => {
  beforeEach(() => {
    resetTrpcMock();
    refresh.mockClear();
    setQuery("version.list", [
      {
        id: 4,
        name: "Spring",
        description: null,
        versionType: "manual",
        schemaVersion: "0017",
        tableCount: 80,
        totalRows: 100,
        sizeEstimateBytes: 2048,
        createdAt: "2026-04-01T12:00:00.000Z",
        createdBy: "test",
      },
    ]);
    setQuery("version.getRetention", { retentionCount: 30 });
    setQuery("version.listRestoreDataLoss", []);
    setQuery("version.listStoredProblems", []);
  });
  afterEach(() => vi.unstubAllGlobals());

  async function restore(linkNotes: (typeof linkNote)[] = []) {
    setMutationResult("version.restore", {
      restoredTables: 80,
      restoredRows: 100,
      linkNotes,
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    fireEvent.click(
      screen.getByLabelText("Create backup of current state before restoring"),
    );
    fireEvent.change(screen.getByPlaceholderText("Spring"), {
      target: { value: "Spring" },
    });
    const confirm = within(screen.getByRole("dialog")).getByRole("button", {
      name: "Restore",
    });
    await act(async () => fireEvent.click(confirm));
  }

  it("says nothing before a restore", async () => {
    setQuery("version.listStoredProblems", [problem]);
    await renderPage();
    expect(screen.queryByText(/Restored\./)).toBeNull();
  });

  it("names the one setting to set again, and Dismiss clears it", async () => {
    setQuery("version.listStoredProblems", [problem]);
    await restore();
    expect(screen.getByText("Restored. One setting needs you.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Profiles → Retirement" });
    expect(link.closest("p")!.textContent).toBe(
      'Retirement Profile "Main plan": the spending strategy is saved as "abc", which isn\'t a choice in Ledgr. The plan’s pages wait until you choose it again on Profiles → Retirement.',
    );
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/Restored\./)).toBeNull();
  });

  it("gives each of several its own link", async () => {
    setQuery("version.listStoredProblems", [
      problem,
      {
        record: 'Salary Profile "Pay"',
        problem: "the salary for Acme is saved in a form Ledgr can't read",
        fix: "salary",
      },
    ]);
    await restore();
    expect(screen.getByText("Restored. 2 settings need you.")).toBeTruthy();
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual([
      'Retirement Profile "Main plan": the spending strategy is saved as "abc", which isn\'t a choice in Ledgr. Choose it again on Profiles → Retirement.',
      'Salary Profile "Pay": the salary for Acme is saved in a form Ledgr can\'t read. Enter it again on Profiles → Salary.',
    ]);
  });

  it("lists the links a restore cleared, and Dismiss clears them", async () => {
    await restore([linkNote]);
    expect(await screen.findByText(/links were cleared/)).toBeTruthy();
    expect(screen.getByText(/parent goal id/).textContent).toBe(LINK_LINE);
    expect(screen.queryByText(/Restored\./)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/parent goal id/)).toBeNull();
  });

  it("redraws the layout once, and shows nothing after a clean restore", async () => {
    await restore();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("names an import's too", async () => {
    setQuery("version.listStoredProblems", [problem]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          ok: true,
          restoredTables: 80,
          restoredRows: 100,
          linkNotes: [linkNote],
        }),
      }),
    );
    const { container } = await renderPage();
    const input =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(['{"tables":{}}'], "backup.json");
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.change(screen.getByPlaceholderText("IMPORT"), {
      target: { value: "IMPORT" },
    });
    const confirm = within(screen.getByRole("dialog")).getByRole("button", {
      name: "Import",
    });
    await act(async () => fireEvent.click(confirm));
    await waitFor(() =>
      expect(screen.getByText("Restored. One setting needs you.")).toBeTruthy(),
    );
    expect(screen.getByText(/parent goal id/).textContent).toBe(LINK_LINE);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
