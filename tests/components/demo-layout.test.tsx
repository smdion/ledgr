/** /demo exists only on a demo-only server; a household install answers 404. */
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));

import DemoLayout from "@/app/demo/layout";

afterEach(() => vi.unstubAllEnvs());

it("answers 404 on a household install, and shows the chooser on a demo-only server", async () => {
  vi.stubEnv("DEMO_ONLY", undefined);
  await expect(DemoLayout({ children: "chooser" })).rejects.toThrow("404");
  vi.stubEnv("DEMO_ONLY", "true");
  expect(await DemoLayout({ children: "chooser" })).toBe("chooser");
});
