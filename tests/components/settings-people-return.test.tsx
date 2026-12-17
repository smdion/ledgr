import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

// Settings → People's "Files the return": shown for this year's Single, HOH or QSS return of two
// or more people; unset, the primary person is selected; an admin's pick stores it.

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

describe("PeopleSettings: who files the return", () => {
  beforeEach(() => {
    resetTrpcMock();
    currentRole = "admin";
    setQuery("people.list", two);
  });

  it("HOH: the primary person until one is chosen; a pick stores it", () => {
    setQuery("people.getReturnSetup", { filingStatus: "HOH", filerId: null });
    render(<PeopleSettings />);
    const select = screen.getByRole("combobox", { name: /Files the return/ });
    expect((select as HTMLSelectElement).value).toBe("1");
    fireEvent.change(select, { target: { value: "2" } });
    expect(mutationCalls("people.setReturnFiler")).toEqual([{ personId: 2 }]);
  });

  it("shows the stored filer, and a viewer reads the name", () => {
    currentRole = "viewer";
    setQuery("people.getReturnSetup", { filingStatus: "Single", filerId: 2 });
    render(<PeopleSettings />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Files the return: Ben")).toBeInTheDocument();
  });

  it("hidden for a joint return, an unknown status and one person", () => {
    setQuery("people.getReturnSetup", { filingStatus: "MFJ", filerId: null });
    const { unmount } = render(<PeopleSettings />);
    expect(screen.queryByText(/Files the return/)).toBeNull();
    unmount();
    setQuery("people.getReturnSetup", { filingStatus: null, filerId: null });
    render(<PeopleSettings />).unmount();
    expect(screen.queryByText(/Files the return/)).toBeNull();
    setQuery("people.list", [person(1, "Ann")]);
    setQuery("people.getReturnSetup", { filingStatus: "QSS", filerId: null });
    render(<PeopleSettings />);
    expect(screen.queryByText(/Files the return/)).toBeNull();
  });
});
