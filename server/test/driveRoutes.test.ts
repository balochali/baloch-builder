import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { pool } from "../src/db";
import { readConfig } from "../src/googleDrive";
vi.mock("../src/db", () => ({ pool: { query: vi.fn() }, transaction: vi.fn(), audit: vi.fn() }));

let dir = "";
const admin = { cookie: "session=test", "x-requested-with": "BalochBuilder" };
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "bb-drive-routes-"));
  process.env.DRIVE_CONFIG_FILE = path.join(dir, "config.json");
  vi.mocked(pool.query).mockResolvedValue({
    rows: [{ id: "admin-id", email: "admin@example.test", role: "admin" }],
  } as never);
});
afterEach(async () => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  delete process.env.DRIVE_CONFIG_FILE;
  await rm(dir, { recursive: true, force: true });
});

it("saves the Google keys, then signs in through a one-time loopback callback", async () => {
  const app = await buildApp();
  try {
    expect((await app.inject({ url: "/api/drive", headers: admin })).json()).toMatchObject({
      connected: false,
      clientId: "",
      auto: false,
    });
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/api/drive/client",
          headers: admin,
          payload: { clientId: "not-a-client", clientSecret: "GOCSPX-secret-value" },
        })
      ).statusCode,
    ).toBe(400);
    const saved = await app.inject({
      method: "PUT",
      url: "/api/drive/client",
      headers: admin,
      payload: {
        clientId: "123-abc.apps.googleusercontent.com",
        clientSecret: "GOCSPX-secret-value",
      },
    });
    expect(saved.statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/api/drive/auto",
          headers: admin,
          payload: { auto: true },
        })
      ).statusCode,
    ).toBe(400);

    const { url } = (
      await app.inject({ method: "POST", url: "/api/drive/connect", headers: admin, payload: {} })
    ).json();
    const state = new URL(url).searchParams.get("state");
    // A made-up state is refused, even with a code.
    const forged = await app.inject({ url: "/api/drive/callback?code=x&state=forged" });
    expect(forged.statusCode).toBe(400);

    const idToken =
      "x." +
      Buffer.from(JSON.stringify({ email: "ali@example.test" })).toString("base64url") +
      ".y";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ refresh_token: "refresh-1", id_token: idToken })),
    );
    const back = await app.inject({ url: `/api/drive/callback?code=abc&state=${state}` });
    expect(back.statusCode).toBe(200);
    expect(back.body).toContain("Google Drive is connected");
    expect(await readConfig()).toMatchObject({
      refreshToken: "refresh-1",
      email: "ali@example.test",
    });
    // The same state cannot be used twice.
    expect(
      (await app.inject({ url: `/api/drive/callback?code=abc&state=${state}` })).statusCode,
    ).toBe(400);

    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/api/drive/auto",
          headers: admin,
          payload: { auto: true },
        })
      ).statusCode,
    ).toBe(200);
    expect((await readConfig()).auto).toBe(true);
    await app.inject({ method: "POST", url: "/api/drive/disconnect", headers: admin, payload: {} });
    const after = await readConfig();
    expect(after.refreshToken).toBeUndefined();
    expect(after.auto).toBe(false);
  } finally {
    await app.close();
  }
});

it("keeps Drive settings for the administrator only", async () => {
  vi.mocked(pool.query).mockResolvedValue({
    rows: [{ id: "u", email: "a@example.test", role: "accountant" }],
  } as never);
  const app = await buildApp();
  try {
    expect((await app.inject({ url: "/api/drive", headers: admin })).statusCode).toBe(403);
  } finally {
    await app.close();
  }
});
