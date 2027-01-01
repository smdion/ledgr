/** The bridge's migrations: the release that converts all older data, frozen from its tag. A
 *  database that recorded every one of them, by its file's sha256, has been through it; so has a
 *  backup or a saved version labelled with the last one's tag. */
import line from "./bridge-line.json";

/** The bridge's last migration, recorded in one transaction with its conversions. */
export const BRIDGE_TAG = "0033_v0128_bridge";

export const BRIDGE_PG: ReadonlySet<string> = new Set(line.map((m) => m.pg));
export const BRIDGE_SQLITE: ReadonlySet<string> = new Set(
  line.map((m) => m.sqlite),
);
