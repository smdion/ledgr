/** The children's birth years on Taxes: typed by an admin, saved as a list. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithApp } from "../../helpers/render-with-app";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
import { mutationCalls, resetTrpcMock } from "../trpc-mock";
import { ChildrenRow } from "@/components/taxes/children-row";

const UPSERT = "settings.appSettings.upsert";

beforeEach(() => resetTrpcMock());

function type(text: string) {
  fireEvent.click(
    screen.getByRole("button", { name: /Children's birth years/ }),
  );
  const box = screen.getByRole("textbox", { name: /Children's birth years/ });
  fireEvent.change(box, { target: { value: text } });
  fireEvent.keyDown(box, { key: "Enter" });
}

describe("ChildrenRow", () => {
  it("says when nothing is entered, and tells that from no children", () => {
    const { unmount } = renderWithApp(<ChildrenRow birthYears={null} />, {
      role: "admin",
    });
    expect(screen.getByText("Not entered")).toBeInTheDocument();
    unmount();
    renderWithApp(<ChildrenRow birthYears={[]} />, { role: "admin" });
    expect(screen.getByText("None")).toBeInTheDocument();
  });

  it.each([
    ["2014, 2017", [2014, 2017]],
    ["None", []],
  ])("saves %s as a list", async (text, value) => {
    renderWithApp(<ChildrenRow birthYears={null} />, { role: "admin" });
    type(text);
    await waitFor(() =>
      expect(mutationCalls(UPSERT)).toEqual([
        { key: "child_birth_years", value },
      ]),
    );
  });

  it("saves nothing that isn't a list of years", () => {
    renderWithApp(<ChildrenRow birthYears={null} />, { role: "admin" });
    type("12 and 9");
    expect(mutationCalls(UPSERT)).toEqual([]);
  });

  it("only an admin can edit it", () => {
    renderWithApp(<ChildrenRow birthYears={[2014]} />, { role: "viewer" });
    expect(screen.getByText("2014")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Children's birth years/ }),
    ).toBeNull();
  });
});
