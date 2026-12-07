import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  BadgeCheck,
  CalendarClock,
  Cloud,
  CloudOff,
  CloudUpload,
  Database,
  FileArchive,
  FolderLock,
  HardDrive,
  History,
  KeyRound,
  Link2,
  LogIn,
  LogOut,
  Pencil,
  PowerOff,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Timer,
  XCircle,
} from "lucide-react";
import { api } from "@/data/api";
import { toneStyle } from "@/lib/tone";
import { Tile } from "@/features/projects/PartnerCards";
import { Footer, Section, SalesDialog, friendlyError } from "@/features/projects/Sales";
import { Choices, Panel, SField, Steps } from "./Settings";
import "./drive-look.css";

export type DriveHistory = {
  at: string;
  kind: "manual" | "automatic" | "restore";
  ok: boolean;
  name?: string;
  size?: number;
  message?: string;
};
export type DriveStatus = {
  desktop: boolean;
  clientId: string;
  hasSecret: boolean;
  connected: boolean;
  email: string;
  auto: boolean;
  lastBackupAt: string | null;
  nextBackupAt: string | null;
  history: DriveHistory[];
  files: { id: string; name: string; size: number; createdTime: string }[] | null;
  driveError: string;
  keep: number;
  redirectUri: string;
};
type Drive = { data?: DriveStatus; error: string; refresh: () => void };

export const fileSize = (bytes?: number) =>
  bytes === undefined
    ? "—"
    : bytes >= 1024 * 1024 * 1024
      ? `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
      : bytes >= 1024 * 1024
        ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
        : `${Math.max(1, Math.round(bytes / 1024))} KB`;
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
/** "3 hours ago", "in 21 hours", "just now". */
export function fromNow(iso: string, now = Date.now()) {
  const diff = Date.parse(iso) - now;
  const minutes = Math.round(Math.abs(diff) / 60000);
  if (minutes < 2) return diff > 0 ? "within minutes" : "just now";
  const [n, unit] =
    minutes < 60
      ? [minutes, "minute"]
      : minutes < 48 * 60
        ? [Math.round(minutes / 60), "hour"]
        : [Math.round(minutes / 1440), "day"];
  const text = `${n} ${unit}${n === 1 ? "" : "s"}`;
  return diff > 0 ? `in ${text}` : `${text} ago`;
}

/** Asks the installed Windows app to run a backup job (it owns the database tools). */
async function desktop(action: "drive-backup" | "drive-restore") {
  const { token } = await api<{ token: string }>("desktop-authorize", "POST", {});
  return invoke<{ name?: string; size?: number }>("desktop_data", {
    action,
    token,
    confirmation: action === "drive-restore" ? "RESTORE" : undefined,
  });
}

/** The four boxes shown above the Settings tabs while the Backup tab is open. */
export function BackupBoxes({ drive }: { drive: Drive }) {
  const d = drive.data;
  const latest = d?.files?.[0];
  const ok = d?.history.find((h) => h.ok && h.kind !== "restore");
  return (
    <div className="pt-summary st-summary dr-summary">
      <Tile
        tone="emerald"
        icon={<CloudUpload size={18} />}
        label="Last backup"
        value={!d ? "…" : d.lastBackupAt ? fromNow(d.lastBackupAt) : "Never"}
        hint={
          d?.lastBackupAt
            ? `${dateTime(d.lastBackupAt)} · ${ok?.kind === "automatic" ? "automatic" : "by hand"}`
            : "Press Back up now to make the first one"
        }
      />
      <Tile
        tone="violet"
        icon={<CalendarClock size={18} />}
        label="Next backup"
        value={!d ? "…" : d.nextBackupAt ? fromNow(d.nextBackupAt) : "Automatic is off"}
        hint={
          d?.nextBackupAt
            ? `${dateTime(d.nextBackupAt)} · while the app is open`
            : d?.connected
              ? "Turn it on in step 2 below"
              : "Connect Google Drive first"
        }
      />
      <Tile
        tone={d?.driveError ? "rose" : "sky"}
        icon={d?.connected ? <Cloud size={18} /> : <CloudOff size={18} />}
        label="Google Drive"
        value={
          !d ? "…" : !d.connected ? "Not connected" : d.driveError ? "Needs attention" : "Connected"
        }
        hint={
          !d
            ? "Checking"
            : d.driveError
              ? d.driveError
              : d.connected
                ? d.email || "Signed in"
                : "Do step 1 below, it takes two minutes"
        }
      />
      <Tile
        tone="amber"
        icon={<HardDrive size={18} />}
        label="Backup size"
        value={latest ? fileSize(latest.size) : "—"}
        hint={
          d?.files
            ? `${d.files.length} ${d.files.length === 1 ? "backup" : "backups"} on Drive (newest ${d.keep} kept)`
            : "Database and documents together"
        }
      />
    </div>
  );
}

function Notice({ text, bad }: { text: string; bad?: boolean }) {
  if (!text) return null;
  return (
    <p role={bad ? "alert" : "status"} className={"st-notice" + (bad ? " is-bad" : "")}>
      {bad ? <AlertTriangle size={16} aria-hidden /> : <BadgeCheck size={16} aria-hidden />}
      {text}
    </p>
  );
}

function Connect({ d, refresh }: { d: DriveStatus; refresh: () => void }) {
  const [editing, setEditing] = useState(false),
    [clientId, setClientId] = useState(d.clientId),
    [secret, setSecret] = useState(""),
    [waiting, setWaiting] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState<{ text: string; bad?: boolean }>({ text: "" });
  // While Google sign-in is open in the browser, look every 3 seconds for up to 5 minutes.
  const looking = waiting && !d.connected;
  useEffect(() => {
    if (!looking) return;
    const tick = setInterval(refresh, 3000);
    const stop = setTimeout(() => setWaiting(false), 5 * 60_000);
    return () => {
      clearInterval(tick);
      clearTimeout(stop);
    };
  }, [looking, refresh]);

  async function saveKeys() {
    setBusy(true);
    setMessage({ text: "" });
    try {
      await api("drive/client", "PUT", { clientId, clientSecret: secret || undefined });
      setSecret("");
      setEditing(false);
      setMessage({ text: "Keys saved. Now press Sign in with Google." });
      refresh();
    } catch (e) {
      setMessage({ text: friendlyError(e), bad: true });
    } finally {
      setBusy(false);
    }
  }
  async function signIn() {
    setMessage({ text: "" });
    try {
      const { url } = await api<{ url: string }>("drive/connect", "POST", {});
      if (isTauri()) {
        const { openUrl } = await import("@tauri-apps/plugin-opener");
        await openUrl(url);
      } else window.open(url, "_blank", "noopener");
      setWaiting(true);
    } catch (e) {
      setMessage({ text: friendlyError(e), bad: true });
    }
  }
  async function disconnect() {
    setBusy(true);
    try {
      await api("drive/disconnect", "POST", {});
      setMessage({ text: "Google Drive was disconnected. Backups already on Drive stay there." });
      refresh();
    } catch (e) {
      setMessage({ text: friendlyError(e), bad: true });
    } finally {
      setBusy(false);
    }
  }

  const showKeys = editing || !d.clientId || !d.hasSecret;
  return (
    <>
      {d.connected && !editing ? (
        <div className="dr-connected">
          <span className="dr-connected-icon">
            <Cloud size={20} />
          </span>
          <div>
            <b>Connected to {d.email || "your Google account"}</b>
            <small>
              Backups go to the folder <em>Baloch Builder Backups</em> in this Google Drive.
            </small>
          </div>
          <div className="dr-row-actions">
            <button
              type="button"
              className="st-ghost"
              disabled={busy}
              onClick={() => void signIn()}
            >
              <LogIn size={14} /> Sign in again
            </button>
            <button
              type="button"
              className="st-ghost"
              disabled={busy}
              onClick={() => setEditing(true)}
            >
              <Pencil size={14} /> Change keys
            </button>
            <button
              type="button"
              className="st-ghost dr-danger"
              disabled={busy}
              onClick={() => void disconnect()}
            >
              <LogOut size={14} /> Disconnect
            </button>
          </div>
        </div>
      ) : (
        <div className="dr-connect">
          {showKeys ? (
            <form
              className="dr-keys"
              onSubmit={(e) => {
                e.preventDefault();
                void saveKeys();
              }}
            >
              <p className="dr-sub">
                <strong>a</strong> Paste the two keys from Google (see “How to get the keys” on the
                right).
              </p>
              <div className="st-fields">
                <SField
                  label="Client ID"
                  icon={<KeyRound size={16} />}
                  value={clientId}
                  onChange={setClientId}
                  placeholder="1234-abcd.apps.googleusercontent.com"
                  wide
                />
                <SField
                  label="Client secret"
                  icon={<FolderLock size={16} />}
                  type="password"
                  value={secret}
                  onChange={setSecret}
                  placeholder={d.hasSecret ? "Saved. Leave empty to keep it" : "GOCSPX-…"}
                  wide
                />
              </div>
              <div className="dr-inline">
                <button
                  className="projects-primary"
                  disabled={busy || !clientId.trim() || (!secret.trim() && !d.hasSecret)}
                >
                  <KeyRound size={15} /> Save keys
                </button>
                {editing && (
                  <button type="button" className="st-ghost" onClick={() => setEditing(false)}>
                    Cancel
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div className="dr-keys-saved">
              <KeyRound size={16} />
              <span>
                Keys saved for{" "}
                <strong>{d.clientId.split("-")[0]}…apps.googleusercontent.com</strong>
              </span>
              <button type="button" className="st-ghost" onClick={() => setEditing(true)}>
                <Pencil size={14} /> Change
              </button>
            </div>
          )}
          <p className="dr-sub">
            <strong>{showKeys ? "b" : "a"}</strong> Sign in with the Google account whose Drive
            should keep the backups.
          </p>
          <button
            type="button"
            className="dr-google"
            disabled={!d.clientId || !d.hasSecret || looking}
            onClick={() => void signIn()}
          >
            <span className="dr-g">G</span>
            {looking ? "Waiting for Google…" : "Sign in with Google"}
          </button>
          {looking && (
            <p className="st-info dr-waiting">
              <RefreshCw size={16} aria-hidden className="dr-spin" />
              <span>
                Your web browser opened Google. Choose your account and press <strong>Allow</strong>
                . This page updates by itself when you are done.
              </span>
            </p>
          )}
        </div>
      )}
      <Notice text={message.text} bad={message.bad} />
    </>
  );
}

function RestoreDialog({
  latest,
  close,
}: {
  latest: { name: string; size: number; createdTime: string };
  close: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <SalesDialog
      title="Restore the latest backup?"
      subtitle="This replaces every record in the app with the copy saved on Google Drive."
      icon={<RotateCcw size={18} />}
      tone="rose"
      size="medium"
      close={() => !busy && close()}
    >
      <div className="st-dialog-body">
        <Section n={1} title="The backup that comes back">
          <div className="dr-restore-card">
            <FileArchive size={22} />
            <div>
              <strong>{dateTime(latest.createdTime)}</strong>
              <small>
                {fromNow(latest.createdTime)} · {fileSize(latest.size)} · {latest.name}
              </small>
            </div>
          </div>
        </Section>
        <Section n={2} title="What happens">
          <ul className="dr-what">
            <li>
              <AlertTriangle size={15} /> Anything entered after this backup is removed.
            </li>
            <li>
              <ShieldCheck size={15} /> A safety copy of today's records is saved on this computer
              first, so you can go back.
            </li>
            <li>
              <LogIn size={15} /> Everyone signs in again, with the passwords from the backup.
            </li>
            <li>
              <Timer size={15} /> It can take a few minutes. Keep the app open.
            </li>
          </ul>
        </Section>
        {busy && (
          <p role="status" className="st-info">
            <RefreshCw size={16} className="dr-spin" aria-hidden />
            <span>Downloading and restoring… please keep this window open.</span>
          </p>
        )}
        {error && <Notice text={error} bad />}
      </div>
      <Footer reason={busy ? "Restoring…" : "Make sure nobody else is entering records."}>
        <button type="button" className="projects-secondary" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="projects-primary st-danger-fill dr-danger-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await desktop("drive-restore");
              window.location.reload();
            } catch (e) {
              setError(String(e));
              setBusy(false);
            }
          }}
        >
          <RotateCcw size={15} /> Yes, replace my records
        </button>
      </Footer>
    </SalesDialog>
  );
}

const kindLabel = { manual: "By hand", automatic: "Automatic", restore: "Restore" } as const;
const kindTone = { manual: "sky", automatic: "violet", restore: "amber" } as const;

function HistoryTable({ history }: { history: DriveHistory[] }) {
  return (
    <Panel
      tone="indigo"
      icon={<History size={18} />}
      title="Backup history"
      hint="Every backup and restore on this computer, newest first."
      className="dr-history"
    >
      {history.length ? (
        <div className="st-table-wrap">
          <table className="st-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Type</th>
                <th>Result</th>
                <th>File on Google Drive</th>
                <th style={{ textAlign: "right" }}>Size</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h, i) => (
                <tr key={h.at + i}>
                  <td>
                    <strong>{dateTime(h.at)}</strong>
                    <small className="dr-cell-note">{fromNow(h.at)}</small>
                  </td>
                  <td>
                    <span className="st-pill" style={toneStyle(kindTone[h.kind])}>
                      {h.kind === "restore" ? (
                        <RotateCcw />
                      ) : h.kind === "automatic" ? (
                        <Timer />
                      ) : (
                        <CloudUpload />
                      )}
                      {kindLabel[h.kind]}
                    </span>
                  </td>
                  <td>
                    {h.ok ? (
                      <span className="st-pill" style={toneStyle("emerald")}>
                        <BadgeCheck /> {h.kind === "restore" ? "Restored" : "Saved"}
                      </span>
                    ) : (
                      <span className="dr-failed">
                        <span className="st-pill" style={toneStyle("rose")}>
                          <XCircle /> Failed
                        </span>
                        <small>{h.message}</small>
                      </span>
                    )}
                  </td>
                  <td className="dr-file">{h.name ?? "—"}</td>
                  <td style={{ textAlign: "right" }}>{h.size ? fileSize(h.size) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="pt-empty-line">No backups yet. They will be listed here.</p>
      )}
    </Panel>
  );
}

/** Settings > Backup: Google Drive backup with an automatic 24-hour copy and a restore. */
export function DriveBackup({ drive }: { drive: Drive }) {
  const d = drive.data;
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState<{ text: string; bad?: boolean }>({ text: "" }),
    [restoring, setRestoring] = useState(false);
  if (!d)
    return (
      <p role={drive.error ? "alert" : "status"} className="pt-empty-line">
        {drive.error || "Loading backup settings…"}
      </p>
    );
  const latest = d.files?.[0];
  const canRun = d.desktop && d.connected;

  async function setAuto(auto: boolean) {
    try {
      await api("drive/auto", "PUT", { auto });
      drive.refresh();
    } catch (e) {
      setMessage({ text: friendlyError(e), bad: true });
    }
  }
  async function backupNow() {
    setBusy(true);
    setMessage({ text: "" });
    try {
      const r = await desktop("drive-backup");
      setMessage({ text: `Backup saved to Google Drive (${fileSize(r.size)}).` });
    } catch (e) {
      setMessage({ text: String(e), bad: true });
    } finally {
      setBusy(false);
      drive.refresh();
    }
  }

  return (
    <>
      <div className="st-grid dr-grid">
        <Panel
          tone="sky"
          icon={<CloudUpload size={18} />}
          title="Back up to Google Drive"
          hint="The whole database and every uploaded document, saved in your own Google Drive."
        >
          {!d.desktop && (
            <p className="st-info">
              <AlertTriangle size={16} aria-hidden />
              <span>
                <b>Backing up and restoring work in the installed Windows app.</b> You can connect
                Google Drive here, but press Back up now on the computer where Baloch Builder is
                installed.
              </span>
            </p>
          )}

          <h4 className="st-group">
            <b>1</b> Connect Google Drive
            {d.connected && <span className="dr-done">Done</span>}
          </h4>
          <Connect d={d} refresh={drive.refresh} />

          <h4 className="st-group">
            <b>2</b> Automatic backup
            {d.auto && <span className="dr-done">On</span>}
          </h4>
          <Choices<"on" | "off">
            label="Automatic backup"
            value={d.auto ? "on" : "off"}
            disabled={!d.connected}
            onChange={(v) => void setAuto(v === "on")}
            options={[
              {
                value: "on",
                title: "Every 24 hours",
                hint: "A new backup each day while the app is open",
                icon: <Timer size={18} />,
                tone: "violet",
              },
              {
                value: "off",
                title: "Off",
                hint: "Only when I press Back up now",
                icon: <PowerOff size={18} />,
                tone: "slate",
              },
            ]}
          />

          <h4 className="st-group">
            <b>3</b> Back up now
          </h4>
          <div className="st-actions-grid dr-actions">
            <button
              type="button"
              disabled={busy || !canRun}
              onClick={() => void backupNow()}
              style={toneStyle("emerald")}
            >
              <span className="st-choice-icon">
                {busy ? <RefreshCw size={18} className="dr-spin" /> : <CloudUpload size={18} />}
              </span>
              <span className="st-choice-text">
                <b>{busy ? "Backing up…" : "Back up now"}</b>
                <small>
                  {busy
                    ? "Copying the database and documents to Google Drive. Keep the app open."
                    : "Saves everything to Google Drive straight away"}
                </small>
              </span>
            </button>
            <div className="dr-what-saved">
              <span>
                <Database size={15} /> All records
              </span>
              <span>
                <FileArchive size={15} /> All documents
              </span>
              <span>
                <ShieldCheck size={15} /> Users and settings
              </span>
            </div>
          </div>
          <Notice text={message.text} bad={message.bad} />

          <h4 className="st-group st-group-danger">
            <b>4</b> Restore the latest backup
          </h4>
          <div className="dr-restore">
            <div className="dr-restore-card">
              <FileArchive size={22} />
              <div>
                {latest ? (
                  <>
                    <b>Latest on Google Drive: {dateTime(latest.createdTime)}</b>
                    <small>
                      {fromNow(latest.createdTime)} · {fileSize(latest.size)}
                    </small>
                  </>
                ) : (
                  <>
                    <b>No backup on Google Drive yet</b>
                    <small>
                      {d.connected
                        ? "Press Back up now to make one."
                        : "Connect Google Drive first."}
                    </small>
                  </>
                )}
              </div>
              <button
                type="button"
                className="projects-primary st-danger-fill dr-danger-button"
                disabled={!canRun || !latest || busy}
                onClick={() => setRestoring(true)}
              >
                <RotateCcw size={15} /> Restore latest backup
              </button>
            </div>
            <small className="dr-restore-note">
              Use this on a new computer, or to undo a big mistake. You are asked to confirm first.
            </small>
          </div>
        </Panel>

        <div className="st-stack">
          <Panel
            tone="teal"
            icon={<Link2 size={18} />}
            title="How to get the keys (one time)"
            hint="Google needs to know this app is yours. Takes about five minutes, and it is free."
            className="st-aside"
          >
            <Steps
              items={[
                <>
                  Open <strong>console.cloud.google.com</strong> and sign in. Make a new project
                  called <em>Baloch Builder</em>.
                </>,
                <>
                  Search for <strong>Google Drive API</strong> and press <strong>Enable</strong>.
                </>,
                <>
                  Open <strong>Google Auth Platform</strong>. Fill in the app name and your email.
                  Choose <strong>External</strong>, then under <strong>Audience</strong> press{" "}
                  <strong>Publish app</strong> (otherwise Google signs you out every 7 days).
                </>,
                <>
                  Open <strong>Clients</strong>, press <strong>Create client</strong>, choose{" "}
                  <strong>Desktop app</strong>, and press Create.
                </>,
                <>
                  Copy the <strong>Client ID</strong> and <strong>Client secret</strong> into step
                  1. Keep a copy of them too: you need them again on a new computer.
                </>,
              ]}
            />
          </Panel>
          <Panel
            tone="amber"
            icon={<ShieldCheck size={18} />}
            title="Good to know"
            hint="Your backups stay in your own Google account."
            className="st-aside"
          >
            <ul className="dr-facts">
              <li>The app can only see the files it made itself, not the rest of your Drive.</li>
              <li>
                Automatic backups run while Baloch Builder is open. If it was closed, the backup
                runs a few minutes after you open it.
              </li>
              <li>The newest {d.keep} backups are kept on Drive. Older ones are deleted.</li>
              <li>
                New computer? Install the app, connect the same Google account with the same keys,
                then press Restore latest backup.
              </li>
            </ul>
          </Panel>
        </div>
      </div>

      <HistoryTable history={d.history} />
      {restoring && latest && <RestoreDialog latest={latest} close={() => setRestoring(false)} />}
    </>
  );
}
