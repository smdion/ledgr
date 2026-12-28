/**
 * Opens a test caller or database, runs the test on it, then cleans it up,
 * whether the test passed or threw. `createTestCaller` called with no session
 * signs in as the admin:
 *
 *   await withCaller(createTestCaller, async ({ caller, db }) => { … });
 *   await withCaller(() => createTestCaller(viewerSession), async ({ caller }) => { … });
 */
export async function withCaller<T extends { cleanup: () => void }, R>(
  open: () => Promise<T>,
  run: (opened: T) => Promise<R> | R,
): Promise<R> {
  const opened = await open();
  try {
    return await run(opened);
  } finally {
    opened.cleanup();
  }
}
