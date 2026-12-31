/** The setup code a test's first admin types, as the server's log would show it. */
import { ensureSetupCode } from "@/server/data/setup-code";

export function setupCodeFromLog(): string {
  ensureSetupCode();
  return globalThis.ledgrSetupCode!;
}
