/** Performance table → per-person Roth basis cell. Invented data only. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  BasisCell,
  BasisTotalCell,
  parseBasisEditField,
} from "@/components/performance/basis-cell";
import type { AccountRow } from "@/components/performance/types";

const row = {
  basisByOwner: [
    {
      ownerPersonId: 1,
      ownerName: "Alice",
      contributionBasis: 100,
      conversionBasis: 10,
    },
    {
      ownerPersonId: 2,
      ownerName: "Bob",
      contributionBasis: 200,
      conversionBasis: 0,
    },
  ],
} as Pick<AccountRow, "basisByOwner"> as AccountRow;

const props = {
  editValue: "",
  onEditValueChange: vi.fn(),
  onSaveEdit: vi.fn(),
  onKeyDown: vi.fn(),
};

describe("BasisCell", () => {
  it("names each person and edits one person's figure", () => {
    const onStartEdit = vi.fn();
    render(
      <table>
        <tbody>
          <tr>
            <BasisCell
              row={row}
              field="conversionBasis"
              editable
              editingField={null}
              onStartEdit={onStartEdit}
              {...props}
            />
          </tr>
        </tbody>
      </table>,
    );
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button")[1]!);
    expect(onStartEdit).toHaveBeenCalledWith("conversionBasis:2", 0);
  });

  it("a year's total adds each person's figure, and shows a dash with none recorded", () => {
    const account = (owners: AccountRow["basisByOwner"]) =>
      ({
        contributionBasis: (owners ?? []).reduce(
          (sum, o) => sum + o.contributionBasis,
          0,
        ),
        basisByOwner: owners,
      }) as Pick<
        AccountRow,
        "contributionBasis" | "basisByOwner"
      > as AccountRow;
    const owner = (contributionBasis: number) => ({
      ownerPersonId: 1,
      ownerName: "Alice",
      contributionBasis,
      conversionBasis: 0,
    });
    const { rerender } = render(
      <table>
        <tbody>
          <tr>
            <BasisTotalCell
              accounts={[account([owner(0)]), account([owner(1000)])]}
              field="contributionBasis"
            />
          </tr>
        </tbody>
      </table>,
    );
    expect(screen.getByRole("cell").textContent).toBe("$1,000.00");
    rerender(
      <table>
        <tbody>
          <tr>
            <BasisTotalCell accounts={[]} field="contributionBasis" />
          </tr>
        </tbody>
      </table>,
    );
    expect(screen.getByRole("cell").textContent).toBe("—");
  });

  it("parses the edit field back to the person", () => {
    expect(parseBasisEditField("contributionBasis:7")).toEqual({
      field: "contributionBasis",
      ownerPersonId: 7,
    });
    expect(parseBasisEditField("endingBalance")).toBeNull();
  });
});
