import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit } from "./db";
import {
  KEEP_ON_DRIVE,
  accessToken,
  authUrl,
  ensureFolder,
  exchangeCode,
  listDrive,
  nextBackupAt,
  pkce,
  readConfig,
  revoke,
  updateConfig,
  type DriveFile,
} from "./googleDrive";

const fail = (message: string, statusCode = 400) =>
  Object.assign(new Error(message), { statusCode });
const redirectUri = () => `http://127.0.0.1:${process.env.PORT ?? 3000}/api/drive/callback`;
/** Sign-ins waiting for Google to send the person back. Kept for ten minutes. */
const pending = new Map<string, { verifier: string; actor: string; at: number }>();
const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
function page(ok: boolean, title: string, text: string) {
  const color = ok ? "#0d9488" : "#e11d48";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escape(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,Segoe UI,sans-serif;background:linear-gradient(135deg,#eef2ff,#ccfbf1)}
main{max-width:440px;padding:34px 36px;border-radius:22px;background:#fff;box-shadow:0 20px 50px rgba(49,46,129,.15);border-top:6px solid ${color}}
h1{margin:0 0 10px;font-size:22px;color:#1e1b4b}p{margin:0;color:#475569;line-height:1.55}b{color:${color}}</style></head>
<body><main><h1>${escape(title)}</h1><p>${escape(text)}</p><p style="margin-top:14px"><b>You can close this tab and go back to Baloch Builder.</b></p></main></body></html>`;
}

export function registerDrive(app: FastifyInstance) {
  const admin = { config: { permission: "users" as const } };

  app.get("/api/drive", admin, async () => {
    const c = await readConfig();
    let files: DriveFile[] | null = null,
      driveError = "";
    if (c.refreshToken) {
      try {
        const token = await accessToken(c);
        files = await listDrive(token, await ensureFolder(token, c));
      } catch (e) {
        driveError = (e as Error).message;
      }
    }
    return {
      desktop: Boolean(process.env.BALOCH_INSTALLED_DATA),
      clientId: c.clientId ?? "",
      hasSecret: Boolean(c.clientSecret),
      connected: Boolean(c.refreshToken),
      email: c.email ?? "",
      auto: Boolean(c.auto),
      lastBackupAt: c.lastBackupAt ?? null,
      nextBackupAt: nextBackupAt(c),
      history: c.history ?? [],
      files,
      driveError,
      keep: KEEP_ON_DRIVE,
      redirectUri: redirectUri(),
    };
  });

  app.put("/api/drive/client", admin, async (r) => {
    const body = z
      .object({
        clientId: z
          .string()
          .trim()
          .regex(
            /^[\w.-]+\.apps\.googleusercontent\.com$/,
            "The Client ID ends with .apps.googleusercontent.com",
          ),
        clientSecret: z.string().trim().min(10, "Paste the Client secret").max(200).optional(),
      })
      .parse(r.body);
    const before = await readConfig();
    if (!body.clientSecret && !before.clientSecret) throw fail("Paste the Client secret");
    const changed = before.clientId !== body.clientId;
    if (changed && before.refreshToken) await revoke(before.refreshToken);
    await updateConfig((c) => {
      c.clientId = body.clientId;
      if (body.clientSecret) c.clientSecret = body.clientSecret;
      if (changed) {
        delete c.refreshToken;
        delete c.email;
        delete c.folderId;
      }
    });
    await audit(r.actor!.id, "drive_client_saved", "backup");
    return { ok: true };
  });

  app.post("/api/drive/connect", admin, async (r) => {
    const c = await readConfig();
    if (!c.clientId || !c.clientSecret) throw fail("Save the Google Client ID and secret first");
    const now = Date.now();
    for (const [key, value] of pending) if (now - value.at > 10 * 60_000) pending.delete(key);
    const { verifier, challenge, state } = pkce();
    pending.set(state, { verifier, actor: r.actor!.id, at: now });
    return { url: authUrl(c.clientId, redirectUri(), challenge, state) };
  });

  // Google sends the browser back here. It carries no app session, so the one-time
  // `state` made by /connect is the proof that an administrator started this sign-in.
  app.get("/api/drive/callback", { config: { public: true } }, async (r, reply) => {
    const q = r.query as { code?: string; state?: string; error?: string };
    const waiting = q.state ? pending.get(q.state) : undefined;
    if (q.state) pending.delete(q.state);
    reply.type("text/html; charset=utf-8").header("Cache-Control", "no-store");
    if (!waiting || Date.now() - waiting.at > 10 * 60_000)
      return reply
        .code(400)
        .send(
          page(false, "Sign-in expired", "Press Sign in with Google in Settings > Backup again."),
        );
    if (q.error || !q.code)
      return reply.send(
        page(false, "Google Drive was not connected", "Sign-in was cancelled. Nothing changed."),
      );
    try {
      const c = await readConfig();
      const { refreshToken, email } = await exchangeCode(
        c,
        q.code,
        waiting.verifier,
        redirectUri(),
      );
      if (c.refreshToken && c.refreshToken !== refreshToken) await revoke(c.refreshToken);
      await updateConfig((x) => {
        x.refreshToken = refreshToken;
        x.email = email;
        delete x.folderId;
      });
      await audit(waiting.actor, "drive_connected", "backup");
      return reply.send(
        page(
          true,
          "Google Drive is connected",
          `Backups will be saved to the "Baloch Builder Backups" folder${email ? " in " + email : ""}.`,
        ),
      );
    } catch (e) {
      return reply.send(page(false, "Google Drive was not connected", (e as Error).message));
    }
  });

  app.put("/api/drive/auto", admin, async (r) => {
    const { auto } = z.object({ auto: z.boolean() }).parse(r.body);
    const c = await readConfig();
    if (auto && !c.refreshToken) throw fail("Connect Google Drive first");
    await updateConfig((x) => {
      x.auto = auto;
    });
    await audit(r.actor!.id, auto ? "drive_auto_on" : "drive_auto_off", "backup");
    return { ok: true };
  });

  app.post("/api/drive/disconnect", admin, async (r) => {
    const c = await readConfig();
    if (c.refreshToken) await revoke(c.refreshToken);
    await updateConfig((x) => {
      delete x.refreshToken;
      delete x.email;
      delete x.folderId;
      x.auto = false;
    });
    await audit(r.actor!.id, "drive_disconnected", "backup");
    return { ok: true };
  });
}
