/**
 * Tests for the scroll-edge cue: the fade shows on the side that has more,
 * and a scrolling tab strip fades on both sides.
 */
import { describe, it, expect, afterEach, afterAll } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { ScrollEdges } from "@/components/ui/scroll-edges";
import { Tabs } from "@/components/ui/tabs";

const sizes = { scrollWidth: 600, clientWidth: 300 };
const saved = Object.keys(sizes).map(
  (key) =>
    [key, Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)] as const,
);
for (const [key, value] of Object.entries(sizes)) {
  Object.defineProperty(HTMLElement.prototype, key, {
    configurable: true,
    get: () => value,
  });
}
afterEach(() => {
  document.body.innerHTML = "";
});
// Restored when the file ends, so no other file sees the stubbed sizes.
afterAll(() => {
  for (const [key, descriptor] of saved) {
    if (descriptor)
      Object.defineProperty(HTMLElement.prototype, key, descriptor);
  }
});

const fades = (root: HTMLElement) =>
  root.querySelectorAll('[aria-hidden="true"].pointer-events-none');

describe("ScrollEdges", () => {
  it("fades the right side while more is to the right", () => {
    const { container } = render(
      <ScrollEdges>
        <table />
      </ScrollEdges>,
    );
    const [fade] = fades(container);
    expect(fades(container)).toHaveLength(1);
    expect(fade!.className).toContain("right-0");
  });

  it.each(["lg", "xl"] as const)("can keep the fade below %s", (width) => {
    const { container } = render(
      <ScrollEdges fadeBelow={width}>
        <table />
      </ScrollEdges>,
    );
    expect(fades(container)[0]!.parentElement).toHaveClass(`${width}:hidden`);
  });

  it("marks the frame once scrolled, for the fixed column's shadow", () => {
    const { container } = render(
      <ScrollEdges>
        <table />
      </ScrollEdges>,
    );
    const frame = container.firstElementChild as HTMLElement;
    expect(frame).not.toHaveAttribute("data-scrolled");
    const scroller = frame.firstElementChild as HTMLElement;
    scroller.scrollLeft = 100;
    fireEvent.scroll(scroller);
    expect(frame).toHaveAttribute("data-scrolled", "true");
  });

  it("drops the fade at the end", () => {
    const { container } = render(
      <ScrollEdges>
        <table />
      </ScrollEdges>,
    );
    const frame = container.firstElementChild as HTMLElement;
    const scroller = frame.firstElementChild as HTMLElement;
    scroller.scrollLeft = 300;
    fireEvent.scroll(scroller);
    expect(fades(container)).toHaveLength(0);
  });
});

describe("Tabs on a scrolling strip", () => {
  const tabs = [
    { value: "a", label: "Alpha" },
    { value: "b", label: "Beta" },
  ] as const;

  it("fades both sides as the strip scrolls", () => {
    const { container } = render(
      <Tabs look="underline" value="a" onChange={() => {}} tabs={tabs} />,
    );
    expect(fades(container)).toHaveLength(1);
    const strip = screen.getByRole("tablist");
    strip.scrollLeft = 100;
    fireEvent.scroll(strip);
    expect(fades(container)).toHaveLength(2);
  });

  it("gives a strip that doesn't scroll no fades", () => {
    const { container } = render(
      <Tabs look="tray" value="a" onChange={() => {}} tabs={tabs} />,
    );
    expect(fades(container)).toHaveLength(0);
    expect(container.firstElementChild).toHaveAttribute("role", "tablist");
  });
});
