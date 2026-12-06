import { useEffect, useState, type ReactNode } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  ClipboardCopy,
  Database,
  FolderOpen,
  HardDriveDownload,
  History,
  Info,
  RefreshCw,
  RotateCcw,
  Tag,
} from "lucide-react";
import { api } from "@/data/api";
import { toneStyle } from "@/lib/tone";
type Status = {
  version: string;
  dataFolder: string;
  database: string;
  logPath: string;
  backups: { name: string; size: number }[];
};
const size = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="st-fact">
      <span className="st-fact-icon">{icon}</span>
      <div>
        <small>{label}</small>
        <b title={value}>{value}</b>
      </div>
    </div>
  );
}

/** Backup, restore and data-folder tools. They only work inside the installed Windows app. */
export function DesktopData() {
  const desktop = isTauri();
  const [status, setStatus] = useState<Status>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState(""),
    [confirm, setConfirm] = useState(""),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!desktop) return;
    let live = true;
    void api<{ token: string }>("desktop-authorize", "POST", {})
      .then(({ token }) => invoke<Status>("desktop_data", { action: "status", token }))
      .then((value) => {
        if (live) setStatus(value);
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [desktop]);
  async function run(action: string) {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const { token } = await api<{ token: string }>("desktop-authorize", "POST", {});
      const result = await invoke("desktop_data", {
        action,
        token,
        name: selected,
        confirmation: confirm,
      });
      if (action === "diagnostics") {
        await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
        setCopied(true);
      }
      if (action === "restore") {
        window.location.reload();
        return;
      }
      setStatus(await invoke<Status>("desktop_data", { action: "status", token }));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const devOnly = !desktop || /unavailable in development/i.test(error);
  const ready = Boolean(status) && !devOnly;
  const last = status?.backups[0];
  return (
    <section className="pt-panel st-panel st-backup" style={toneStyle("cyan")}>
      <div className="pt-panel-head">
        <span className="pt-icon">
          <HardDriveDownload size={18} />
        </span>
        <div>
          <h2>Backup and restore</h2>
          <p>
            Backups are available in the installed Windows app. They copy the whole database to the
            app's data folder.
          </p>
        </div>
        {ready && (
          <button className="st-ghost" disabled={busy} onClick={() => void run("status")}>
            <RefreshCw size={14} /> Refresh data status
          </button>
        )}
      </div>

      {devOnly && (
        <p className="st-info">
          <Info size={16} aria-hidden />
          <span>
            <b>Backups are switched off in this copy.</b> They work in the installed Baloch Builder
            app on Windows. Open it there to back up or restore your records.
          </span>
        </p>
      )}

      <div className="st-facts-grid">
        <Fact icon={<Tag size={16} />} label="App version" value={status?.version ?? "—"} />
        <Fact
          icon={<History size={16} />}
          label="Last backup"
          value={last ? `${last.name} (${size(last.size)})` : ready ? "No backups yet" : "—"}
        />
        <Fact
          icon={<FolderOpen size={16} />}
          label="Data folder"
          value={status?.dataFolder ?? "—"}
        />
        <Fact icon={<Database size={16} />} label="Database" value={status?.database ?? "—"} />
      </div>

      <h4 className="st-group">
        <b>1</b> Keep a copy
      </h4>
      <div className="st-actions-grid">
        <button
          disabled={busy || !ready}
          onClick={() => void run("backup")}
          style={toneStyle("emerald")}
        >
          <span className="st-choice-icon">
            <HardDriveDownload size={18} />
          </span>
          <span className="st-choice-text">
            <b>Back up now</b>
            <small>Saves a full copy of all records</small>
          </span>
        </button>
        <button
          disabled={busy || !ready}
          onClick={() => void run("open")}
          style={toneStyle("amber")}
        >
          <span className="st-choice-icon">
            <FolderOpen size={18} />
          </span>
          <span className="st-choice-text">
            <b>Open folder</b>
            <small>See the backup files in Windows</small>
          </span>
        </button>
        <button
          disabled={busy || !ready}
          onClick={() => void run("diagnostics")}
          style={toneStyle("slate")}
        >
          <span className="st-choice-icon">
            <ClipboardCopy size={18} />
          </span>
          <span className="st-choice-text">
            <b>{copied ? "Copied" : "Copy diagnostics"}</b>
            <small>For support if something goes wrong</small>
          </span>
        </button>
      </div>

      <h4 className="st-group st-group-danger">
        <b>2</b> Restore an old backup
      </h4>
      <div className="st-restore">
        <p>
          Restoring replaces the current records. A safety backup is saved first. You will sign in
          again afterwards.
        </p>
        <div className="st-fields">
          <label className="st-field">
            <span className="st-label">Backup to restore</span>
            <span className="st-input">
              <History size={16} />
              <select
                value={selected}
                disabled={!ready}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">Choose a backup</option>
                {status?.backups.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name} ({size(b.size)})
                  </option>
                ))}
              </select>
            </span>
          </label>
          <label className="st-field">
            <span className="st-label">Type RESTORE</span>
            <span className="st-input">
              <RotateCcw size={16} />
              <input
                value={confirm}
                disabled={!ready}
                placeholder="RESTORE"
                onChange={(e) => setConfirm(e.target.value)}
              />
            </span>
          </label>
        </div>
        <div className="st-savebar">
          <button
            className="projects-primary st-danger-fill"
            disabled={busy || !ready || !selected || confirm !== "RESTORE"}
            onClick={() => void run("restore")}
          >
            <RotateCcw size={15} /> Restore backup
          </button>
        </div>
      </div>
      {busy && (
        <p role="status" className="st-notice">
          Working… please keep this window open.
        </p>
      )}
      {error && !devOnly && (
        <p role="alert" className="st-notice is-bad">
          {error}
        </p>
      )}
    </section>
  );
}
