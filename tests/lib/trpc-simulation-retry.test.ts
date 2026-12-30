/**
 * A failed Simulation is not sent again on its own: each retry would be a whole new run (a Coast
 * FIRE search would start over). The page shows the error and a way to try again. Other queries
 * keep the client's retries.
 */
import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { withoutSimulationRetry } from "@/lib/trpc";

/** A tRPC query's key, as @trpc/react-query builds it. */
const keyOf = (path: string) => [path.split("."), { input: {}, type: "query" }];

describe("withoutSimulationRetry", () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: 3 } },
  });
  withoutSimulationRetry(client);
  const retryOf = (path: string) =>
    client.defaultQueryOptions({ queryKey: keyOf(path) }).retry;

  it.each([
    "projection.computeSimulation",
    "projection.computeCoastFireSimulation",
    "projection.computeCoastFireProbe",
    "projection.computeStrategyComparison",
    "projection.computeStrategyAnalysis",
  ])("%s is not retried", (path) => {
    expect(retryOf(path)).toBe(false);
  });

  it("a query that runs no Simulation keeps the client's retries", () => {
    expect(retryOf("projection.computeProjection")).toBe(3);
    expect(retryOf("projection.getSimulationProgress")).toBe(3);
  });
});
