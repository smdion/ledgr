/**
 * One SELECT over copies of the household's tables, in a process that can reach nothing else
 * (sandbox-script.ts) and is stopped at a time or memory limit. The real database is never open
 * there, so no SQL, however it was written, can change it or read what wasn't copied.
 */
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { z } from "zod/v4";
import { log } from "@/lib/logger";
import { SANDBOX_FLAGS, SANDBOX_SCRIPT } from "./sandbox-script";

/** A value SQLite holds; missing is null, never 0. */
export type Cell = string | number | null;
export type QueryTable = { name: string; columns: string[]; rows: Cell[][] };

export type QueryResult =
  { columns: string[]; rows: Cell[][]; more: boolean } | { error: string };

const TIME_LIMIT_MS = 5_000;
/** Fits beside the server in the sample compose files' 1 GB, with one query running at a time. */
const MEMORY_LIMIT_BYTES = 256 * 1024 * 1024;
const MEMORY_CHECK_MS = 100;
/** Queries waiting their turn in this server; one more is turned away. */
const MAX_WAITING = 50;
const MAX_REPLY_BYTES = 1024 * 1024;
const PAGE_BYTES = 4096;

const replySchema = z.union([
  z.object({ error: z.string() }),
  z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))),
    more: z.boolean(),
  }),
]);

/** The process's memory in use, from Linux; null elsewhere, where the time limit alone holds. */
async function memoryOf(pid: number): Promise<number | null> {
  const [read] = await Promise.allSettled([
    readFile(`/proc/${pid}/statm`, "utf8"),
  ]);
  if (read.status === "rejected") return null;
  return Number(read.value.split(" ")[1]) * PAGE_BYTES;
}

let waiting = 0;
let last: Promise<unknown> = Promise.resolve();

/** `work` (reading the tables, then the query) once every one before it is done, so this server
 *  holds one query's copies at a time. */
export async function inTurn<T>(
  work: () => Promise<T>,
): Promise<T | { error: string }> {
  if (waiting >= MAX_WAITING)
    return { error: "Too many queries are running. Try again." };
  waiting++;
  const mine = last.then(work).finally(() => waiting--);
  last = Promise.allSettled([mine]);
  return mine;
}

/** `sql` over `tables`: its rows, or why it didn't run, in words the model can act on. */
export async function runInSandbox(
  tables: readonly QueryTable[],
  sql: string,
): Promise<QueryResult> {
  const [settled] = await Promise.allSettled([runOnce(tables, sql)]);
  if (settled.status === "fulfilled") return settled.value;
  log("error", "household_query.sandbox_failed", {
    error: String(settled.reason).slice(0, 200),
  });
  return { error: "The query couldn't run." };
}

function runOnce(
  tables: readonly QueryTable[],
  sql: string,
): Promise<QueryResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [...SANDBOX_FLAGS, "-e", SANDBOX_SCRIPT],
      // No environment: the server's holds secrets.
      { env: { NODE_ENV: "production" }, stdio: ["pipe", "pipe", "ignore"] },
    );
    // First: a process that couldn't start has no stdout, and an error nobody hears stops the
    // server.
    child.on("error", reject);
    let stopped: string | null = null;
    const stop = (why: string) => {
      stopped ??= why;
      child.kill("SIGKILL");
    };
    const chunks: Buffer[] = [];
    let size = 0;
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_REPLY_BYTES) stop("The result was too large.");
      else chunks.push(chunk);
    });
    const timer = setTimeout(
      () =>
        stop(
          `The query ran past ${TIME_LIMIT_MS / 1000} seconds and was stopped. Make it smaller.`,
        ),
      TIME_LIMIT_MS,
    );
    const memory = setInterval(() => {
      if (child.pid === undefined) return;
      void memoryOf(child.pid).then((bytes) => {
        if (bytes !== null && bytes > MEMORY_LIMIT_BYTES)
          stop("The query used too much memory and was stopped.");
      });
    }, MEMORY_CHECK_MS);
    const done = () => {
      clearTimeout(timer);
      clearInterval(memory);
    };
    child.on("error", done);
    child.on("close", () => {
      done();
      if (stopped) return resolve({ error: stopped });
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) return resolve({ error: "The query used too much memory." });
      // Not JSON: this rejects, where a throw here would stop the server.
      resolve(
        Promise.resolve(text).then((t) => replySchema.parse(JSON.parse(t))),
      );
    });
    // A process stopped mid-write closes the pipe: `close` above says why.
    child.stdin.on("error", () => undefined);
    child.stdin.end(JSON.stringify({ tables, sql }));
  });
}
