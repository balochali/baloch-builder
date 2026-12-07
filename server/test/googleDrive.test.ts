import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  DAY_MS,
  authUrl,
  backupToDrive,
  isDue,
  nextBackupAt,
  pack,
  readConfig,
  unpack,
  updateConfig,
} from "../src/googleDrive";

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "bb-drive-"));
  process.env.DRIVE_CONFIG_FILE = path.join(dir, "config.json");
});
afterEach(async () => {
  vi.unstubAllGlobals();
  delete process.env.DRIVE_CONFIG_FILE;
  await rm(dir, { recursive: true, force: true });
});

it("packs the database, version note and documents into one file and unpacks them", async () => {
  const dump = path.join(dir, "baloch-20261207-070000-1.dump");
  await writeFile(dump, Buffer.from("PGDMP fake database"));
  await writeFile(dump + ".json", JSON.stringify({ version: "0.1.0" }));
  await mkdir(path.join(dump + ".files", "project-1"), { recursive: true });
  await writeFile(path.join(dump + ".files", "project-1", "plan.pdf"), Buffer.alloc(70_000, 7));
  await writeFile(path.join(dump + ".files", "empty.txt"), "");
  const packed = path.join(dir, "out.bbak");
  expect(await pack(dump, packed)).toBeGreaterThan(0);

  const restored = path.join(dir, "restored", "baloch-20261207-070000-1.dump");
  await mkdir(path.dirname(restored), { recursive: true });
  await unpack(packed, restored);
  expect((await readFile(restored)).toString()).toBe("PGDMP fake database");
  expect(JSON.parse(await readFile(restored + ".json", "utf8")).version).toBe("0.1.0");
  expect(await readFile(path.join(restored + ".files", "project-1", "plan.pdf"))).toEqual(
    Buffer.alloc(70_000, 7),
  );
  expect((await readdir(restored + ".files")).sort()).toEqual(["empty.txt", "project-1"]);
  expect(await readdir(path.dirname(restored))).not.toContain(path.basename(restored) + ".raw");
});

it("refuses a file that is not a Baloch Builder backup", async () => {
  const { createGzip } = await import("node:zlib");
  const { pipeline } = await import("node:stream/promises");
  const { Readable } = await import("node:stream");
  const { createWriteStream } = await import("node:fs");
  const bad = path.join(dir, "bad.bbak");
  await pipeline(
    Readable.from([Buffer.from("hello world, not a backup")]),
    createGzip(),
    createWriteStream(bad),
  );
  await expect(unpack(bad, path.join(dir, "x.dump"))).rejects.toThrow(
    /not a Baloch Builder backup/,
  );
});

it("is due every 24 hours, only when switched on and connected, and waits an hour after a failure", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const hours = (h: number) => new Date(now - h * 3600_000).toISOString();
  expect(isDue({ auto: false, refreshToken: "t" }, now)).toBe(false);
  expect(isDue({ auto: true }, now)).toBe(false);
  expect(isDue({ auto: true, refreshToken: "t" }, now)).toBe(true);
  expect(isDue({ auto: true, refreshToken: "t", lastBackupAt: hours(23) }, now)).toBe(false);
  expect(isDue({ auto: true, refreshToken: "t", lastBackupAt: hours(25) }, now)).toBe(true);
  expect(
    isDue(
      { auto: true, refreshToken: "t", lastBackupAt: hours(25), lastAttemptAt: hours(0.5) },
      now,
    ),
  ).toBe(false);
  expect(nextBackupAt({ auto: true, refreshToken: "t", lastBackupAt: hours(2) }, now)).toBe(
    new Date(now - 2 * 3600_000 + DAY_MS).toISOString(),
  );
  expect(nextBackupAt({ auto: false, refreshToken: "t" }, now)).toBeNull();
});

it("asks Google only for its own Drive files, with a one-time PKCE challenge", () => {
  const url = new URL(
    authUrl(
      "id.apps.googleusercontent.com",
      "http://127.0.0.1:3217/api/drive/callback",
      "abc",
      "st",
    ),
  );
  expect(url.searchParams.get("scope")).toBe(
    "openid email https://www.googleapis.com/auth/drive.file",
  );
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect(url.searchParams.get("access_type")).toBe("offline");
  expect(url.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:3217/api/drive/callback");
});

it("uploads a fresh backup to the Drive folder, keeps history and removes the local upload file", async () => {
  await updateConfig(() => ({
    clientId: "id.apps.googleusercontent.com",
    clientSecret: "secret-value",
    refreshToken: "refresh",
    auto: true,
  }));
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push(`${init.method ?? "GET"} ${url.split("?")[0]}`);
      if (url.startsWith("https://oauth2.googleapis.com/token"))
        return Response.json({ access_token: "access" });
      if (url.startsWith("https://www.googleapis.com/drive/v3/files?q=") && url.includes("folder"))
        return Response.json({ files: [] });
      if (url.startsWith("https://www.googleapis.com/drive/v3/files?fields=id"))
        return Response.json({ id: "folder-1" });
      if (url.startsWith("https://www.googleapis.com/upload/"))
        return new Response(null, { status: 200, headers: { location: "https://upload.test/s" } });
      if (url === "https://upload.test/s")
        return Response.json({
          id: "file-1",
          name: "baloch-20261207-070000-1.bbak",
          size: String((init.body as Buffer).length),
          createdTime: "2026-12-07T07:00:00Z",
        });
      if (url.startsWith("https://www.googleapis.com/drive/v3/files?q="))
        return Response.json({ files: [] });
      throw new Error("unexpected " + url);
    }),
  );
  const name = "baloch-20261207-070000-1.dump";
  const result = await backupToDrive(
    dir,
    async () => {
      await writeFile(path.join(dir, name), "PGDMP");
      return name;
    },
    "manual",
  );
  expect(result.name).toBe("baloch-20261207-070000-1.bbak");
  expect(calls).toContain("PUT https://upload.test/s");
  const config = await readConfig();
  expect(config.folderId).toBe("folder-1");
  expect(config.lastBackupAt).toBeTruthy();
  expect(config.history?.[0]).toMatchObject({ ok: true, kind: "manual", name: result.name });
  expect((await readdir(dir)).filter((f) => f.endsWith(".upload"))).toEqual([]);
});

it("records a friendly reason when Google sign-in has expired", async () => {
  await updateConfig(() => ({ clientId: "id", clientSecret: "s", refreshToken: "old" }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ error: "invalid_grant" }, { status: 400 })),
  );
  await expect(backupToDrive(dir, async () => "x.dump", "automatic")).rejects.toThrow(
    /sign-in has expired/,
  );
  const config = await readConfig();
  expect(config.history?.[0]).toMatchObject({ ok: false, kind: "automatic" });
  expect(config.lastAttemptAt).toBeTruthy();
  expect(config.lastBackupAt).toBeUndefined();
});
