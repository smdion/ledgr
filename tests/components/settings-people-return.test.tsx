import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

// Settings → People's "Files the return": shown for a Single, HOH or QSS return of two or more
// people, this year's or the active Retirement Profile's; unset, the primary person is selected;
// an admin's pick stores it.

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
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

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

describe("PeopleSettings: who files the return", () => {
  beforeEach(() => {
    resetTrpcMock();
    currentRole = "admin";
    setQuery("people.list", two);
  });

  it("HOH: the primary person until one is chosen; a pick stores it", () => {
    setup("HOH");
    render(<PeopleSettings />);
    const select = screen.getByRole("combobox", { name: /Files the return/ });
    expect((select as HTMLSelectElement).value).toBe("1");
    fireEvent.change(select, { target: { value: "2" } });
    expect(mutationCalls("people.setReturnFiler")).toEqual([{ personId: 2 }]);
  });

  it("shows the stored filer, and a viewer reads the name", () => {
    currentRole = "viewer";
    setup("Single", null, 2);
    render(<PeopleSettings />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Files the return: Ben")).toBeInTheDocument();
  });

  it("shown when only the Retirement Profile's return is a one-person one", () => {
    setup("MFJ", "Single");
    const { unmount } = render(<PeopleSettings />);
    expect(
      screen.getByRole("combobox", { name: /Files the return/ }),
    ).toBeInTheDocument();
    unmount();
    setup(null, "HOH");
    render(<PeopleSettings />);
    expect(
      screen.getByRole("combobox", { name: /Files the return/ }),
    ).toBeInTheDocument();
  });

  it("hidden for a joint return both ways, an unknown status and one person", () => {
    setup("MFJ", "MFJ");
    const { unmount } = render(<PeopleSettings />);
    expect(screen.queryByText(/Files the return/)).toBeNull();
    unmount();
    setup(null);
    render(<PeopleSettings />).unmount();
    expect(screen.queryByText(/Files the return/)).toBeNull();
    setQuery("people.list", [person(1, "Ann")]);
    setup("QSS", "Single");
    render(<PeopleSettings />);
    expect(screen.queryByText(/Files the return/)).toBeNull();
  });
});
