import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import pg from "pg";
// Never fall back to the runtime credentials for DDL.
export const ownerPool = new pg.Pool({
  connectionString: process.env.OWNER_DATABASE_URL,
  connectionTimeoutMillis: 5000,
});
// Raised when an applied migration no longer matches the shipped file.
export class MigrationModifiedError extends Error {
  constructor(readonly migration: string) {
    super(`Migration modified: ${migration}`);
    this.name = "MigrationModifiedError";
  }
}
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
// Windows checkouts turn LF into CRLF, so hash the text with LF line endings only.
// Hashes of the raw LF and CRLF files are still accepted for databases created
// before this rule, by builds made on either kind of machine.
export function migrationChecksums(sql: string) {
  const text = sql.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const normalized = sha256(text);
  return {
    normalized,
    accepted: new Set([normalized, sha256(sql), sha256(text.replace(/\n/g, "\r\n"))]),
  };
}
export async function migrate() {
  if (!process.env.OWNER_DATABASE_URL)
    throw new Error("OWNER_DATABASE_URL is required for migrations");
  const c = await ownerPool.connect();
  try {
    const identity = await c.query("SELECT current_user");
    if (identity.rows[0].current_user !== "baloch_owner")
      throw new Error("Migrations require baloch_owner; run scripts/init-database.mjs first");
    await c.query("SELECT pg_advisory_lock(782104)");
    await c.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const dir =
      process.env.MIGRATIONS_DIR ?? fileURLToPath(new URL("../migrations/", import.meta.url));
    for (const name of (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort()) {
      const sql = await readFile(`${dir}/${name}`, "utf8");
      const { normalized: checksum, accepted } = migrationChecksums(sql);
      const existing = await c.query("SELECT checksum FROM schema_migrations WHERE name=$1", [
        name,
      ]);
      if (existing.rowCount) {
        const stored = existing.rows[0].checksum;
        if (!accepted.has(stored)) throw new MigrationModifiedError(name);
        if (stored !== checksum)
          await c.query("UPDATE schema_migrations SET checksum=$2 WHERE name=$1", [name, checksum]);
        continue;
      }
      await c.query("BEGIN");
      try {
        await c.query(sql);
        await c.query("INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)", [
          name,
          checksum,
        ]);
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      }
    }
  } finally {
    await c.query("SELECT pg_advisory_unlock(782104)");
    c.release();
  }
}
if (!process.env.BALOCH_INSTALLED_DATA && process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await migrate();
  } finally {
    await ownerPool.end();
  }
}
