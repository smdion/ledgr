import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { WarningBox } from "@/components/ui/warning-lines";
import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";

describe("WarningBox", () => {
  it("shows nothing with no warnings", () => {
    const { container } = render(<WarningBox warnings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows two warnings that read the same, with no duplicate-key error", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <WarningBox
        warnings={["Old loan was left out.", "Old loan was left out."]}
      />,
    );
    expect(screen.getAllByText("Old loan was left out.")).toHaveLength(2);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("gives the engine warnings box the same unique keys", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<EngineWarnings warnings={["Same note", "Same note"]} />);
    expect(screen.getAllByText("Same note")).toHaveLength(2);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
