// Packaged command entry. Secrets arrive through stdin, never command arguments.
import { readFile, readdir, mkdir, writeFile, rename, rm, cp } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import pg from "pg";
import { listBackups, pruneBackups, isNewer } from "./policies.mjs";
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const request = JSON.parse(Buffer.concat(chunks).toString());
Object.assign(process.env, request.env);
const data = process.env.BALOCH_INSTALLED_DATA;
const folder = path.join(data, "backups");
await mkdir(folder, { recursive: true });
const bin = process.env.PG_BIN;
const connect = async (database = "baloch") => {
  const u = new URL(process.env.ADMIN_DATABASE_URL);
  u.pathname = "/" + database;
  const c = new pg.Client({ connectionString: u.href });
  await c.connect();
  return c;
};
function executable(name, args) {
  const r = spawnSync(path.join(bin, name + ".exe"), args, {
    windowsHide: true,
    env: { ...process.env, PGPASSWORD: new URL(process.env.ADMIN_DATABASE_URL).password },
    encoding: "utf8",
  });
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.error) throw Error(name + " could not start: " + r.error.message);
  if (r.status !== 0) {
    const last = (r.stderr || "").trim().split(/\r?\n/).at(-1) || "exit code " + r.status;
    throw Error(name + " failed: " + last);
  }
  return r.stdout;
}
const auth = () => {
  const u = new URL(process.env.ADMIN_DATABASE_URL);
  return ["-h", "127.0.0.1", "-p", u.port, "-U", "postgres"];
};
async function backup() {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const file = "baloch-" + stamp + "-" + (Date.now() % 1000) + ".dump";
  const target = path.join(folder, file);
  executable("pg_dump", [...auth(), "-Fc", "-d", "baloch", "-f", target + ".partial"]);
  executable("pg_restore", ["--list", target + ".partial"]);
  await rename(target + ".partial", target);
  const files = path.join(data, "attachments");
  try {
    await cp(files, target + ".files", { recursive: true });
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  await writeFile(target + ".json", JSON.stringify({ version: process.env.APP_VERSION }));
  return file;
}
// Tables that hold the user's own work. Rows seeded by migrations do not count.
const ENTRY_TABLES = [
  "projects",
  "land_purchases",
  "land_sales",
  "parties",
  "vouchers",
  "journal_vouchers",
  "money_entries",
  "project_money_entries",
  "project_purchases",
  "sale_agreements",
  "documents",
  "attachments",
];
async function secureDatabase() {
  const c = await connect();
  await c.query("ALTER SCHEMA public OWNER TO baloch_owner");
  await c.query("REVOKE ALL ON SCHEMA public FROM PUBLIC");
  await c.query("REVOKE ALL ON DATABASE baloch FROM PUBLIC");
  await c.query("GRANT CONNECT ON DATABASE baloch TO baloch_app");
  await c.query("ALTER DATABASE baloch SET baloch.installed = 'true'");
  return c;
}
async function appliedMigrations(c) {
  const table = (await c.query("SELECT to_regclass('public.schema_migrations') present")).rows[0]
    .present;
  return table ? (await c.query("SELECT name, checksum FROM schema_migrations")).rows : [];
}
// An applied migration whose text differs from the shipped file means the data
// folder was made by an older test build of the app.
async function findChangedMigration(applied, files, migrationChecksums) {
  for (const row of applied) {
    if (!files.includes(row.name)) continue;
    const sql = await readFile(path.join(process.env.MIGRATIONS_DIR, row.name), "utf8");
    if (!migrationChecksums(sql).accepted.has(row.checksum)) return row.name;
  }
  return null;
}
async function countEntries(c) {
  let total = 0;
  for (const table of ENTRY_TABLES) {
    if (!(await c.query("SELECT to_regclass($1) present", ["public." + table])).rows[0].present)
      continue;
    total += Number((await c.query("SELECT count(*) n FROM public." + table)).rows[0].n);
  }
  return total;
}
// Never deletes anything: a safety backup is made, then the old database is
// renamed so the app can start on a fresh one. Data with real entries is left in place.
async function setAsideOldTestData(migration) {
  const c = await connect();
  const entries = await countEntries(c);
  await c.end();
  const saved = await backup();
  console.error(
    "Data folder was made by an older build (" + migration + " differs). Safety backup: " + saved,
  );
  if (entries > 0)
    throw Error(
      "This computer already has Baloch Builder data from an older test version, with " +
        entries +
        " saved records, so it was left untouched. A safety copy was saved as " +
        saved +
        " in the backups folder. Please contact support before continuing. (Migration changed: " +
        migration +
        ")",
    );
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
  const kept = "baloch_old_" + stamp;
  const admin = await connect("postgres");
  try {
    await admin.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='baloch' AND pid<>pg_backend_pid()",
    );
    await admin.query("ALTER DATABASE baloch RENAME TO " + kept);
    await admin.query("CREATE DATABASE baloch OWNER baloch_owner");
  } finally {
    await admin.end();
  }
  console.error("Old empty test database kept as " + kept + "; starting fresh.");
}
async function prepare() {
  const admin = await connect("postgres");
  if (
    (
      await admin.query(
        "SELECT 1 FROM pg_database WHERE datname IN ('baloch_previous','baloch_restore')",
      )
    ).rowCount
  ) {
    await admin.end();
    throw Error("Interrupted restore: preserved databases require recovery");
  }
  for (const [role, key] of [
    ["baloch_owner", "OWNER_PASSWORD"],
    ["baloch_app", "APP_PASSWORD"],
  ]) {
    const pw = process.env[key];
    if (!(await admin.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [role])).rowCount)
      await admin.query("CREATE ROLE " + role);
    const literal = (await admin.query("SELECT quote_literal($1::text) value", [pw])).rows[0].value;
    await admin.query(
      "ALTER ROLE " +
        role +
        " LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD " +
        literal,
    );
  }
  if (!(await admin.query("SELECT 1 FROM pg_database WHERE datname='baloch'")).rowCount)
    await admin.query("CREATE DATABASE baloch OWNER baloch_owner");
  await admin.end();
  const { migrate, ownerPool, migrationChecksums } = await import("../../server/src/migrate.ts");
  let c = await secureDatabase();
  let applied = await appliedMigrations(c);
  const files = (await readdir(process.env.MIGRATIONS_DIR)).filter((n) => n.endsWith(".sql"));
  const stale = await findChangedMigration(applied, files, migrationChecksums);
  if (stale) {
    await c.end();
    await setAsideOldTestData(stale);
    c = await secureDatabase();
    applied = await appliedMigrations(c);
  }
  if (applied.length && files.some((n) => !applied.some((r) => r.name === n))) await backup();
  await c.end();
  try {
    await migrate();
  } finally {
    await ownerPool.end();
  }
  const day = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  if (!(await listBackups(folder)).some((b) => b.name.startsWith("baloch-" + day))) await backup();
  await pruneBackups(folder);
}
async function restore(name) {
  if (!(await listBackups(folder)).some((b) => b.name === name))
    throw Error("Select a listed backup");
  try {
    const meta = JSON.parse(await readFile(path.join(folder, name) + ".json", "utf8"));
    if (isNewer(meta.version, process.env.APP_VERSION))
      throw Error("Backup was made by a newer app");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  await backup();
  const candidate = "baloch_restore",
    previous = "baloch_previous";
  const c = await connect("postgres");
  try {
    // Never drop a previous database: a failed earlier restore needs explicit recovery.
    if (
      (await c.query("SELECT 1 FROM pg_database WHERE datname=ANY($1)", [[candidate, previous]]))
        .rowCount
    )
      throw Error("A previous restore needs recovery; databases were preserved");
    await c.query("CREATE DATABASE " + candidate + " OWNER baloch_owner");
    try {
      executable("pg_restore", [
        ...auth(),
        "--exit-on-error",
        "-d",
        candidate,
        path.join(folder, name),
      ]);
      const verify = await connect(candidate);
      const rows = await verify.query("SELECT name FROM schema_migrations");
      const shipped = new Set(
        (await readdir(process.env.MIGRATIONS_DIR)).filter((n) => n.endsWith(".sql")),
      );
      if (rows.rows.some((r) => !shipped.has(r.name))) throw Error("Backup is from a newer app");
      await verify.query("SELECT count(*) FROM users");
      await verify.end();
    } catch (e) {
      await c.query("DROP DATABASE " + candidate + " WITH (FORCE)");
      throw e;
    }
    await c.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='baloch' AND pid<>pg_backend_pid()",
    );
    await c.query("ALTER DATABASE baloch RENAME TO " + previous);
    try {
      await c.query("ALTER DATABASE " + candidate + " RENAME TO baloch");
      const u = new URL(process.env.OWNER_DATABASE_URL);
      const { migrate, ownerPool } = await import("../../server/src/migrate.ts");
      try {
        await migrate();
      } finally {
        await ownerPool.end();
      }
      void u;
      await c.query("REVOKE ALL ON DATABASE baloch FROM PUBLIC");
      await c.query("GRANT CONNECT ON DATABASE baloch TO baloch_app");
      await c.query("ALTER DATABASE baloch SET baloch.installed = 'true'");
      const live = path.join(data, "attachments"),
        old = path.join(data, "attachments.previous");
      try {
        await rename(live, old);
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      try {
        await cp(path.join(folder, name) + ".files", live, { recursive: true });
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      await c.query("DROP DATABASE " + previous + " WITH (FORCE)");
      await rm(old, { recursive: true, force: true }).catch(() => {});
    } catch (e) {
      await c.query("DROP DATABASE IF EXISTS baloch WITH (FORCE)");
      await c.query("ALTER DATABASE " + previous + " RENAME TO baloch");
      const old = path.join(data, "attachments.previous");
      try {
        await rm(path.join(data, "attachments"), { recursive: true, force: true });
        await rename(old, path.join(data, "attachments"));
      } catch {}
      throw e;
    }
  } finally {
    await c.end();
  }
}
// Google Drive: the backup is made exactly like a local one, then packed and uploaded.
async function drive(action) {
  const google = await import("../../server/src/googleDrive.ts");
  if (action === "drive-auto" && !google.isDue(await google.readConfig())) return { skipped: true };
  if (action === "drive-backup" || action === "drive-auto") {
    const result = await google.backupToDrive(
      folder,
      backup,
      action === "drive-auto" ? "automatic" : "manual",
    );
    await pruneBackups(folder);
    return result;
  }
  if (action === "drive-restore") {
    const latest = await google.downloadLatest(folder);
    try {
      await restore(latest.name);
    } catch (e) {
      await google.recordRestore(latest.driveName, latest.size, latest.at, e);
      throw e;
    }
    await google.recordRestore(latest.driveName, latest.size, latest.at);
    return { name: latest.driveName };
  }
  throw Error("Unknown Google Drive operation");
}
try {
  if (request.action === "api") {
    await import("../../server/src/index.ts");
  } else {
    let result = {};
    if (request.action === "prepare") await prepare();
    else if (request.action === "backup") result = { name: await backup() };
    else if (request.action === "restore") await restore(request.name);
    else if (request.action === "list") result = await listBackups(folder);
    else if (request.action.startsWith("drive-")) result = await drive(request.action);
    else throw Error("Unknown operation");
    console.log(JSON.stringify(result));
  }
} catch (error) {
  let detail = String(error.message ?? error);
  let stack = String(error?.stack ?? "");
  // Hide passwords, keys and connection strings, but keep folder paths readable.
  for (const [key, value] of Object.entries(request.env))
    if (typeof value === "string" && value.length > 24 && /URL|PASSWORD|KEY|TOKEN/.test(key)) {
      stack = stack.replaceAll(value, "[REDACTED]");
      detail = detail.replaceAll(value, "[REDACTED]");
    }
  if (stack) console.error(stack.slice(0, 4000));
  console.error(detail.slice(0, 2000));
  console.error(
    "Desktop operation failed: " +
      request.action +
      ". Existing data and safety backups were preserved.",
  );
  process.exit(1);
}
