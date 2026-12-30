/** The most rows and characters of rows one query sends back. */
const MAX_ROWS = 200;
const MAX_RESULT_CHARS = 20_000;

/** Node with no permission granted: no file, program, thread, connection or name lookup. */
export const SANDBOX_FLAGS = ["--permission"] as const;

/**
 * The program the query runs in: a Node process of its own, started with `--permission`, so it
 * can't read a file, start a program, open a connection or load an extension. It reads the tables
 * and the SQL from stdin, builds them in memory, then lets SQLite do nothing but read. Kept as
 * text because that process may read no file, its own code included.
 */
export const SANDBOX_SCRIPT = `
const { DatabaseSync, constants: c } = require("node:sqlite");
const chunks = [];
process.stdin.on("data", (d) => chunks.push(d));
process.stdin.on("end", () => {
  const reply = (value) => process.stdout.write(JSON.stringify(value));
  const { tables, sql } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const db = new DatabaseSync(":memory:", {
    allowExtension: false,
    limits: { length: 1000000, sqlLength: 20000, attach: 0 },
  });
  db.exec("pragma temp_store = memory");
  const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
  db.exec("begin");
  for (const { name, columns, rows } of tables) {
    db.exec("create table " + quote(name) + " (" + columns.map(quote).join(", ") + ")");
    const insert = db.prepare(
      "insert into " + quote(name) + " values (" + columns.map(() => "?").join(", ") + ")",
    );
    for (const row of rows) insert.run(...row);
  }
  db.exec("commit");
  const reads = new Set([c.SQLITE_SELECT, c.SQLITE_READ, c.SQLITE_FUNCTION, c.SQLITE_RECURSIVE]);
  db.setAuthorizer((action) => (reads.has(action) ? c.SQLITE_OK : c.SQLITE_DENY));
  try {
    const statement = db.prepare(sql);
    const rest = sql.slice(sql.indexOf(statement.sourceSQL) + statement.sourceSQL.length);
    if (rest.replace(/--[^\\n]*|\\/\\*[^]*?\\*\\/|[;\\s]/g, "") !== "")
      return reply({ error: "Send one SELECT at a time." });
    statement.setReturnArrays(true);
    const columns = statement.columns().map((column) => column.name);
    const rows = [];
    let chars = 0;
    let more = false;
    for (const row of statement.iterate()) {
      const sent = row.map((v) =>
        typeof v === "number" ? Number(v.toPrecision(12)) : v instanceof Uint8Array ? null : v,
      );
      chars += JSON.stringify(sent).length;
      if (rows.length === ${MAX_ROWS} || chars > ${MAX_RESULT_CHARS}) {
        more = true;
        break;
      }
      rows.push(sent);
    }
    reply({ columns, rows, more });
  } catch (error) {
    reply({ error: String(error.message) });
  }
});
`;
