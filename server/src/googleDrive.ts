/**
 * Google Drive backups. Shared by the API (sign-in, settings, status) and the desktop
 * command entry (backup, restore, the 24-hour automatic run). It only uses Node and fetch,
 * so it can be loaded without a database connection.
 *
 * A Drive backup is one ".bbak" file: gzip of a small header followed by the database dump,
 * its version note and every uploaded document.
 */
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { createHash, randomBytes } from "node:crypto";

export const DRIVE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/drive.file"];
export const FOLDER_NAME = "Baloch Builder Backups";
export const DAY_MS = 24 * 60 * 60 * 1000;
/** How many backups are kept on Google Drive. Older ones are deleted after each upload. */
export const KEEP_ON_DRIVE = 30;
const RETRY_AFTER_FAILURE_MS = 60 * 60 * 1000;
const HISTORY = 40;

export type DriveHistory = {
  at: string;
  kind: "manual" | "automatic" | "restore";
  ok: boolean;
  name?: string;
  size?: number;
  message?: string;
};
export type DriveConfig = {
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  email?: string;
  folderId?: string;
  auto?: boolean;
  lastBackupAt?: string;
  lastAttemptAt?: string;
  history?: DriveHistory[];
};
export type DriveFile = { id: string; name: string; size: number; createdTime: string };

export function configFile() {
  const data = process.env.BALOCH_INSTALLED_DATA;
  return data
    ? path.join(data, "config", "google-drive.json")
    : path.resolve(process.env.DRIVE_CONFIG_FILE ?? "var/google-drive.json");
}
export async function readConfig(): Promise<DriveConfig> {
  try {
    return JSON.parse(await readFile(configFile(), "utf8")) as DriveConfig;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e;
  }
}
/** Read, change and save the settings in one short step, so two writers rarely clash. */
export async function updateConfig(change: (c: DriveConfig) => DriveConfig | void) {
  const file = configFile();
  await mkdir(path.dirname(file), { recursive: true });
  const current = await readConfig();
  const next = change(current) ?? current;
  const temp = file + "." + randomBytes(4).toString("hex") + ".tmp";
  await writeFile(temp, JSON.stringify(next, null, 2), { mode: 0o600 });
  await rename(temp, file);
  return next;
}
export function addHistory(c: DriveConfig, entry: DriveHistory) {
  c.history = [entry, ...(c.history ?? [])].slice(0, HISTORY);
}

/** When the next automatic backup is due, or null when automatic backups are off. */
export function nextBackupAt(c: DriveConfig, now = Date.now()) {
  if (!c.auto || !c.refreshToken) return null;
  const due = c.lastBackupAt ? Date.parse(c.lastBackupAt) + DAY_MS : now;
  const retry = c.lastAttemptAt ? Date.parse(c.lastAttemptAt) + RETRY_AFTER_FAILURE_MS : 0;
  return new Date(Math.max(due, retry, now)).toISOString();
}
export function isDue(c: DriveConfig, now = Date.now()) {
  if (!c.auto || !c.refreshToken) return false;
  if (c.lastBackupAt && now - Date.parse(c.lastBackupAt) < DAY_MS) return false;
  if (c.lastAttemptAt && now - Date.parse(c.lastAttemptAt) < RETRY_AFTER_FAILURE_MS) return false;
  return true;
}

// ----- Google sign-in (desktop loopback flow with PKCE) -----
const base64url = (b: Buffer) => b.toString("base64url");
export function pkce() {
  const verifier = base64url(randomBytes(48));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge, state: base64url(randomBytes(24)) };
}
export function authUrl(clientId: string, redirectUri: string, challenge: string, state: string) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: DRIVE_SCOPES.join(" "),
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    access_type: "offline",
    prompt: "consent",
  }).toString();
  return u.href;
}
class DriveError extends Error {}
async function googleJson(response: Response, what: string) {
  const text = await response.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    /* plain text error */
  }
  if (!response.ok) {
    const error = body.error as { message?: string } | string | undefined;
    const reason =
      typeof error === "string"
        ? error + (body.error_description ? ": " + body.error_description : "")
        : (error?.message ?? text.slice(0, 200));
    if (reason === "invalid_grant" || String(reason).startsWith("invalid_grant"))
      throw new DriveError(
        "Google sign-in has expired or was removed. Sign in with Google again in Settings > Backup.",
      );
    if (String(reason).startsWith("invalid_client"))
      throw new DriveError("Google did not accept the Client ID or Client secret. Check them.");
    throw new DriveError(`${what} failed (${response.status}): ${reason}`);
  }
  return body;
}
async function call(url: string, init: RequestInit, what: string) {
  try {
    return await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(120_000) });
  } catch {
    throw new DriveError(`${what} failed: no internet connection or Google did not answer.`);
  }
}
export async function exchangeCode(
  c: DriveConfig,
  code: string,
  verifier: string,
  redirectUri: string,
) {
  const body = await googleJson(
    await call(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: c.clientId ?? "",
          client_secret: c.clientSecret ?? "",
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: verifier,
        }),
      },
      "Google sign-in",
    ),
    "Google sign-in",
  );
  const refreshToken = body.refresh_token as string | undefined;
  if (!refreshToken) throw new DriveError("Google did not return a lasting sign-in. Try again.");
  let email = "";
  try {
    const payload = String(body.id_token ?? "").split(".")[1] ?? "";
    email = JSON.parse(Buffer.from(payload, "base64url").toString()).email ?? "";
  } catch {
    /* email is only shown to the user */
  }
  return { refreshToken, email };
}
export async function accessToken(c: DriveConfig) {
  if (!c.refreshToken || !c.clientId)
    throw new DriveError(
      "Google Drive is not connected. Sign in with Google in Settings > Backup.",
    );
  const body = await googleJson(
    await call(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: c.clientId,
          client_secret: c.clientSecret ?? "",
          refresh_token: c.refreshToken,
          grant_type: "refresh_token",
        }),
      },
      "Google sign-in",
    ),
    "Google sign-in",
  );
  return String(body.access_token);
}
export async function revoke(token: string) {
  await call(
    "https://oauth2.googleapis.com/revoke",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    },
    "Sign out",
  ).catch(() => undefined);
}

// ----- Drive files -----
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const auth = (token: string) => ({ Authorization: "Bearer " + token });

/** Finds (or makes) the "Baloch Builder Backups" folder and remembers its id. */
export async function ensureFolder(token: string, c: DriveConfig) {
  if (c.folderId) {
    const r = await call(
      `${DRIVE}/${c.folderId}?fields=id,trashed`,
      { headers: auth(token) },
      "Find backup folder",
    );
    if (r.ok && !(await r.json()).trashed) return c.folderId;
  }
  const q = `name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const found = await googleJson(
    await call(
      `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&orderBy=createdTime`,
      { headers: auth(token) },
      "Find backup folder",
    ),
    "Find backup folder",
  );
  let id = (found.files as { id: string }[] | undefined)?.[0]?.id;
  if (!id) {
    const made = await googleJson(
      await call(
        DRIVE + "?fields=id",
        {
          method: "POST",
          headers: { ...auth(token), "Content-Type": "application/json" },
          body: JSON.stringify({
            name: FOLDER_NAME,
            mimeType: "application/vnd.google-apps.folder",
          }),
        },
        "Make backup folder",
      ),
      "Make backup folder",
    );
    id = String(made.id);
  }
  await updateConfig((x) => {
    x.folderId = id;
  });
  c.folderId = id;
  return id;
}
export async function listDrive(token: string, folderId: string): Promise<DriveFile[]> {
  const q = `'${folderId}' in parents and trashed=false and name contains '.bbak'`;
  const body = await googleJson(
    await call(
      `${DRIVE}?q=${encodeURIComponent(q)}&orderBy=createdTime desc&pageSize=100&fields=files(id,name,size,createdTime)`,
      { headers: auth(token) },
      "List backups",
    ),
    "List backups",
  );
  return ((body.files as DriveFile[] | undefined) ?? [])
    .filter((f) => /^baloch-\d{8}-\d{6}(?:-\d+)?\.bbak$/.test(f.name))
    .map((f) => ({ ...f, size: Number(f.size ?? 0) }))
    .sort((a, b) => b.name.localeCompare(a.name));
}
const CHUNK = 8 * 1024 * 1024;
/** Resumable upload in 8 MB pieces, so large document folders do not need much memory. */
export async function uploadFile(token: string, folderId: string, file: string, name: string) {
  const size = (await stat(file)).size;
  const start = await call(
    `${UPLOAD}?uploadType=resumable&fields=id,name,size,createdTime`,
    {
      method: "POST",
      headers: {
        ...auth(token),
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": "application/octet-stream",
        "X-Upload-Content-Length": String(size),
      },
      body: JSON.stringify({ name, parents: [folderId] }),
    },
    "Upload backup",
  );
  if (!start.ok) await googleJson(start, "Upload backup");
  const session = start.headers.get("location");
  if (!session) throw new DriveError("Upload backup failed: Google gave no upload address.");
  const handle = await open(file, "r");
  try {
    let offset = 0;
    for (;;) {
      const length = Math.min(CHUNK, size - offset);
      const piece = Buffer.alloc(length);
      if (length) await handle.read(piece, 0, length, offset);
      const range = size === 0 ? "bytes */0" : `bytes ${offset}-${offset + length - 1}/${size}`;
      const r = await call(
        session,
        { method: "PUT", headers: { "Content-Range": range }, body: piece },
        "Upload backup",
      );
      if (r.status === 308) {
        const done = r.headers.get("range")?.match(/-(\d+)$/);
        offset = done ? Number(done[1]) + 1 : 0;
        continue;
      }
      const body = await googleJson(r, "Upload backup");
      return { ...(body as unknown as DriveFile), size: Number(body.size ?? size) };
    }
  } finally {
    await handle.close();
  }
}
export async function downloadFile(token: string, id: string, target: string) {
  const r = await call(
    `${DRIVE}/${id}?alt=media`,
    { headers: auth(token), signal: AbortSignal.timeout(60 * 60 * 1000) },
    "Download backup",
  );
  if (!r.ok || !r.body) await googleJson(r, "Download backup");
  await pipeline(Readable.fromWeb(r.body as never), createWriteStream(target));
}
export async function deleteFile(token: string, id: string) {
  await call(`${DRIVE}/${id}`, { method: "DELETE", headers: auth(token) }, "Delete old backup");
}

// ----- One-file archive -----
type Entry = { path: string; size: number };
const MAGIC = Buffer.from("BBAK1\n");
async function walk(root: string, prefix: string, out: { file: string; entry: Entry }[]) {
  let names: string[];
  try {
    names = await readdir(root);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
    throw e;
  }
  for (const name of names.sort()) {
    const full = path.join(root, name);
    const s = await stat(full);
    if (s.isDirectory()) await walk(full, prefix + name + "/", out);
    else if (s.isFile()) out.push({ file: full, entry: { path: prefix + name, size: s.size } });
  }
}
/** Packs `<dump>`, `<dump>.json` and the `<dump>.files` folder into one gzip file. */
export async function pack(dump: string, target: string) {
  const items: { file: string; entry: Entry }[] = [
    { file: dump, entry: { path: "database.dump", size: (await stat(dump)).size } },
  ];
  try {
    items.push({
      file: dump + ".json",
      entry: { path: "meta.json", size: (await stat(dump + ".json")).size },
    });
  } catch {
    /* older backups have no version note */
  }
  await walk(dump + ".files", "files/", items);
  const header = Buffer.from(
    JSON.stringify({ created: new Date().toISOString(), entries: items.map((i) => i.entry) }),
  );
  const length = Buffer.alloc(4);
  length.writeUInt32BE(header.length);
  async function* body() {
    yield MAGIC;
    yield length;
    yield header;
    for (const item of items) yield* createReadStream(item.file);
  }
  await pipeline(Readable.from(body()), createGzip(), createWriteStream(target));
  return (await stat(target)).size;
}
const safe = (p: string) =>
  p.split("/").every((part) => part && part !== "." && part !== "..") && !/[\\:]/.test(p);
/** Unpacks a ".bbak" file into `<dump>`, `<dump>.json` and `<dump>.files`. */
export async function unpack(source: string, dump: string) {
  const raw = dump + ".raw";
  await pipeline(createReadStream(source), createGunzip(), createWriteStream(raw));
  const handle = await open(raw, "r");
  try {
    const head = Buffer.alloc(MAGIC.length + 4);
    await handle.read(head, 0, head.length, 0);
    if (!head.subarray(0, MAGIC.length).equals(MAGIC))
      throw new DriveError("This is not a Baloch Builder backup file.");
    const length = head.readUInt32BE(MAGIC.length);
    const json = Buffer.alloc(length);
    await handle.read(json, 0, length, head.length);
    const { entries } = JSON.parse(json.toString()) as { entries: Entry[] };
    if (!entries.some((e) => e.path === "database.dump"))
      throw new DriveError("The backup has no database inside.");
    await rm(dump + ".files", { recursive: true, force: true });
    let offset = head.length + length;
    for (const e of entries) {
      if (!safe(e.path)) throw new DriveError("The backup contains an unsafe file name.");
      const target =
        e.path === "database.dump"
          ? dump
          : e.path === "meta.json"
            ? dump + ".json"
            : path.join(dump + ".files", ...e.path.slice("files/".length).split("/"));
      await mkdir(path.dirname(target), { recursive: true });
      if (e.size)
        await pipeline(
          createReadStream(raw, { start: offset, end: offset + e.size - 1 }),
          createWriteStream(target),
        );
      else await writeFile(target, "");
      offset += e.size;
    }
  } finally {
    await handle.close();
    await rm(raw, { force: true });
  }
}

// ----- Whole jobs, run by the desktop command entry -----
function friendly(e: unknown) {
  return e instanceof DriveError
    ? e.message
    : "Backup to Google Drive failed: " + String((e as Error)?.message ?? e);
}
/**
 * Makes a fresh local backup with `makeLocal`, packs it with the documents and uploads it.
 * Keeps the newest {@link KEEP_ON_DRIVE} backups on Drive.
 */
export async function backupToDrive(
  folder: string,
  makeLocal: () => Promise<string>,
  kind: "manual" | "automatic",
) {
  const at = new Date().toISOString();
  let packed = "";
  try {
    const c = await readConfig();
    const token = await accessToken(c);
    const folderId = await ensureFolder(token, c);
    const name = await makeLocal();
    const driveName = name.replace(/\.dump$/, ".bbak");
    packed = path.join(folder, driveName + ".upload");
    await pack(path.join(folder, name), packed);
    const uploaded = await uploadFile(token, folderId, packed, driveName);
    const all = await listDrive(token, folderId);
    for (const old of all.slice(KEEP_ON_DRIVE)) await deleteFile(token, old.id);
    await updateConfig((x) => {
      x.lastBackupAt = at;
      x.lastAttemptAt = at;
      addHistory(x, { at, kind, ok: true, name: driveName, size: uploaded.size });
    });
    return { name: driveName, size: uploaded.size };
  } catch (e) {
    const message = friendly(e);
    await updateConfig((x) => {
      x.lastAttemptAt = at;
      addHistory(x, { at, kind, ok: false, message });
    });
    throw new Error(message, { cause: e });
  } finally {
    if (packed) await rm(packed, { force: true });
  }
}
/** Downloads the newest Drive backup into the local backups folder; returns its local name. */
export async function downloadLatest(folder: string) {
  const at = new Date().toISOString();
  try {
    const c = await readConfig();
    const token = await accessToken(c);
    const folderId = await ensureFolder(token, c);
    const latest = (await listDrive(token, folderId))[0];
    if (!latest) throw new DriveError("There is no backup on Google Drive yet.");
    const name = latest.name.replace(/\.bbak$/, ".dump");
    const download = path.join(folder, latest.name + ".download");
    try {
      await downloadFile(token, latest.id, download);
      await unpack(download, path.join(folder, name));
    } finally {
      await rm(download, { force: true });
    }
    return { name, driveName: latest.name, size: latest.size, at };
  } catch (e) {
    const message = friendly(e).replace("Backup to Google Drive failed", "Restore failed");
    await updateConfig((x) => addHistory(x, { at, kind: "restore", ok: false, message }));
    throw new Error(message, { cause: e });
  }
}
export async function recordRestore(driveName: string, size: number, at: string, error?: unknown) {
  await updateConfig((x) =>
    addHistory(x, {
      at,
      kind: "restore",
      ok: !error,
      name: driveName,
      size,
      message: error ? String((error as Error).message ?? error) : undefined,
    }),
  );
}
