import { test } from "@playwright/test";
import { expectStrictPolicyOn } from "./content-security-policy";
import { useOwnRateLimitBucket } from "./rate-limit-bucket";

// Each page renders per request with its own nonce, and the browser runs
// all of its scripts under a policy without 'unsafe-inline'. The sign-in
// page's and a signed-in page's checks are in auth-flow.spec.ts (the
// non-demo project).
test.describe("Content Security Policy", () => {
  useOwnRateLimitBucket(test, "content-security-policy");

  for (const path of [
    "/",
    "/budget",
    "/retirement",
    "/settings",
    "/demo",
    "/no-such-page",
  ]) {
    test(`${path} runs every script under the nonce policy`, async ({
      page,
    }) => {
      await expectStrictPolicyOn(page, path);
    });
  }
});
