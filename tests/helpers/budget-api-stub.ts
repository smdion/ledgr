/**
 * `@/lib/budget-api` with no budget app chosen, no client and nothing
 * cached, for a test whose routers read it but never sync:
 *
 *   vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));
 */
import { vi } from "vitest";

export const getActiveBudgetApi = vi.fn().mockResolvedValue("none");
export const cacheGet = vi.fn().mockResolvedValue(null);
export const getClientForService = vi.fn().mockResolvedValue(null);
