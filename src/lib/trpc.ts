"use client";

import { createTRPCReact } from "@trpc/react-query";
import {
  httpBatchLink,
  httpBatchStreamLink,
  splitLink,
  type TRPCClientErrorLike,
} from "@trpc/client";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import type { QueryClient } from "@tanstack/react-query";
import type { AppRouter } from "@/server/routers";

export const trpc = createTRPCReact<AppRouter>();

/** The queries that run a Simulation: a retry would be a whole new run, so a failed one isn't
 *  sent again. Its error shows, with a way to try again. */
const SIMULATION_QUERIES = [
  "projection.computeSimulation",
  "projection.computeCoastFireSimulation",
  "projection.computeCoastFireProbe",
  "projection.computeStrategyComparison",
  "projection.computeStrategyAnalysis",
];

export function withoutSimulationRetry(client: QueryClient): QueryClient {
  for (const path of SIMULATION_QUERIES)
    client.setQueryDefaults([path.split(".")], { retry: false });
  return client;
}

/** The engine's queries take seconds, so they batch apart from the cheap ones. */
const isEngineQuery = (path: string) => path.startsWith("projection.compute");

/**
 * The client's links: queries stream, each result arriving when it is ready, in two batches
 * (engine queries and the rest). Mutations keep a whole-response batch, because one can set a
 * cookie (the demo profile's).
 */
export function trpcLinks(url: string) {
  return [
    splitLink<AppRouter>({
      condition: (op) => op.type === "mutation",
      true: httpBatchLink({ url }),
      // Two links alike on purpose: each one batches only its own queries.
      false: splitLink({
        condition: (op) => isEngineQuery(op.path),
        true: httpBatchStreamLink({ url }),
        false: httpBatchStreamLink({ url }),
      }),
    }),
  ];
}

/**
 * Derived tRPC I/O types; use these instead of hand-copying a procedure's shape,
 * e.g. `RouterOutputs["budget"]["updateItemAmounts"]`.
 */
export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type RouterInputs = inferRouterInputs<AppRouter>;
/** A failed query's error, for a hook that reports one of several. */
export type RouterError = TRPCClientErrorLike<AppRouter>;
