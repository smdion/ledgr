/**
 * The one way a write to the household's data runs: every tRPC mutation (trpc.ts), every API route
 * that writes, and a write left running after its request. When it ends, finished or failed, what
 * this process holds from before it is dropped. A failed write can have stored part of its change.
 */

// Next loads pages and API routes as separate module instances, so the
// listeners sit on globalThis: a write in one reaches what the other holds.
declare global {
  var ledgrDataWriteListeners: Set<() => void> | undefined;
}

function listeners(): Set<() => void> {
  globalThis.ledgrDataWriteListeners ??= new Set();
  return globalThis.ledgrDataWriteListeners;
}

/** Runs `listener` at the end of every write. */
export function onDataWrite(listener: () => void): void {
  listeners().add(listener);
}

/** Runs `write`, then the listeners, before its caller hears the result. */
export async function dataWrite<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } finally {
    for (const listener of listeners()) listener();
  }
}
