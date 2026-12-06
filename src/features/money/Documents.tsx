import { useRef, useState, type DragEvent } from "react";
import {
  Archive,
  ArchiveRestore,
  Camera,
  CloudUpload,
  Download,
  FileBadge,
  FileCheck2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  IdCard,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Receipt,
  ScrollText,
  Search,
  Stamp,
  Table2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/data/api";
import { friendlyError } from "@/features/projects/Sales";
import { formatDate } from "@/lib/dates";
import { toneStyle, type Tone } from "@/lib/tone";
import { Line, Tile } from "@/features/projects/PartnerCards";
import { useApi } from "./MoneyUI";
import "@/features/projects/partners-look.css";
import "@/features/projects/spending-look.css";
import "@/features/projects/sales-look.css";
import "./documents-look.css";

export type DocumentRow = {
  id: string;
  projectCode: string | null;
  projectName: string | null;
  parcelId: string | null;
  partyName: string | null;
  category: string;
  name: string;
  size: number;
  notes: string;
  archived: boolean;
  createdAt: string;
};
const categoryInfo: { name: string; tone: Tone; icon: LucideIcon; hint: string }[] = [
  { name: "Agreement", tone: "indigo", icon: ScrollText, hint: "Sale, partner or thekedar deals" },
  { name: "Registry / title", tone: "violet", icon: FileBadge, hint: "Registry, fard, transfer" },
  { name: "Map / plan", tone: "sky", icon: MapIcon, hint: "Site maps and drawings" },
  { name: "Approval / NOC", tone: "teal", icon: Stamp, hint: "Approvals and NOCs" },
  { name: "Receipt", tone: "emerald", icon: Receipt, hint: "Money received or paid" },
  { name: "Invoice / bill", tone: "orange", icon: FileSpreadsheet, hint: "Supplier bills" },
  { name: "ID / CNIC", tone: "rose", icon: IdCard, hint: "Identity cards" },
  { name: "Photo", tone: "pink", icon: Camera, hint: "Site and progress photos" },
  { name: "Other", tone: "slate", icon: FileText, hint: "Anything else" },
];
const categories = categoryInfo.map((c) => c.name);
const info = (name: string) => categoryInfo.find((c) => c.name === name) ?? categoryInfo[8];
const groups = {
  papers: ["Agreement", "Registry / title", "Approval / NOC"],
  money: ["Receipt", "Invoice / bill"],
  pictures: ["Map / plan", "Photo"],
};
const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Could not read " + file.name));
    reader.readAsDataURL(file);
  });
export async function downloadDocument(id: string) {
  const doc = await api<{ name: string; contentType: string; content: string }>(`documents/${id}`);
  const bytes = Uint8Array.from(atob(doc.content), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: doc.contentType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = doc.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const fileSize = (bytes: number) =>
  !bytes
    ? "0 KB"
    : bytes >= 1024 * 1024
      ? (bytes / 1024 / 1024).toFixed(1) + " MB"
      : Math.max(1, Math.round(bytes / 1024)) + " KB";
/** File kind from its extension, for the coloured badge on each card. */
function fileKind(name: string): { label: string; tone: Tone; icon: LucideIcon } {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return { label: "PDF", tone: "rose", icon: FileText };
  if (["jpg", "jpeg", "png", "gif", "webp", "heic", "bmp"].includes(ext))
    return { label: ext.toUpperCase(), tone: "teal", icon: FileImage };
  if (["xls", "xlsx", "csv"].includes(ext))
    return { label: ext.toUpperCase(), tone: "emerald", icon: FileSpreadsheet };
  if (["doc", "docx", "txt", "rtf"].includes(ext))
    return { label: ext.toUpperCase(), tone: "indigo", icon: FileText };
  return { label: ext ? ext.toUpperCase().slice(0, 4) : "FILE", tone: "slate", icon: FileCheck2 };
}

function DocumentsSummary({ rows }: { rows: DocumentRow[] }) {
  const live = rows.filter((d) => !d.archived);
  const count = (names: string[]) => live.filter((d) => names.includes(d.category)).length;
  const latest = live
    .map((d) => d.createdAt)
    .sort()
    .pop();
  const per = (names: string[]) =>
    names.map((n) => (
      <Line key={n} label={n} value={String(live.filter((d) => d.category === n).length)} />
    ));
  return (
    <div className="pt-summary">
      <Tile
        tone="slate"
        icon={<FolderOpen size={18} />}
        label="All documents"
        value={String(live.length)}
        hint={latest ? `Last added ${formatDate(latest.slice(0, 10))}` : "Nothing uploaded yet"}
      >
        <ul className="pt-lines">
          <Line label="Space used" value={fileSize(live.reduce((s, d) => s + d.size, 0))} />
          <Line label="Kinds of paper" value={String(new Set(live.map((d) => d.category)).size)} />
        </ul>
      </Tile>
      <Tile
        tone="indigo"
        icon={<ScrollText size={18} />}
        label="Agreements & title papers"
        value={String(count(groups.papers))}
        hint="Deals, registry and approvals"
      >
        <ul className="pt-lines">{per(groups.papers)}</ul>
      </Tile>
      <Tile
        tone="emerald"
        icon={<Receipt size={18} />}
        label="Receipts & bills"
        value={String(count(groups.money))}
        hint="Proof of money in and out"
      >
        <ul className="pt-lines">{per(groups.money)}</ul>
      </Tile>
      <Tile
        tone="sky"
        icon={<MapIcon size={18} />}
        label="Maps & photos"
        value={String(count(groups.pictures))}
        hint="Plans, drawings and site pictures"
      >
        <ul className="pt-lines">{per(groups.pictures)}</ul>
      </Tile>
    </div>
  );
}

/** List, upload, download and archive documents for a project, land or party. */
export function DocumentsPanel({
  query,
  manage,
  projects,
  parcels,
  defaults = {},
  showProject = false,
}: {
  query: string;
  manage: boolean;
  projects?: { code: string; name: string }[];
  parcels?: { id: string; name: string; projectCode: string }[];
  defaults?: { project?: string; parcelId?: string; partyId?: string };
  showProject?: boolean;
}) {
  const [archived, setArchived] = useState(false);
  const { data, error, refresh } = useApi<DocumentRow[]>(
    `documents?${query}${archived ? "&archived=1" : ""}`,
  );
  const [category, setCategory] = useState("Agreement"),
    [notes, setNotes] = useState(""),
    [project, setProject] = useState(defaults.project ?? ""),
    [parcelId, setParcelId] = useState(defaults.parcelId ?? ""),
    [status, setStatus] = useState<{ text: string; ok: boolean }>(),
    [busy, setBusy] = useState(false),
    [dragging, setDragging] = useState(false),
    [filter, setFilter] = useState(""),
    [text, setText] = useState(""),
    [view, setView] = useState<"cards" | "table">("cards");
  const input = useRef<HTMLInputElement>(null);
  const parcelName = (id: string | null) => parcels?.find((p) => p.id === id)?.name ?? "";
  const needProject = !!projects && !project;
  async function upload(files: FileList | File[] | null) {
    if (!files?.length || busy) return;
    if (needProject) {
      setStatus({ text: "Choose a project first.", ok: false });
      return;
    }
    setBusy(true);
    setStatus(undefined);
    const list = [...files];
    try {
      for (const file of list) {
        if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name} is larger than 10 MB.`);
        await api("documents", "POST", {
          project: project || undefined,
          parcelId: parcelId || undefined,
          partyId: defaults.partyId,
          category,
          name: file.name,
          contentType: file.type || "application/octet-stream",
          content: await readFile(file),
          notes,
        });
      }
      setNotes("");
      setStatus({
        text: `Uploaded ${list.length} ${list.length === 1 ? "file" : "files"} as ${category}.`,
        ok: true,
      });
      refresh();
    } catch (e) {
      setStatus({ text: friendlyError(e), ok: false });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (manage) void upload(e.dataTransfer.files);
  }
  const rows = data ?? [];
  const needle = text.trim().toLowerCase();
  const shown = rows
    .filter((d) => !filter || d.category === filter)
    .filter(
      (d) =>
        !needle ||
        [d.name, d.notes, d.category, d.projectName, d.partyName, parcelName(d.parcelId)]
          .join(" ")
          .toLowerCase()
          .includes(needle),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const present = categories.filter((c) => rows.some((d) => d.category === c));
  const chosen = info(category);
  async function toggleArchive(d: DocumentRow) {
    try {
      await api(`documents/${d.id}/archive`, "POST", { archived: !d.archived });
      refresh();
    } catch (e) {
      setStatus({ text: friendlyError(e), ok: false });
    }
  }
  const actions = (d: DocumentRow) => (
    <div className="dc-actions">
      <button
        type="button"
        className="dc-btn is-main"
        onClick={() =>
          void downloadDocument(d.id).catch((e) => setStatus({ text: friendlyError(e), ok: false }))
        }
      >
        <Download size={14} /> Download
      </button>
      {manage && (
        <button
          type="button"
          className="dc-btn"
          title={d.archived ? "Bring this document back" : "Hide this document from the list"}
          onClick={() => void toggleArchive(d)}
        >
          {d.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
          {d.archived ? "Restore" : "Archive"}
        </button>
      )}
    </div>
  );
  return (
    <section className="dc-page" style={toneStyle("slate")}>
      <div className="pt-head">
        <div>
          <h2>Documents</h2>
          <p>Keep every agreement, registry paper, receipt, map and photo in one place.</p>
        </div>
      </div>
      {data && <DocumentsSummary rows={rows} />}
      {manage && (
        <section className="pt-panel dc-upload" style={toneStyle(chosen.tone)}>
          <div className="pt-panel-head">
            <span className="pt-icon">
              <CloudUpload size={18} />
            </span>
            <div>
              <h3>Add documents</h3>
              <p>Pick what kind of paper it is, then drop the files or browse for them.</p>
            </div>
          </div>
          <div className="dc-upload-body">
            <div className="dc-upload-form">
              <span className="dc-step">
                <b>1</b> What is it?
              </span>
              <div className="dc-types" role="group" aria-label="Category">
                {categoryInfo.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    aria-pressed={category === c.name}
                    style={toneStyle(c.tone)}
                    onClick={() => setCategory(c.name)}
                    title={c.hint}
                  >
                    <c.icon size={15} />
                    {c.name}
                  </button>
                ))}
              </div>
              <span className="dc-step">
                <b>2</b> Details <small>(optional)</small>
              </span>
              <div className="dc-fields">
                {projects && (
                  <label>
                    <span>Project</span>
                    <select
                      value={project}
                      onChange={(e) => {
                        setProject(e.target.value);
                        setParcelId("");
                      }}
                    >
                      <option value="">Select project</option>
                      {projects.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {parcels && (
                  <label>
                    <span>Land parcel</span>
                    <select value={parcelId} onChange={(e) => setParcelId(e.target.value)}>
                      <option value="">Whole project</option>
                      {parcels
                        .filter((p) => !project || p.projectCode === project)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <label className="dc-note">
                  <span>Note</span>
                  <input
                    value={notes}
                    placeholder="e.g. Signed copy, page 1 to 4"
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>
              </div>
            </div>
            <label
              className={
                "dc-drop" + (dragging ? " is-over" : "") + (busy || needProject ? " is-off" : "")
              }
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={drop}
            >
              <span className="dc-step">
                <b>3</b> Add the files
              </span>
              <span className="dc-drop-icon">
                <CloudUpload size={30} />
              </span>
              <strong>
                {busy ? "Uploading…" : needProject ? "Choose a project first" : "Drop files here"}
              </strong>
              <span>
                or <u>browse your computer</u>
              </span>
              <small>
                Saved as <b>{category}</b>
                {parcelId ? " for " + parcelName(parcelId) : ""} · up to 10 MB each
              </small>
              <input
                ref={input}
                type="file"
                multiple
                aria-label="Files (up to 10 MB each)"
                disabled={busy || needProject}
                onChange={(e) => void upload(e.target.files)}
              />
            </label>
          </div>
          {status && (
            <p role="status" className={"dc-status" + (status.ok ? " is-ok" : " is-bad")}>
              {status.text}
            </p>
          )}
        </section>
      )}
      <section className="pt-panel dc-list">
        <div className="pt-panel-head">
          <span className="pt-icon">
            <FolderOpen size={18} />
          </span>
          <div>
            <h3>Saved documents</h3>
            <p>Newest first. Download a file, or archive it to hide it from this list.</p>
          </div>
          <div className="sl-switch" role="group" aria-label="Show documents as">
            <button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>
              <LayoutGrid size={14} /> Cards
            </button>
            <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>
              <Table2 size={14} /> Table
            </button>
          </div>
        </div>
        <div className="dc-pills" role="group" aria-label="Filter by type">
          <button
            type="button"
            aria-pressed={!filter}
            style={toneStyle("slate")}
            onClick={() => setFilter("")}
          >
            <FolderOpen size={14} /> All <b>{rows.length}</b>
          </button>
          {present.map((c) => {
            const meta = info(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={filter === c}
                style={toneStyle(meta.tone)}
                onClick={() => setFilter(c)}
              >
                <meta.icon size={14} /> {c} <b>{rows.filter((d) => d.category === c).length}</b>
              </button>
            );
          })}
        </div>
        <div className="sl-filterbar dc-filterbar">
          <label className="dc-search">
            <Search size={14} aria-hidden />
            <span className="sr-only">Search documents</span>
            <input
              type="search"
              placeholder="Search by name, note or land…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <label className="sl-toggle">
            <input
              type="checkbox"
              role="switch"
              checked={archived}
              onChange={(e) => setArchived(e.target.checked)}
            />
            <span aria-hidden />
            Show archived
          </label>
          <span className="sl-filter-count">
            Showing <b>{shown.length}</b> of {rows.length}
          </span>
          {(filter || text) && (
            <button
              type="button"
              className="sl-clear"
              onClick={() => {
                setFilter("");
                setText("");
              }}
            >
              <Undo2 size={14} /> Clear filters
            </button>
          )}
        </div>
        {!data ? (
          <p role={error ? "alert" : "status"}>{error || "Loading documents…"}</p>
        ) : !rows.length ? (
          <div className="pt-empty dc-empty">
            <span className="pt-icon pt-empty-icon">
              <FolderOpen size={24} />
            </span>
            <h3>No documents yet.</h3>
            <p>
              {manage
                ? "Upload the first agreement, registry paper or receipt above. It will show here as a card."
                : "Nothing has been uploaded here yet."}
            </p>
          </div>
        ) : !shown.length ? (
          <p className="pt-empty-line">No documents match these filters.</p>
        ) : view === "cards" ? (
          <div className="dc-cards">
            {shown.map((d) => {
              const meta = info(d.category);
              const kind = fileKind(d.name);
              const land = parcelName(d.parcelId);
              return (
                <article
                  key={d.id}
                  className={"dc-card" + (d.archived ? " is-off" : "")}
                  style={toneStyle(meta.tone)}
                >
                  <header>
                    <span className="dc-file" style={toneStyle(kind.tone)}>
                      <kind.icon size={22} />
                      <small>{kind.label}</small>
                    </span>
                    <div className="dc-card-title">
                      <h4 title={d.name}>{d.name}</h4>
                      <span className="sl-chip">
                        <i />
                        {d.category}
                        {d.archived ? " · Archived" : ""}
                      </span>
                    </div>
                  </header>
                  {d.notes && <p className="dc-card-note">{d.notes}</p>}
                  <ul className="dc-meta">
                    {showProject && (d.projectName || d.partyName) && (
                      <li>
                        <FolderOpen size={13} /> {d.projectName ?? d.partyName}
                      </li>
                    )}
                    {parcels && (
                      <li>
                        <MapPin size={13} /> {land || "Whole project"}
                      </li>
                    )}
                    <li>Added {formatDate(d.createdAt.slice(0, 10))}</li>
                    <li>{fileSize(d.size)}</li>
                  </ul>
                  {actions(d)}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="dc-table-wrap">
            <table className="dc-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  {showProject && <th>Project</th>}
                  {parcels && <th>Land</th>}
                  <th>Added</th>
                  <th className="num">Size</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((d) => {
                  const meta = info(d.category);
                  const kind = fileKind(d.name);
                  return (
                    <tr key={d.id} className={d.archived ? "is-off" : undefined}>
                      <td>
                        <span className="dc-name">
                          <span className="dc-file is-small" style={toneStyle(kind.tone)}>
                            <kind.icon size={15} />
                          </span>
                          <span>
                            <b>{d.name}</b>
                            {d.notes && <small>{d.notes}</small>}
                          </span>
                        </span>
                      </td>
                      <td>
                        <span className="sl-chip" style={toneStyle(meta.tone)}>
                          <i />
                          {d.category}
                        </span>
                      </td>
                      {showProject && <td>{d.projectName ?? d.partyName ?? ""}</td>}
                      {parcels && <td>{parcelName(d.parcelId) || "Whole project"}</td>}
                      <td>{formatDate(d.createdAt.slice(0, 10))}</td>
                      <td className="num">{fileSize(d.size)}</td>
                      <td>{actions(d)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
