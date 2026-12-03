import { useRef, useState } from "react";
import { api } from "@/data/api";
import { friendlyError } from "@/features/projects/Sales";
import { Select, Text, useApi } from "./MoneyUI";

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
const categories = [
  "Agreement",
  "Registry / title",
  "Map / plan",
  "Approval / NOC",
  "Receipt",
  "Invoice / bill",
  "ID / CNIC",
  "Photo",
  "Other",
];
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
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const parcelName = (id: string | null) => parcels?.find((p) => p.id === id)?.name ?? "";
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setStatus("");
    try {
      for (const file of [...files]) {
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
      setStatus("Uploaded.");
      refresh();
    } catch (e) {
      setStatus(friendlyError(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <section className="money-section">
      {manage && (
        <div className="money-card money-form">
          <h2>Add documents</h2>
          <div className="sales-fields">
            <Select label="Category" value={category} onChange={setCategory}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
            {projects && (
              <Select
                label="Project"
                value={project}
                onChange={(v) => {
                  setProject(v);
                  setParcelId("");
                }}
              >
                <option value="">Select project</option>
                {projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </Select>
            )}
            {parcels && (
              <Select label="Land parcel" value={parcelId} onChange={setParcelId}>
                <option value="">Whole project</option>
                {parcels
                  .filter((p) => !project || p.projectCode === project)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            )}
            <Text label="Note (optional)" value={notes} onChange={setNotes} />
          </div>
          <label>
            Files (up to 10 MB each)
            <input
              ref={input}
              type="file"
              multiple
              disabled={busy || (!!projects && !project)}
              onChange={(e) => void upload(e.target.files)}
            />
          </label>
          {status && <p role="status">{status}</p>}
        </div>
      )}
      <div className="money-section-head">
        <h2>Documents</h2>
        <label>
          <input
            type="checkbox"
            checked={archived}
            onChange={(e) => setArchived(e.target.checked)}
          />{" "}
          Show archived
        </label>
      </div>
      {!data ? (
        <p role={error ? "alert" : "status"}>{error || "Loading documents…"}</p>
      ) : (
        <div className="money-table-scroll">
          <table className="money-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                {showProject && <th>Project</th>}
                {parcels && <th>Land</th>}
                <th>Added</th>
                <th className="num">Size</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.length === 0 && (
                <tr>
                  <td colSpan={7}>No documents yet.</td>
                </tr>
              )}
              {data.map((d) => (
                <tr key={d.id} className={d.archived ? "sales-void" : ""}>
                  <td>
                    {d.name}
                    {d.notes ? <small> · {d.notes}</small> : null}
                  </td>
                  <td>{d.category}</td>
                  {showProject && <td>{d.projectName ?? d.partyName ?? ""}</td>}
                  {parcels && <td>{parcelName(d.parcelId)}</td>}
                  <td>{d.createdAt.slice(0, 10)}</td>
                  <td className="num">{Math.max(1, Math.round(d.size / 1024))} KB</td>
                  <td>
                    <span className="money-row-actions">
                      <button
                        onClick={() =>
                          void downloadDocument(d.id).catch((e) => setStatus(friendlyError(e)))
                        }
                      >
                        Download
                      </button>
                      {manage && (
                        <button
                          onClick={async () => {
                            await api(`documents/${d.id}/archive`, "POST", {
                              archived: !d.archived,
                            });
                            refresh();
                          }}
                        >
                          {d.archived ? "Restore" : "Archive"}
                        </button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
