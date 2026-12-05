import { formatDate } from "@/lib/dates";
import { useSearchParams } from "react-router-dom";
import {
  LandBreakdown,
  LandFinancePanel,
  LandEntryModal,
  LandSummary,
  useLandSheet,
} from "./LandFinance";
import { PartnerEditor } from "./PartnersMaster";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  CalendarDays,
  Compass,
  FileText,
  MapPin,
  Pencil,
  Plus,
  Ruler,
  UserRound,
} from "lucide-react";
import { AreaInput } from "@/components/AreaInput";
import { useAreaSettings } from "@/stores/areaStore";
import {
  parcelSchema,
  parcelStages,
  formatLand,
  formatParcelArea,
  type LandParcel,
  type Project,
  type SiteParty,
} from "@baloch/shared";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/data/api";
import { encodeAttachments, totalLandSqft, type SiteData } from "./projectSite";

function QuickAdd({
  id,
  close,
  onAdded,
}: {
  id: string;
  close: () => void;
  onAdded: (item: SiteParty) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name")).trim();
    if (!name) {
      setError("Enter a name.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const item = await api<SiteParty>(`projects/${id}/site/sellers`, "POST", {
        name,
        phone: fields.get("phone"),
        address: fields.get("address"),
        notes: fields.get("notes"),
      });
      onAdded(item);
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
      <DialogContent className="project-detail-dialog">
        <DialogTitle>Add seller</DialogTitle>
        <DialogDescription>Save the contact and select it for this parcel.</DialogDescription>
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="project-form-grid">
            <label className="project-full">
              Name
              <Input name="name" autoFocus required maxLength={120} />
            </label>
            {
              <>
                <label>
                  Phone
                  <Input name="phone" type="tel" maxLength={120} />
                </label>
                <label>
                  Address
                  <Input name="address" maxLength={500} />
                </label>
                <label className="project-full">
                  Notes
                  <Input name="notes" maxLength={500} />
                </label>
              </>
            }
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <div className="project-modal-actions">
            <button className="projects-secondary" type="button" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button className="projects-primary" disabled={busy}>
              {busy ? "Saving..." : "Save seller"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ProjectLand({
  project,
  site,
  manage,
  onSite,
  ledger = true,
}: {
  project: Project;
  site: SiteData;
  manage: boolean;
  ledger?: boolean;
  onSite: (update: (site: SiteData) => SiteData) => void;
}) {
  const areaSettings = useAreaSettings();
  const [editing, setEditing] = useState<LandParcel | null>();
  const [acquisition, setAcquisition] = useState<"purchase" | "partner_contribution">("purchase");
  const [seller, setSeller] = useState("");
  const [partner, setPartner] = useState("");
  const [quick, setQuick] = useState<"seller" | "partner">();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const partners = site.partners;
  const finance = useLandSheet(project.id, ledger);
  const [actionParams, setActionParams] = useSearchParams();
  const [payParcel, setPayParcel] = useState<string>();
  function open(parcel: LandParcel | null) {
    setEditing(parcel);
    setAcquisition(parcel?.acquisitionType ?? "purchase");
    setSeller(parcel?.sellerPartyId ?? "");
    setPartner(parcel?.contributingPartnerId ?? "");
    setError("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? "");
    const parsed = parcelSchema.safeParse({
      id: editing?.id ?? crypto.randomUUID(),
      name: value("name"),
      address: value("address"),
      mapLink: value("mapLink"),
      area: {
        value: Number(value("area")),
        unit: value("unit"),
        ...(value("marlaSqft") ? { marlaSqft: Number(value("marlaSqft")) } : {}),
      },
      acquisitionType: acquisition,
      sellerPartyId: acquisition === "purchase" ? seller || undefined : undefined,
      contributingPartnerId:
        acquisition === "partner_contribution" ? partner || undefined : undefined,
      stage: value("stage"),
      agreementRef: value("agreementRef"),
      agreementDate: value("agreementDate"),
      facing: value("facing"),
      notes: value("notes"),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const files = await encodeAttachments(
        fields.getAll("files").filter((file): file is File => file instanceof File && !!file.name),
      );
      const parcel = await api<LandParcel>(`projects/${project.id}/site/parcel`, "PUT", {
        parcel: parsed.data,
        files,
      });
      onSite((current) => ({
        ...current,
        parcels: current.parcels.some((p) => p.id === parcel.id)
          ? current.parcels.map((p) => (p.id === parcel.id ? parcel : p))
          : [...current.parcels, parcel],
      }));
      await finance.refresh();
      setEditing(undefined);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }
  async function download(fileId: string) {
    setError("");
    try {
      const { name, content } = await api<{ name: string; content: string }>(
        `projects/${project.id}/files/${fileId}`,
      );
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))]),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(String(cause));
    }
  }
  return (
    <section className="project-site">
      {manage && actionParams.get("action") === "pay-seller" && finance.sheet && (
        <Dialog
          open
          onOpenChange={(o) => {
            if (!o) setActionParams({});
          }}
        >
          <DialogContent>
            <DialogTitle>Pay seller</DialogTitle>
            <DialogDescription>Choose the purchase you want to pay.</DialogDescription>
            {finance.sheet.purchases
              .filter((p) => p.status === "posted")
              .map((p) => (
                <button key={p.id} onClick={() => setPayParcel(p.parcelId)}>
                  {site.parcels.find((x) => x.id === p.parcelId)?.name ?? "Purchase"}
                </button>
              ))}
            {!finance.sheet.purchases.length && <p>Add a land purchase first.</p>}
          </DialogContent>
        </Dialog>
      )}
      {payParcel && finance.sheet && (
        <LandEntryModal
          id={project.id}
          sheet={finance.sheet}
          parcel={site.parcels.find((p) => p.id === payParcel)}
          purchase={finance.sheet.purchases.find(
            (p) => p.parcelId === payParcel && p.status === "posted",
          )}
          form={{ kind: "payments" }}
          close={() => {
            setPayParcel(undefined);
            setActionParams({});
          }}
          saved={finance.refresh}
        />
      )}

      <div className="ld-head">
        <div>
          <h2>Land for this project</h2>
          <p>Each plot, what it cost, and how it was paid for.</p>
        </div>
        {manage && site.parcels.length > 0 && (
          <button className="projects-primary" onClick={() => open(null)}>
            <Plus size={16} /> Add land
          </button>
        )}
      </div>
      {site.parcels.length > 0 && (
        <LandSummary
          plots={site.parcels.length}
          area={formatLand(totalLandSqft(site.parcels), areaSettings)}
          figures={ledger ? finance.sheet?.totals : undefined}
        />
      )}
      {ledger && finance.error && <p role="alert">{finance.error}</p>}
      {ledger && finance.sheet && (site.parcels.length > 0 || finance.sheet.costs.length > 0) && (
        <div className="ld-row">
          <LandBreakdown figures={finance.sheet.totals} />
          <LandFinancePanel
            id={project.id}
            sheet={finance.sheet}
            manage={manage}
            refresh={finance.refresh}
          />
        </div>
      )}
      {editing === undefined && error && (
        <p role="alert" className="project-save-error">
          {error}
        </p>
      )}
      {!site.parcels.length && (
        <div className="ld-empty">
          <span className="ld-empty-icon">
            <MapPin size={26} />
          </span>
          <h3>No land added yet</h3>
          <p>Start with the plot. Then record what you agreed to pay and each payment you make.</p>
          <ol className="ld-steps">
            <li>
              <b>1</b> Add the plot, its size and where it is
            </li>
            <li>
              <b>2</b> Record the purchase price or the partner’s land
            </li>
            <li>
              <b>3</b> Add payments and extra costs as they happen
            </li>
          </ol>
          {manage && (
            <button className="projects-primary" onClick={() => open(null)}>
              <Plus size={16} /> Add land
            </button>
          )}
        </div>
      )}
      <div className="ld-plots">
        {site.parcels.map((parcel) => {
          const party = (
            parcel.acquisitionType === "purchase"
              ? site.sellers.find((s) => s.id === parcel.sellerPartyId)
              : partners.find((p) => p.id === parcel.contributingPartnerId)
          )?.name;
          const facts: [ReactNode, string, ReactNode][] = [
            [<Ruler size={15} />, "Area", formatParcelArea(parcel.area, areaSettings)],
          ];
          if (parcel.address || parcel.mapLink)
            facts.push([
              <MapPin size={15} />,
              "Location",
              <>
                {parcel.address}{" "}
                {parcel.mapLink && (
                  <a href={parcel.mapLink} target="_blank" rel="noreferrer">
                    Open map
                  </a>
                )}
              </>,
            ]);
          if (party)
            facts.push([
              <UserRound size={15} />,
              parcel.acquisitionType === "purchase" ? "Seller" : "Partner",
              party,
            ]);
          if (parcel.agreementRef)
            facts.push([<FileText size={15} />, "Agreement / registry no.", parcel.agreementRef]);
          if (parcel.agreementDate)
            facts.push([
              <CalendarDays size={15} />,
              "Agreement date",
              formatDate(parcel.agreementDate),
            ]);
          if (parcel.facing) facts.push([<Compass size={15} />, "Facing / corner", parcel.facing]);
          const missing = [
            !parcel.address && "location",
            !party && (parcel.acquisitionType === "purchase" ? "seller" : "partner"),
            !parcel.agreementRef && "agreement number",
            !parcel.agreementDate && "agreement date",
            !parcel.facing && "facing",
          ].filter(Boolean);
          return (
            <article key={parcel.id} className="ld-plot">
              <header className="ld-plot-head">
                <span className="ld-plot-icon">
                  <MapPin size={20} />
                </span>
                <div>
                  <h3>{parcel.name}</h3>
                  <div className="ld-chips">
                    <span className="ld-chip">{parcel.stage}</span>
                    <span className="ld-chip is-soft">
                      {parcel.acquisitionType === "purchase"
                        ? "Bought from a seller"
                        : "Given by a partner"}
                    </span>
                  </div>
                </div>
                {manage && (
                  <button className="projects-secondary" onClick={() => open(parcel)}>
                    <Pencil size={14} /> Edit plot
                  </button>
                )}
              </header>
              <dl className="ld-facts">
                {facts.map(([icon, label, value]) => (
                  <div key={label}>
                    <dt>
                      {icon} {label}
                    </dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              {parcel.notes && <p className="ld-notes">{parcel.notes}</p>}
              {missing.length > 0 && (
                <p className="ld-missing">
                  Not added yet: {missing.join(", ")}.{manage && " Use Edit plot to fill them in."}
                </p>
              )}
              {parcel.attachments.length > 0 && (
                <ul className="ld-files">
                  {parcel.attachments.map((file) => (
                    <li key={file.id}>
                      <button onClick={() => void download(file.id)} title="Download">
                        <FileText size={14} /> {file.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {ledger && finance.sheet && (
                <LandFinancePanel
                  id={project.id}
                  sheet={finance.sheet}
                  parcel={parcel}
                  manage={manage}
                  refresh={finance.refresh}
                />
              )}
            </article>
          );
        })}
      </div>
      {editing !== undefined && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !saving) setEditing(undefined);
          }}
        >
          <DialogContent className="project-detail-dialog">
            <DialogTitle>{editing ? "Edit plot" : "Add land"}</DialogTitle>
            <DialogDescription>
              Record the parcel’s location, ownership and documents.
            </DialogDescription>
            <form onSubmit={submit}>
              <fieldset className="project-form-grid" disabled={saving}>
                <label>
                  Parcel name / plot number
                  <Input
                    name="name"
                    defaultValue={editing?.name}
                    maxLength={500}
                    required
                    autoFocus
                  />
                </label>
                <label>
                  Address / location
                  <Input name="address" defaultValue={editing?.address} maxLength={500} />
                </label>
                <label className="project-full">
                  Map link
                  <Input
                    name="mapLink"
                    type="url"
                    defaultValue={editing?.mapLink}
                    placeholder="https://"
                  />
                </label>
                <AreaInput key={editing?.id ?? "new"} initial={editing?.area} required />
                <label>
                  Acquisition type
                  <select
                    value={acquisition}
                    onChange={(e) => setAcquisition(e.target.value as typeof acquisition)}
                  >
                    <option value="purchase">Purchased from seller</option>
                    <option value="partner_contribution">Contributed by partner</option>
                  </select>
                </label>
                <div className="site-contact-field">
                  {acquisition === "purchase" ? (
                    <label>
                      Seller
                      <select value={seller} onChange={(e) => setSeller(e.target.value)} required>
                        <option value="">Select seller</option>
                        {site.sellers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label>
                      Partner
                      <select value={partner} onChange={(e) => setPartner(e.target.value)} required>
                        <option value="">Select partner</option>
                        {partners.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    className="projects-secondary"
                    type="button"
                    onClick={() => setQuick(acquisition === "purchase" ? "seller" : "partner")}
                  >
                    {acquisition === "purchase" ? "Add seller" : "Create new partner"}
                  </button>
                </div>
                <label>
                  Stage
                  <select name="stage" defaultValue={editing?.stage ?? "Identified"}>
                    {parcelStages.map((stage) => (
                      <option key={stage}>{stage}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Agreement or registry reference
                  <Input name="agreementRef" defaultValue={editing?.agreementRef} maxLength={500} />
                </label>
                <label>
                  Agreement date
                  <Input name="agreementDate" type="date" defaultValue={editing?.agreementDate} />
                </label>
                <label>
                  Plot facing / corner
                  <Input name="facing" defaultValue={editing?.facing} maxLength={500} />
                </label>
                <label className="project-full">
                  Notes
                  <textarea name="notes" defaultValue={editing?.notes} maxLength={500} />
                </label>
                <label className="project-full">
                  Attachments
                  <Input name="files" type="file" multiple />
                </label>
              </fieldset>
              {error && (
                <p role="alert" className="project-save-error">
                  {error}
                </p>
              )}
              <div className="project-modal-actions">
                <button
                  type="button"
                  className="projects-secondary"
                  disabled={saving}
                  onClick={() => setEditing(undefined)}
                >
                  Cancel
                </button>
                <button className="projects-primary" disabled={saving}>
                  {saving ? "Saving..." : "Save parcel"}
                </button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {quick === "seller" && (
        <QuickAdd
          id={project.id}
          close={() => setQuick(undefined)}
          onAdded={(item) => {
            onSite((current) => ({ ...current, sellers: [...current.sellers, item] }));
            setSeller(item.id);
          }}
        />
      )}
      {quick === "partner" && (
        <PartnerEditor
          close={() => setQuick(undefined)}
          onSaved={(item) => {
            onSite((current) => ({ ...current, partners: [...current.partners, item] }));
            setPartner(item.id);
          }}
        />
      )}
    </section>
  );
}
