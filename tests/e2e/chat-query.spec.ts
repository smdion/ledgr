import { test, expect } from "@playwright/test";
import { signInAsBootAdmin } from "./boot-admin";

/**
 * The chat's query in the built image: the server starts its locked-down process with the
 * image's own Node (node:sqlite, --permission) and gets rows back. No question is asked, so
 * nothing goes to Anthropic: the key is made up, and saving one calls nobody. The `non-demo`
 * project runs it on scripts/ci-image-boot.sh's booted install.
 */
test("the chat's query runs in the image, and can't write", async ({
  page,
}) => {
  test.skip(
    process.env.DEMO_ONLY === "true",
    "A demo-only server keeps the chat off",
  );
  await signInAsBootAdmin(page);
  const query = async (sql: string) => {
    const input = encodeURIComponent(JSON.stringify({ sql }));
    const response = await page.request.get(
      `/api/trpc/chat.getDataRows?input=${input}`,
    );
    expect(response.status()).toBe(200);
    return (await response.json()) as { result: { data: unknown } };
  };
  const post = (path: string, data?: object) =>
    page.request.post(`/api/trpc/${path}`, { data });

  const saved = await post("chat.saveKey", { apiKey: "made-up-key-for-ci" });
  expect(saved.status()).toBe(200);
  try {
    expect(await query("select count(*) from people")).toMatchObject({
      result: { data: { rows: [[1]] } },
    });
    expect(await query("delete from people")).toMatchObject({
      result: { data: { error: expect.any(String) } },
    });
  } finally {
    await post("chat.removeKey");
  }
});
