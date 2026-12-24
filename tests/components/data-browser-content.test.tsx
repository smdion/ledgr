/** The Data Browser asks for a table's columns and rows only once the settings list has loaded,
 *  so a browser-cached table this version doesn't list is never sent to a query that refuses it. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SK_DATA_BROWSER_TABLE } from "@/lib/constants/settings-keys";
import {
  queryOptions,
  queryRefetch,
  resetTrpcMock,
  setQuery,
  setQueryState,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/lib/context/user-context", () => ({
  useUser: () => ({ role: "admin", name: "Test", permissions: [] }),
  isAdmin: (u: { role: string }) => u.role === "admin",
}));

import { DataBrowserContent } from "@/app/(dashboard)/data-browser/data-browser-content";

const TABLE_QUERIES = [
  "dataBrowser.getColumns",
  "dataBrowser.getRows",
] as const;
const enabledOf = (path: (typeof TABLE_QUERIES)[number]) =>
  queryOptions(path).map((o) => (o as { enabled?: boolean }).enabled);

describe("Data Browser table queries", () => {
  beforeEach(() => {
    resetTrpcMock();
    localStorage.clear();
    localStorage.setItem(
      `setting:${SK_DATA_BROWSER_TABLE}`,
      JSON.stringify("newer_ledgr_table"),
    );
  });

  it("don't run on the cached table while the settings list loads", () => {
    render(<DataBrowserContent />);
    for (const path of TABLE_QUERIES)
      expect(enabledOf(path)).not.toContain(true);
  });

  it("run on the stored table once the list has loaded", () => {
    setQuery("settings.appSettings.list", [
      { key: SK_DATA_BROWSER_TABLE, value: "people" },
    ]);
    render(<DataBrowserContent />);
    for (const path of TABLE_QUERIES) expect(enabledOf(path)).toContain(true);
  });
});

describe("Data Browser load failures", () => {
  beforeEach(() => {
    resetTrpcMock();
    localStorage.clear();
    setQuery("settings.appSettings.list", [
      { key: SK_DATA_BROWSER_TABLE, value: "people" },
    ]);
  });

  it("names a failed table list and offers Retry", () => {
    setQueryState("dataBrowser.listTables", { error: new Error("boom") });
    render(<DataBrowserContent />);
    expect(
      screen.getByText("Couldn't load the table list. Try again."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(queryRefetch("dataBrowser.listTables")).toHaveBeenCalled();
  });

  it.each(["dataBrowser.getRows", "dataBrowser.getColumns"] as const)(
    "names a failed table load (%s), not an empty table",
    (path) => {
      setQuery("dataBrowser.getRows", { rows: [], totalCount: 0 });
      setQueryState(path, { error: new Error("boom") });
      render(<DataBrowserContent />);
      expect(
        screen.getByText("Couldn't load this table. Try again."),
      ).toBeTruthy();
      expect(screen.queryByText("No rows in this table")).toBeNull();
    },
  );
});
