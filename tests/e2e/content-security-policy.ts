import { expect, type Page } from "@playwright/test";

/**
 * Loads a page and checks its Content Security Policy end to end: scripts
 * need the page's nonce (no 'unsafe-inline'), every inline script carries
 * it, and the browser refused nothing.
 */
export async function expectStrictPolicyOn(page: Page, path: string) {
  const refusals: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text()))
      refusals.push(message.text());
  });
  const response = await page.goto(path);
  expect(response).not.toBeNull();
  const policy = (await response!.headerValue("content-security-policy")) ?? "";
  const scriptSources =
    policy
      .split(";")
      .map((d) => d.trim())
      .find((d) => d.startsWith("script-src "))
      ?.split(/\s+/)
      .slice(1) ?? [];
  expect(scriptSources).not.toContain("'unsafe-inline'");
  const nonce = scriptSources
    .find((s) => s.startsWith("'nonce-"))
    ?.slice("'nonce-".length, -1);
  expect(nonce).toBeTruthy();

  await page.waitForLoadState("networkidle");
  const inlineNonces = await page
    .locator("script:not([src])")
    .evaluateAll((scripts) =>
      scripts.map((s) => (s as HTMLScriptElement).nonce),
    );
  expect(inlineNonces.length).toBeGreaterThan(0);
  expect(inlineNonces.filter((n) => n !== nonce)).toEqual([]);
  expect(refusals).toEqual([]);
}
