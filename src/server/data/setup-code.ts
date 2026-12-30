/**
 * The one-time setup code that proves whoever creates the first admin owns the server: only the
 * server's log shows it. It is never stored, and no page, procedure or error carries it. A
 * restart makes a new one, so a lost code locks nobody out.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { log } from "@/lib/logger";

/** 32 characters, without the look-alikes I, L, O and U. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** 80 random bits: too many to guess at any speed, so wrong codes need no counter of their own. */
const CODE_LENGTH = 16;

// Next loads instrumentation and the routes as separate module instances: the code logged at
// start is the one the routes compare with.
declare global {
  var ledgrSetupCode: string | undefined;
}

/** Makes this process's code and logs it, unless it has one. */
export function ensureSetupCode(): void {
  if (globalThis.ledgrSetupCode !== undefined) return;
  // 256 is a multiple of 32, so every character is equally likely.
  const code = Array.from(
    randomBytes(CODE_LENGTH),
    (byte) => ALPHABET[byte % ALPHABET.length],
  ).join("");
  globalThis.ledgrSetupCode = code;
  log("warn", "setup_code", {
    code: code.replace(/(.{4})(?=.)/g, "$1-"),
    message:
      "This install has no admin. Enter this code on the sign-in page or in first-time setup to create the first one. It works once, and a restart makes a new one.",
  });
}

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Whether `typed` is this process's code, whatever its case, spaces and dashes. */
export function isSetupCode(typed: string): boolean {
  const code = globalThis.ledgrSetupCode;
  if (code === undefined) return false;
  const plain = typed.toUpperCase().replace(/[^0-9A-Z]/g, "");
  return timingSafeEqual(digest(plain), digest(code));
}

/** The code worked: if the install ever needs a first admin again, it gets a new one. */
export function forgetSetupCode(): void {
  globalThis.ledgrSetupCode = undefined;
}
