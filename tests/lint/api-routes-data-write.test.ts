/**
 * Every API route that writes runs its work through `dataWrite`
 * (server/data/data-write.ts), so what the process holds from before the
 * write is dropped. A new route does too, or joins EXEMPT with its reason.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const API = path.join(ROOT, "src/app/api");

const EXEMPT: Record<string, string> = {
  "trpc/[trpc]/route.ts": "trpc.ts wraps each mutation",
  "health/route.ts": "reads only",
  "health/detailed/route.ts": "reads only",
  "versions/export/route.ts": "reads only",
  "auth/[...nextauth]/route.ts": "sign-in: no household data",
  "chat/route.ts": "writes only its own question count",
};

const routes = fs
  .readdirSync(API, { recursive: true, encoding: "utf8" })
  .map((file) => file.split(path.sep).join("/"))
  .filter((file) => file.endsWith("route.ts"));

const callsDataWrite = (text: string) => /\bdataWrite\(/.test(text);
const wraps = (route: string) =>
  callsDataWrite(fs.readFileSync(path.join(API, route), "utf8"));

describe("API routes that write", () => {
  it("run their work through dataWrite", () => {
    expect(routes.filter((r) => !(r in EXEMPT) && !wraps(r))).toEqual([]);
  });

  it("the exempt list names only routes that exist and don't call it", () => {
    expect(
      Object.keys(EXEMPT).filter((r) => !routes.includes(r) || wraps(r)),
    ).toEqual([]);
  });

  it("the finder tells a planted unwrapped write from a wrapped one", () => {
    expect(callsDataWrite("export const POST = () => db.insert(t);")).toBe(
      false,
    );
    expect(callsDataWrite("export const POST = () => dataWriter(t);")).toBe(
      false,
    );
    expect(callsDataWrite("return dataWrite(async () => db.insert(t));")).toBe(
      true,
    );
  });
});
