import "../../helpers/setup-mocks";
import { describe, it, expect, afterEach, vi } from "vitest";
import { applyHouseholdTimeZone } from "@/server/data/household-timezone";
import { isValidTimeZone, serverTimeZone } from "@/lib/utils/time-zone";

const original = process.env.TZ;
afterEach(() => {
  if (original === undefined) delete process.env.TZ;
  else process.env.TZ = original;
});

describe("household time zone", () => {
  it("recognizes IANA zones and rejects anything else", () => {
    expect(isValidTimeZone("America/Chicago")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone(42)).toBe(false);
  });

  it("moves server date getters to the household's day", () => {
    // 03:30 UTC on Jan 1 is still Dec 31 in Chicago.
    const instant = new Date("2027-01-01T03:30:00Z");
    applyHouseholdTimeZone("UTC");
    expect(instant.getFullYear()).toBe(2027);
    applyHouseholdTimeZone("America/Chicago");
    expect(instant.getFullYear()).toBe(2026);
    expect(instant.getDate()).toBe(31);
  });

  it("falls back to the container's zone when cleared or invalid", () => {
    applyHouseholdTimeZone("America/Chicago");
    applyHouseholdTimeZone(null);
    expect(process.env.TZ).toBe(original);
    applyHouseholdTimeZone("America/Chicago");
    applyHouseholdTimeZone("Not/AZone");
    expect(process.env.TZ).toBe(original);
  });

  it.each([
    ["America/Chicago", "America/Chicago"],
    ["", "UTC"], // set but empty
    ["America/Chicgo", "UTC"], // misspelled
  ])("with TZ %j, sends the pages the zone %s", (tz, zone) => {
    process.env.TZ = tz;
    expect(serverTimeZone()).toBe(zone);
  });

  it("clears to the container's zone in a module loaded after the start", async () => {
    // Next loads the server's start and its routes as separate copies of the module.
    applyHouseholdTimeZone("America/Chicago");
    vi.resetModules();
    const route = await import("@/server/data/household-timezone");
    route.applyHouseholdTimeZone(null);
    expect(process.env.TZ).toBe(original);
  });
});
