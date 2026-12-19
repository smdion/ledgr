import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

// Settings → People's Tax return section: shown, closed, for two or more people, and its read runs
// only once it is opened. Inside, "Files the return" for a Single, HOH or QSS return, this year's
// or the active Retirement Profile's; unset, the primary person is selected; an admin's pick
// stores it.

let currentRole: "admin" | "viewer" = "admin";

vi.mock("@/lib/context/user-context", () => ({
  useUser: () => ({ role: currentRole, name: "Test", permissions: [] }),
  isAdmin: (u: { role: string }) => u.role === "admin",
  canTakeStep: (u: { role: string }) => () => u.role === "admin",
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { PeopleSettings } from "@/components/settings/people";
import {
  mutationCalls,
  queryCalls,
  resetTrpcMock,
  setQuery,
} from "./trpc-mock";

const person = (id: number, name: string) => ({
  id,
  name,
  dateOfBirth: "1970-01-01",
  isPrimaryUser: id === 1,
  spousePersonId: null,
});
const two = [person(1, "Ann"), person(2, "Ben")];

/** getReturnSetup's answer: this year's status, the Retirement Profile's, the stored filer. */
function setup(
  filingStatus: string | null,
  profileFilingStatus: string | null = null,
  filerId: number | null = null,
) {
  setQuery("people.getReturnSetup", {
    filingStatus,
    profileFilingStatus,
    filerId,
  });
}

/** Renders People and opens its Tax return section. */
function renderOpen() {
  const view = render(<PeopleSettings />);
  fireEvent.click(screen.getByRole("button", { name: "Tax return" }));
  return view;
}

const NOTHING = /^Nothing to set:/;

describe("PeopleSettings: the Tax return section", () => {
  beforeEach(() => {
    resetTrpcMock();
    currentRole = "admin";
    setQuery("people.list", two);
  });

  it("starts closed, and reads the return setup only once opened", async () => {
    setup("HOH");
    render(<PeopleSettings />);
    const toggle = screen.getByRole("button", { name: "Tax return" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(queryCalls("people.getReturnSetup")).toHaveLength(0);
    fireEvent.click(toggle);
    await screen.findByRole("combobox", { name: /Files the return/ });
    expect(queryCalls("people.getReturnSetup")).not.toHaveLength(0);
  });

  it("HOH: the primary person until one is chosen; a pick stores it", async () => {
    setup("HOH");
    renderOpen();
    const select = await screen.findByRole("combobox", {
      name: /Files the return/,
    });
    expect((select as HTMLSelectElement).value).toBe("1");
    fireEvent.change(select, { target: { value: "2" } });
    expect(mutationCalls("people.setReturnFiler")).toEqual([{ personId: 2 }]);
  });

  it("shows the stored filer, and a viewer reads the name", async () => {
    currentRole = "viewer";
    setup("Single", null, 2);
    renderOpen();
    expect(
      await screen.findByText("Files the return: Ben"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("shown when only the Retirement Profile's return is a one-person one", async () => {
    setup("MFJ", "Single");
    const { unmount } = renderOpen();
    expect(
      await screen.findByRole("combobox", { name: /Files the return/ }),
    ).toBeInTheDocument();
    unmount();
    setup(null, "HOH");
    renderOpen();
    expect(
      await screen.findByRole("combobox", { name: /Files the return/ }),
    ).toBeInTheDocument();
  });

  it("a joint return of three with no pair chosen says so, with who can choose", async () => {
    const three = [...two, person(3, "Cal")];
    setQuery("people.list", three);
    setup("MFJ");
    const { unmount } = renderOpen();
    expect(
      await screen.findByText(
        /The spouses on your joint return aren't chosen\./,
      ),
    ).toHaveTextContent(/Choose each spouse in the Spouse column\.$/);
    expect(screen.queryByText(/Files the return/)).toBeNull();
    unmount();
    currentRole = "viewer";
    renderOpen();
    expect(
      await screen.findByText(/An admin can choose them\./),
    ).toBeInTheDocument();
  });

  it("no spouse note once the pair is chosen, for two people, or a one-person return", async () => {
    const paired = [
      { ...person(1, "Ann"), spousePersonId: 2 },
      { ...person(2, "Ben"), spousePersonId: 1 },
      person(3, "Cal"),
    ];
    setQuery("people.list", paired);
    setup("MFJ");
    const { unmount } = renderOpen();
    expect(await screen.findByText(NOTHING)).toBeInTheDocument();
    expect(screen.queryByText(/aren't chosen/)).toBeNull();
    unmount();
    setQuery("people.list", two);
    const second = renderOpen();
    expect(await screen.findByText(NOTHING)).toBeInTheDocument();
    expect(screen.queryByText(/aren't chosen/)).toBeNull();
    second.unmount();
    setQuery("people.list", [...two, person(3, "Cal")]);
    setup("HOH");
    renderOpen();
    await screen.findByRole("combobox", { name: /Files the return/ });
    expect(screen.queryByText(/aren't chosen/)).toBeNull();
  });

  it("nothing to set for a joint return both ways or an unknown status", async () => {
    setup("MFJ", "MFJ");
    const { unmount } = renderOpen();
    expect(await screen.findByText(NOTHING)).toBeInTheDocument();
    expect(screen.queryByText(/Files the return/)).toBeNull();
    unmount();
    setup(null);
    renderOpen();
    expect(await screen.findByText(NOTHING)).toBeInTheDocument();
    expect(screen.queryByText(/Files the return/)).toBeNull();
  });

  it("no section for one person", () => {
    setQuery("people.list", [person(1, "Ann")]);
    setup("QSS", "Single");
    render(<PeopleSettings />);
    expect(screen.queryByRole("button", { name: "Tax return" })).toBeNull();
    expect(queryCalls("people.getReturnSetup")).toHaveLength(0);
  });
});
