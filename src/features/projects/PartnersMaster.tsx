import type { ReactNode } from "react";
import { PageHero } from "@/components/PageHero";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  CircleCheck,
  Clock3,
  Download,
  FileText,
  FolderKanban,
  HandCoins,
  Handshake,
  IdCard,
  Landmark,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  StickyNote,
  Upload,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  can,
  partnerProfile,
  type JournalRow,
  type MasterPartner,
  type Role,
} from "@baloch/shared";
import { api } from "@/data/api";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { formatDate } from "@/lib/dates";
import { toneStyle, type Tone } from "@/lib/tone";
import { SearchBox, StatusPills, ViewSwitch } from "@/features/money/Lands";
import { downloadFundingFile } from "./FundingUI";
import { formatSummaryPKR } from "./feasibilityFormat";
import { Line, Tile } from "./PartnerCards";
import { partnerTotals } from "./fundingView";
import { encodeAttachments } from "./projectSite";
import "./projects.css";
import "./partners-look.css";
import "./sales-look.css";
import "@/features/money/land-bank-look.css";
import "./partners-page-look.css";

export function createNamedPartner(name: string) {
  return api<MasterPartner>("partners", "POST", {
    name,
    role: "Partner",
    status: "Active",
    phone: "",
    email: "",
    address: "",
    idNumber: "",
    bankDetails: "",
    joinedDate: "",
    notes: "",
  });
}

const editorStep = (n: number, title: string, hint: string, children: ReactNode) => (
  <fieldset className="pm-step">
    <legend>
      <span className="pm-step-no">{n}</span>
      <span>
        <b>{title}</b>
        <small>{hint}</small>
      </span>
    </legend>
    <div className="pm-fields">{children}</div>
  </fieldset>
);

export function PartnerEditor({
  partner,
  close,
  onSaved,
}: {
  partner?: MasterPartner;
  close: () => void;
  onSaved: (partner: MasterPartner) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const parsed = partnerProfile.safeParse({
      ...Object.fromEntries(new FormData(event.currentTarget)),
      role: partner?.role ?? "Partner",
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api<MasterPartner>(
        partner ? `partners/${partner.id}` : "partners",
        partner ? "PUT" : "POST",
        parsed.data,
      );
      onSaved(result);
      close();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="project-detail-dialog pm-dialog">
        <div className="pm-dialog-head">
          <span className="pm-dialog-icon" aria-hidden>
            <UserPlus size={20} />
          </span>
          <div>
            <DialogTitle>{partner ? "Edit partner" : "Add partner"}</DialogTitle>
            <DialogDescription>
              Someone who puts money or land into your projects. Only the name is required.
            </DialogDescription>
          </div>
        </div>
        <form onSubmit={submit} className="pm-form">
          <fieldset className="pm-steps" disabled={busy}>
            {editorStep(
              1,
              "Who is the partner?",
              "Their name as it should appear on statements.",
              <>
                <label>
                  Name
                  <Input
                    name="name"
                    defaultValue={partner?.name}
                    required
                    autoFocus
                    maxLength={120}
                    placeholder="e.g. Ahmed Khan"
                  />
                </label>
                <label>
                  Role
                  <Input readOnly value={partner?.role ?? "Partner"} />
                </label>
                <label>
                  Status
                  <select name="status" defaultValue={partner?.status ?? "Active"}>
                    <option>Active</option>
                    {partner?.role !== "Owner" && <option>Exited</option>}
                  </select>
                </label>
                <label>
                  Joined date
                  <Input name="joinedDate" type="date" defaultValue={partner?.joinedDate} />
                </label>
              </>,
            )}
            {editorStep(
              2,
              "How to reach them",
              "Optional. Useful when you share statements or need their ID.",
              <>
                <label>
                  Phone
                  <Input name="phone" defaultValue={partner?.phone} type="tel" maxLength={120} />
                </label>
                <label>
                  Email
                  <Input name="email" defaultValue={partner?.email} type="email" />
                </label>
                <label>
                  Address
                  <Input name="address" defaultValue={partner?.address} maxLength={500} />
                </label>
                <label>
                  ID number
                  <Input name="idNumber" defaultValue={partner?.idNumber} maxLength={120} />
                </label>
              </>,
            )}
            {editorStep(
              3,
              "Payouts and notes",
              "Where their profit and returned money should be sent.",
              <>
                <label>
                  Bank details for payouts
                  <Input
                    name="bankDetails"
                    defaultValue={partner?.bankDetails}
                    maxLength={500}
                    placeholder="Bank, account title, IBAN"
                  />
                </label>
                <label>
                  Notes
                  <Input name="notes" defaultValue={partner?.notes} maxLength={500} />
                </label>
              </>,
            )}
          </fieldset>
          {error && (
            <p role="alert" className="project-save-error">
              {error}
            </p>
          )}
          <div className="project-modal-actions">
            <button type="button" className="projects-secondary" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button className="projects-primary" disabled={busy}>
              {busy ? "Saving..." : "Save partner"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type PartnerDetail = {
  partner: MasterPartner;
  lines: (JournalRow & { projectCode: string; projectName: string })[];
  documents: { id: string; name: string }[];
};
type PartnerListRow = MasterPartner & {
  committed?: number | null;
  contributed?: number;
  returned?: number;
  pending?: number | null;
  projectCount?: number;
};

const partnerTones: Tone[] = ["sky", "violet", "teal", "amber", "rose", "indigo", "emerald"];
const short = (value: number) => (value ? formatSummaryPKR(value) : "0");
const pkr = (value: number) => `PKR ${Math.round(value).toLocaleString("en-PK")}`;
const pct = (part: number, total: number) =>
  total > 0 ? Math.min(100, Math.round((part / total) * 100)) : 0;
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

function PartnerList({
  partners,
  manage,
  onAdd,
  onEdit,
}: {
  partners: PartnerListRow[];
  manage: boolean;
  onAdd: () => void;
  onEdit: (partner: MasterPartner) => void;
}) {
  const [view, setView] = useState<"cards" | "table">(
    () => (localStorage.getItem("bb-partners-view") as "table") || "cards",
  );
  const [filter, setFilter] = useState("");
  const [text, setText] = useState("");
  const pickView = (v: "cards" | "table") => {
    localStorage.setItem("bb-partners-view", v);
    setView(v);
  };
  const sum = (pick: (p: PartnerListRow) => number | null | undefined) =>
    partners.reduce((t, p) => t + (pick(p) ?? 0), 0);
  const promised = sum((p) => p.committed);
  const paid = sum((p) => p.contributed);
  const pending = sum((p) => p.pending);
  const returned = sum((p) => p.returned);
  const active = partners.filter((p) => p.status !== "Exited");
  const needle = text.trim().toLowerCase();
  const rows = partners.filter(
    (p) =>
      (!filter || p.status === filter) &&
      (!needle || [p.name, p.phone, p.role].some((v) => v?.toLowerCase().includes(needle))),
  );
  const columns: GridColumn<PartnerListRow>[] = [
    {
      key: "name",
      label: "Partner",
      value: (p) => p.name,
      render: (p) => <Link to={`/partners/${p.id}`}>{p.name}</Link>,
      width: 200,
    },
    { key: "role", label: "Role", value: (p) => p.role, width: 100 },
    { key: "phone", label: "Phone", value: (p) => p.phone || "—", width: 140 },
    { key: "status", label: "Status", value: (p) => p.status, width: 100 },
    {
      key: "committed",
      label: "Promised",
      value: (p) => p.committed ?? 0,
      numeric: true,
      total: true,
      width: 140,
    },
    {
      key: "contributed",
      label: "Paid in",
      value: (p) => p.contributed ?? 0,
      numeric: true,
      total: true,
      width: 140,
    },
    {
      key: "returned",
      label: "Paid back",
      value: (p) => p.returned ?? 0,
      numeric: true,
      total: true,
      width: 130,
    },
    {
      key: "pending",
      label: "Still to pay in",
      value: (p) => p.pending ?? 0,
      numeric: true,
      total: true,
      width: 140,
    },
    {
      key: "projects",
      label: "Projects",
      value: (p) => p.projectCount ?? 0,
      numeric: true,
      width: 100,
    },
  ];
  return (
    <div className="lb-page pm-page" style={toneStyle("sky")}>
      <div className="pt-summary">
        <Tile
          tone="sky"
          icon={<Users size={18} />}
          label="Partners"
          value={String(partners.length)}
          hint="People who put money or land into your projects"
        >
          <ul className="pt-lines">
            <Line label="Active" value={String(active.length)} />
            <Line label="Exited" value={String(partners.length - active.length)} />
          </ul>
        </Tile>
        <Tile
          tone="violet"
          icon={<Handshake size={18} />}
          label="Promised"
          value={promised}
          hint="Money partners agreed to put in"
        />
        <Tile
          tone="teal"
          icon={<ArrowDownLeft size={18} />}
          label="Paid in"
          value={paid}
          hint={`${pct(paid, promised)}% of the promise received`}
        >
          <span className="pt-meter" aria-hidden>
            <span style={{ width: `${pct(paid, promised)}%` }} />
          </span>
        </Tile>
        <Tile
          tone="rose"
          icon={<Clock3 size={18} />}
          label="Still to pay in"
          value={pending}
          hint={
            returned
              ? `${short(returned)} already paid back to partners`
              : "Promised but not paid yet"
          }
        />
      </div>
      <section className="pt-panel lb-panel">
        <div className="pt-panel-head">
          <span className="pt-icon">
            <Users size={18} />
          </span>
          <div>
            <h3>Your partners</h3>
            <p>Open a partner to see their projects, statement and documents.</p>
          </div>
          <ViewSwitch view={view} setView={pickView} label="Show partners as" />
        </div>
        <StatusPills
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            {
              value: "",
              label: "All partners",
              count: partners.length,
              tone: "slate",
              icon: <Users size={14} />,
            },
            {
              value: "Active",
              label: "Active",
              count: active.length,
              tone: "emerald",
              icon: <CircleCheck size={14} />,
            },
            {
              value: "Exited",
              label: "Exited",
              count: partners.length - active.length,
              tone: "slate",
              icon: <LogOut size={14} />,
            },
          ]}
        />
        {view === "cards" && (
          <div className="sl-filterbar">
            <SearchBox value={text} onChange={setText} placeholder="Search name, phone or role…" />
            <span className="sl-filter-count">
              Showing <b>{rows.length}</b> of {partners.length}
            </span>
          </div>
        )}
        {!rows.length ? (
          <p className="pt-empty-line">No partners match these filters.</p>
        ) : view === "table" ? (
          <DataGrid name="Partners" columns={columns} rows={rows} />
        ) : (
          <div className="lb-cards">
            {rows.map((p, i) => {
              const committed = p.committed ?? 0;
              const paidIn = p.contributed ?? 0;
              const owed = p.pending ?? 0;
              return (
                <article
                  key={p.id}
                  className="lb-card pm-card"
                  style={toneStyle(partnerTones[i % partnerTones.length]!)}
                >
                  <header>
                    <span className="pm-avatar">{initials(p.name) || "?"}</span>
                    <div className="lb-card-title">
                      <h4>
                        <Link to={`/partners/${p.id}`}>{p.name}</Link>
                      </h4>
                      <span className="pm-sub">
                        {p.role}
                        {p.phone && (
                          <>
                            {" · "}
                            <Phone size={12} aria-hidden /> {p.phone}
                          </>
                        )}
                      </span>
                    </div>
                    <span className={`sl-chip pm-status is-${p.status.toLowerCase()}`}>
                      <i />
                      {p.status}
                    </span>
                  </header>
                  <div className="lb-progress">
                    <div>
                      <span>Paid in of the promise</span>
                      <b>{committed ? `${pct(paidIn, committed)}%` : "No promise set"}</b>
                    </div>
                    <span className="pt-meter" aria-hidden>
                      <span style={{ width: `${pct(paidIn, committed)}%` }} />
                    </span>
                  </div>
                  <dl className="lb-facts is-three">
                    <div>
                      <dt>Promised</dt>
                      <dd title={pkr(committed)}>{p.committed == null ? "—" : short(committed)}</dd>
                    </div>
                    <div>
                      <dt>Paid in</dt>
                      <dd title={pkr(paidIn)}>{short(paidIn)}</dd>
                    </div>
                    <div className={owed > 0 ? "is-due" : undefined}>
                      <dt>Still to pay</dt>
                      <dd title={pkr(owed)}>{p.pending == null ? "—" : short(owed)}</dd>
                    </div>
                  </dl>
                  <p className="pm-foot">
                    <FolderKanban size={13} aria-hidden /> In{" "}
                    <b>
                      {p.projectCount ?? 0} {p.projectCount === 1 ? "project" : "projects"}
                    </b>
                    {(p.returned ?? 0) > 0 && (
                      <>
                        {" · "}
                        <ArrowUpRight size={13} aria-hidden /> paid back <b>{short(p.returned!)}</b>
                      </>
                    )}
                  </p>
                  <div className="lb-actions">
                    <Link className="lb-btn is-main" to={`/partners/${p.id}`}>
                      <UserRound size={14} /> Open profile
                    </Link>
                    {manage && (
                      <button type="button" className="lb-btn" onClick={() => onEdit(p)}>
                        <Pencil size={14} /> Edit
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
            {manage && (
              <button type="button" className="pm-add-card" onClick={onAdd}>
                <UserPlus size={22} />
                <b>Add partner</b>
                <span>Name is all you need to start.</span>
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function PartnerProfile({
  detail,
  manage,
  busy,
  onUpload,
  onDownload,
}: {
  detail: PartnerDetail;
  manage: boolean;
  busy: boolean;
  onUpload: (file: File) => void;
  onDownload: (id: string) => void;
}) {
  const totals = partnerTotals(detail.lines);
  const projects = [
    ...new Map(detail.lines.map((row) => [row.projectCode, row.projectName])).entries(),
  ].map(([code, name]) => ({
    id: code || "none",
    code,
    name: name || "Unassigned",
    ...partnerTotals(detail.lines.filter((l) => l.projectCode === code)),
  }));
  const p = detail.partner;
  const columns: GridColumn<(typeof projects)[number]>[] = [
    {
      key: "project",
      label: "Project",
      value: (r) => r.name,
      render: (r) => (r.code ? <Link to={`/projects/${r.code}/partners`}>{r.name}</Link> : r.name),
      width: 220,
    },
    {
      key: "in",
      label: "Put in",
      value: (r) => r.contributed,
      numeric: true,
      total: true,
      width: 150,
    },
    {
      key: "back",
      label: "Paid back",
      value: (r) => r.returned,
      numeric: true,
      total: true,
      width: 150,
    },
    {
      key: "profit",
      label: "Profit received",
      value: (r) => r.profit,
      numeric: true,
      total: true,
      width: 150,
    },
  ];
  const facts: [string, string | undefined, ReactNode][] = [
    ["Phone", p.phone, <Phone size={14} />],
    ["Email", p.email, <Mail size={14} />],
    ["Address", p.address, <MapPin size={14} />],
    ["ID number", p.idNumber, <IdCard size={14} />],
    ["Bank details", p.bankDetails, <Landmark size={14} />],
    ["Joined", p.joinedDate ? formatDate(p.joinedDate) : "", <CalendarDays size={14} />],
  ];
  return (
    <div className="lb-page pm-page" style={toneStyle("sky")}>
      <div className="pt-summary">
        <Tile
          tone="teal"
          icon={<ArrowDownLeft size={18} />}
          label="Put in"
          value={totals.contributed}
          hint="Money this partner has paid into projects"
        />
        <Tile
          tone="amber"
          icon={<ArrowUpRight size={18} />}
          label="Paid back"
          value={totals.returned}
          hint="Their money you have returned"
        />
        <Tile
          tone="violet"
          icon={<HandCoins size={18} />}
          label="Profit received"
          value={totals.profit}
          hint="Profit you have paid out to them"
        />
        <Tile
          tone="sky"
          icon={<FolderKanban size={18} />}
          label="Projects"
          value={String(projects.filter((r) => r.code).length)}
          hint="Projects with money from this partner"
        />
      </div>
      <div className="pm-split">
        <section className="pt-panel pm-profile">
          <div className="pt-panel-head">
            <span className="pm-avatar is-big">{initials(p.name) || "?"}</span>
            <div>
              <h3>{p.name}</h3>
              <p>
                {p.role} ·{" "}
                <span className={`sl-chip pm-status is-${p.status.toLowerCase()}`}>
                  <i />
                  {p.status}
                </span>
              </p>
            </div>
          </div>
          <ul className="pm-facts">
            {facts.map(([label, value, icon]) => (
              <li key={label}>
                <span className="pm-fact-icon" aria-hidden>
                  {icon}
                </span>
                <span>
                  <small>{label}</small>
                  <b>{value || "—"}</b>
                </span>
              </li>
            ))}
          </ul>
          {p.notes && (
            <p className="pm-notes">
              <StickyNote size={14} aria-hidden /> {p.notes}
            </p>
          )}
        </section>
        <section className="pt-panel pm-docs" style={toneStyle("slate")}>
          <div className="pt-panel-head">
            <span className="pt-icon">
              <FileText size={18} />
            </span>
            <div>
              <h3>Documents</h3>
              <p>Agreements, ID copies and receipts for this partner.</p>
            </div>
          </div>
          {detail.documents.length ? (
            <ul className="pm-doc-list">
              {detail.documents.map((doc) => (
                <li key={doc.id}>
                  <FileText size={16} aria-hidden />
                  <span>{doc.name}</span>
                  <button type="button" className="lb-btn" onClick={() => onDownload(doc.id)}>
                    <Download size={14} /> Download
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pt-empty-line">No documents uploaded yet.</p>
          )}
          {manage && (
            <label className="pm-drop">
              <Upload size={18} aria-hidden />
              <span>
                <b>{busy ? "Uploading..." : "Upload document"}</b>
                <small>Pick a PDF, photo or scan from your computer.</small>
              </span>
              <input
                type="file"
                aria-label="Upload partner document"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) onUpload(file);
                }}
              />
            </label>
          )}
        </section>
      </div>
      <section className="pt-panel lb-panel" style={toneStyle("indigo")}>
        <div className="pt-panel-head">
          <span className="pt-icon">
            <FolderKanban size={18} />
          </span>
          <div>
            <h3>Money by project</h3>
            <p>What this partner put in, got back and earned on each project.</p>
          </div>
        </div>
        {projects.length ? (
          <DataGrid name="Partner by project" columns={columns} rows={projects} />
        ) : (
          <div className="pt-empty lb-empty">
            <span className="pt-icon pt-empty-icon">
              <FolderKanban size={24} />
            </span>
            <h3>No money yet</h3>
            <p>This partner has no money in or out on any project yet.</p>
            <Link className="projects-primary" to="/projects">
              Open Projects
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}

export function PartnersMaster({ role, tabs }: { role: Role; tabs?: ReactNode }) {
  const { partnerId } = useParams();
  const [partners, setPartners] = useState<PartnerListRow[]>();
  const [detail, setDetail] = useState<PartnerDetail>();
  const [edit, setEdit] = useState<MasterPartner | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const manage = can(role, "manageProjects");
  useEffect(() => {
    let active = true;
    if (partnerId)
      api<PartnerDetail>(`partners/${partnerId}`)
        .then((value) => {
          if (active) setDetail(value);
        })
        .catch((cause) => {
          if (active) setError(String(cause));
        });
    else
      api<PartnerListRow[]>("partners")
        .then((value) => {
          if (active) setPartners(Array.isArray(value) ? value : []);
        })
        .catch((cause) => {
          if (active) setError(String(cause));
        });
    return () => {
      active = false;
    };
  }, [partnerId]);
  async function upload(file: File) {
    setBusy(true);
    setError("");
    try {
      const [attachment] = await encodeAttachments([file]);
      const document = await api<PartnerDetail["documents"][number]>(
        `partners/${partnerId}/documents`,
        "POST",
        attachment,
      );
      setDetail((value) =>
        value ? { ...value, documents: [...value.documents, document] } : value,
      );
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="builder-projects">
      {partnerId && (
        <Link className="project-back" to="/partners">
          ← All partners
        </Link>
      )}
      <PageHero
        art="people"
        icon={<Users size={16} />}
        eyebrow="Project funding"
        title={partnerId ? (detail?.partner.name ?? "Partner") : "Partners"}
        description={
          partnerId
            ? "What this partner put in, got back and earned, with their details and documents."
            : "Everyone who puts money or land into your projects: what they promised, paid and earned."
        }
        actions={
          manage &&
          (partnerId ? detail : partners?.length) && (
            <button
              className="projects-primary"
              onClick={() => setEdit(partnerId ? detail?.partner : null)}
            >
              {partnerId ? (
                <>
                  <Pencil size={15} /> Edit partner
                </>
              ) : (
                <>
                  <UserPlus size={15} /> Add partner
                </>
              )}
            </button>
          )
        }
      />
      {!partnerId && tabs}
      {error && (
        <p role="alert" className="project-save-error">
          {error}
        </p>
      )}
      {!partnerId &&
        (!partners ? (
          <p role="status">Loading partners...</p>
        ) : !partners.length ? (
          <div className="pt-empty pm-empty" style={toneStyle("sky")}>
            <span className="pt-icon pt-empty-icon">
              <Users size={24} />
            </span>
            <h3>No partners yet</h3>
            <p>Add a partner to track what they promise, pay in and earn across projects.</p>
            {manage && (
              <button className="projects-primary" onClick={() => setEdit(null)}>
                <UserPlus size={15} /> Add partner
              </button>
            )}
          </div>
        ) : (
          <PartnerList
            partners={partners}
            manage={manage}
            onAdd={() => setEdit(null)}
            onEdit={(p) => setEdit(p)}
          />
        ))}
      {partnerId && detail && (
        <PartnerProfile
          detail={detail}
          manage={manage}
          busy={busy}
          onUpload={(file) => void upload(file)}
          onDownload={(id) =>
            void downloadFundingFile(`partners/${partnerId}/documents/${id}`).catch((cause) =>
              setError(String(cause)),
            )
          }
        />
      )}
      {edit !== undefined && (
        <PartnerEditor
          partner={edit ?? undefined}
          close={() => setEdit(undefined)}
          onSaved={(saved) => {
            if (partnerId) setDetail((value) => (value ? { ...value, partner: saved } : value));
            else
              setPartners((value) => {
                const list = value ?? [];
                return list.some((p) => p.id === saved.id)
                  ? list.map((p) => (p.id === saved.id ? { ...p, ...saved } : p))
                  : [...list, saved];
              });
          }}
        />
      )}
    </section>
  );
}
