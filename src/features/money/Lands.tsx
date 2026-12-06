import { formatDate } from "@/lib/dates";
import { areaToSqft, formatIn, formatParcelArea, type AreaValue } from "@baloch/shared";
import { useAreaSettings } from "@/stores/areaStore";
import {
  Banknote,
  CircleCheck,
  Clock3,
  ExternalLink,
  FileSignature,
  HandCoins,
  LandPlot,
  LayoutGrid,
  MapPin,
  Receipt as ReceiptIcon,
  Ruler,
  Search,
  Table2,
  Undo2,
  Wallet,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { toneStyle, type Tone } from "@/lib/tone";
import { formatSummaryPKR } from "@/features/projects/feasibilityFormat";
import { Line, Tile } from "@/features/projects/PartnerCards";
import "@/features/projects/partners-look.css";
import "@/features/projects/spending-look.css";
import "@/features/projects/sales-look.css";
import "./land-bank-look.css";
import { Link } from "react-router-dom";
import { can, type Role } from "@baloch/shared";
import { api } from "@/data/api";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { AddCustomer, MoneyInput, SalesDialog, friendlyError } from "@/features/projects/Sales";
import { DocumentsPanel } from "./Documents";
import {
  MoneyAccountOptions,
  PageHeader,
  PartyOptions,
  SectionTabs,
  Select,
  Stat,
  Text,
  pkr,
  today,
  useApi,
  type EntryOptions,
} from "./MoneyUI";

type Receipt = {
  id: string;
  receivedOn: string;
  amount: number;
  accountName: string;
  reference: string;
  voucherId: string;
  status: string;
};
type Sale = {
  id: string;
  saleDate: string;
  salePrice: number;
  costBasis: number;
  buyer: string;
  received: number;
  voucherId: string;
  receipts: Receipt[];
};
type Parcel = {
  id: string;
  parcelId: string;
  projectCode: string;
  projectName: string;
  projectType: string | null;
  hasBuilding: boolean;
  name: string;
  area?: AreaValue;
  stage?: string;
  acquisitionType: string;
  acquired: boolean;
  cost: number;
  sale: Sale | null;
};

function SellLand({
  parcel,
  options,
  close,
  saved,
}: {
  parcel: Parcel;
  options: EntryOptions;
  close: () => void;
  saved: (m: string) => void;
}) {
  const [buyer, setBuyer] = useState(""),
    [date, setDate] = useState(today()),
    [price, setPrice] = useState(0),
    [receivedNow, setReceived] = useState(0),
    [depositTo, setDepositTo] = useState(""),
    [reference, setReference] = useState(""),
    [notes, setNotes] = useState(""),
    [parties, setParties] = useState(options.parties),
    [adding, setAdding] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <SalesDialog
      title={`Sell ${parcel.name} as-is`}
      subtitle="Sell this plot without building on it. Amounts are in whole rupees."
      icon={<HandCoins size={18} />}
      tone="emerald"
      close={close}
      money
    >
      <p className="money-hint">
        {parcel.projectName} · land cost {pkr(parcel.cost)}. The sale price is booked as land sale
        revenue and the land cost moves to cost of land sold.
      </p>
      <form
        className="money-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api(`projects/${parcel.projectCode}/land/sales`, "POST", {
              parcelId: parcel.parcelId,
              buyerPartyId: buyer,
              saleDate: date,
              salePrice: price,
              receivedNow,
              depositTo: depositTo || undefined,
              reference,
              notes,
            });
            saved(`${parcel.name} sold. Voucher posted.`);
            close();
          } catch (err) {
            setError(friendlyError(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="sales-fields">
          <Select label="Buyer" value={buyer} onChange={setBuyer}>
            <PartyOptions parties={parties} types={["client", "other", "seller"]} />
          </Select>
          <div>
            <button type="button" onClick={() => setAdding(true)}>
              Add new buyer
            </button>
          </div>
          <Text label="Sale date" type="date" value={date} onChange={setDate} />
          <MoneyInput label="Sale price (PKR)" value={price} onChange={setPrice} />
          <MoneyInput label="Received now (optional)" value={receivedNow} onChange={setReceived} />
          {receivedNow > 0 && (
            <Select label="Deposited to" value={depositTo} onChange={setDepositTo}>
              <MoneyAccountOptions accounts={options.moneyAccounts} book="company" />
            </Select>
          )}
          <Text label="Reference (optional)" value={reference} onChange={setReference} />
          <Text label="Notes" value={notes} onChange={setNotes} />
        </div>
        {price > 0 && (
          <p className="money-hint">
            Gain on this sale: <strong>{pkr(price - parcel.cost)}</strong> · still to receive{" "}
            {pkr(price - receivedNow)}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="projects-primary" disabled={busy || !buyer || price <= 0}>
          Record sale
        </button>
      </form>
      {adding && (
        <AddCustomer
          close={() => setAdding(false)}
          done={(c) => {
            setParties((p) => [...p, { id: c.id, name: c.name, type: "client" }]);
            setBuyer(c.id);
          }}
        />
      )}
    </SalesDialog>
  );
}

function SaleDetail({
  parcel,
  options,
  manage,
  close,
  saved,
}: {
  parcel: Parcel;
  options: EntryOptions;
  manage: boolean;
  close: () => void;
  saved: (m: string) => void;
}) {
  const sale = parcel.sale!;
  const due = sale.salePrice - sale.received;
  const [amount, setAmount] = useState(due),
    [date, setDate] = useState(today()),
    [depositTo, setDepositTo] = useState(""),
    [reference, setReference] = useState(""),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const run = async (path: string, body: object, message: string) => {
    setBusy(true);
    setError("");
    try {
      await api(path, "POST", body);
      saved(message);
      close();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SalesDialog
      title={`${parcel.name} · sold to ${sale.buyer}`}
      subtitle="Payments from the buyer, money still due, and corrections."
      icon={<Banknote size={18} />}
      tone="sky"
      close={close}
      money
    >
      <div className="money-stats">
        <Stat label="Sale price" value={pkr(sale.salePrice)} />
        <Stat label="Received" value={pkr(sale.received)} />
        <Stat label="Still due" value={pkr(due)} tone={due ? "bad" : "good"} />
        <Stat label="Gain" value={pkr(sale.salePrice - sale.costBasis)} />
      </div>
      <div className="money-table-scroll">
        <table className="money-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Into</th>
              <th>Entry no.</th>
              <th className="num">Amount</th>
              {manage && <th />}
            </tr>
          </thead>
          <tbody>
            {sale.receipts.length === 0 && (
              <tr>
                <td colSpan={5}>No payments received yet.</td>
              </tr>
            )}
            {sale.receipts.map((x) => (
              <tr key={x.id} className={x.status === "void" ? "sales-void" : ""}>
                <td>{formatDate(x.receivedOn)}</td>
                <td>{x.accountName}</td>
                <td>{x.voucherId}</td>
                <td className="num">{pkr(x.amount)}</td>
                {manage && (
                  <td>
                    {x.status === "posted" && (
                      <button
                        disabled={busy || !reason.trim()}
                        title="Enter a reason below first"
                        onClick={() =>
                          run(`land-sale-receipts/${x.id}/void`, { reason }, "Payment cancelled.")
                        }
                      >
                        Void
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {manage && due > 0 && (
        <form
          className="money-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              `land-sales/${sale.id}/receipts`,
              { receivedOn: date, amount, depositTo, reference },
              "Payment received.",
            );
          }}
        >
          <h3>Receive payment</h3>
          <div className="sales-fields">
            <Text label="Date" type="date" value={date} onChange={setDate} />
            <MoneyInput label="Amount" value={amount} onChange={setAmount} />
            <Select label="Deposited to" value={depositTo} onChange={setDepositTo}>
              <MoneyAccountOptions accounts={options.moneyAccounts} book="company" />
            </Select>
            <Text label="Reference" value={reference} onChange={setReference} />
          </div>
          <button className="projects-primary" disabled={busy || !depositTo || amount <= 0}>
            Receive payment
          </button>
        </form>
      )}
      {manage && (
        <div className="money-form">
          <h3>Corrections</h3>
          <Text label="Reason for voiding" value={reason} onChange={setReason} />
          <button
            disabled={busy || !reason.trim() || sale.receipts.some((x) => x.status === "posted")}
            onClick={() =>
              run(
                `land-sales/${sale.id}/void`,
                { reason },
                "Sale cancelled. The land is yours again.",
              )
            }
          >
            Void this sale
          </button>
          <small>Cancel the payments first. Cancelled entries stay in the history.</small>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </SalesDialog>
  );
}

const landTones: Record<string, Tone> = {
  Held: "emerald",
  "Not yet acquired": "amber",
  Sold: "sky",
};
const landStatus = (p: Parcel) => (p.sale ? "Sold" : p.acquired ? "Held" : "Not yet acquired");
const short = (n: number) => (n ? formatSummaryPKR(n) : "0");
const pct = (part: number, total: number) =>
  total > 0 ? Math.min(100, Math.round((part / total) * 100)) : 0;

/** Pills that filter a list by status, each with a count. */
export function StatusPills({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: string; label: string; count: number; tone: Tone; icon: ReactNode }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="lb-pills" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value || "all"}
          type="button"
          aria-pressed={value === o.value}
          style={toneStyle(o.tone)}
          onClick={() => onChange(o.value)}
        >
          {o.icon} {o.label} <b>{o.count}</b>
        </button>
      ))}
    </div>
  );
}
export function ViewSwitch({
  view,
  setView,
  label,
}: {
  view: "cards" | "table";
  setView: (v: "cards" | "table") => void;
  label: string;
}) {
  return (
    <div className="sl-switch" role="group" aria-label={label}>
      <button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>
        <LayoutGrid size={14} /> Cards
      </button>
      <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>
        <Table2 size={14} /> Table
      </button>
    </div>
  );
}
export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="lb-search">
      <Search size={14} aria-hidden />
      <span className="sr-only">Search</span>
      <input
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function LandList({ role }: { role: Role }) {
  const { data, error, refresh } = useApi<{ parcels: Parcel[]; finance: boolean }>("land/overview");
  const manage = can(role, "manageProjects");
  const areaSettings = useAreaSettings();
  const options = useApi<EntryOptions>(data?.finance ? "entry-options" : null);
  const [selling, setSelling] = useState<Parcel>(),
    [viewing, setViewing] = useState<Parcel>(),
    [notice, setNotice] = useState(""),
    [filter, setFilter] = useState(""),
    [text, setText] = useState(""),
    [view, setView] = useState<"cards" | "table">("cards");
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading land…"}</p>;
  const status = landStatus;
  const needle = text.trim().toLowerCase();
  const rows = data.parcels
    .filter((p) => !filter || status(p) === filter)
    .filter(
      (p) =>
        !needle ||
        [p.name, p.projectName, p.sale?.buyer ?? "", status(p)]
          .join(" ")
          .toLowerCase()
          .includes(needle),
    );
  const held = data.parcels.filter((p) => p.acquired && !p.sale);
  const sold = data.parcels.filter((p) => p.sale);
  const notYet = data.parcels.filter((p) => !p.acquired && !p.sale);
  const area = (p: Parcel) => (p.area ? formatParcelArea(p.area, areaSettings) : "—");
  const soldFor = sold.reduce((s, p) => s + p.sale!.salePrice, 0);
  const received = sold.reduce((s, p) => s + p.sale!.received, 0);
  const columns: GridColumn<Parcel>[] = [
    { key: "name", label: "Land", width: 120, value: (p) => p.name },
    {
      key: "project",
      label: "Project",
      width: 140,
      value: (p) => p.projectName,
      render: (p) => <Link to={`/projects/${p.projectCode}/land`}>{p.projectName}</Link>,
    },
    { key: "area", label: "Area", width: 160, value: (p) => (p.area ? area(p) : "") },
    {
      key: "status",
      label: "Status",
      width: 140,
      value: status,
      render: (p) => (
        <span className="sl-chip" style={toneStyle(landTones[status(p)])}>
          <i />
          {status(p)}
        </span>
      ),
    },
    ...(data.finance
      ? ([
          {
            key: "cost",
            label: "Land cost",
            width: 130,
            value: (p) => p.cost,
            numeric: true,
            total: true,
          },
          { key: "buyer", label: "Buyer", width: 130, value: (p) => p.sale?.buyer ?? "" },
          {
            key: "price",
            label: "Sale price",
            width: 130,
            value: (p) => p.sale?.salePrice ?? 0,
            numeric: true,
            total: true,
          },
          {
            key: "received",
            label: "Received",
            width: 130,
            value: (p) => p.sale?.received ?? 0,
            numeric: true,
            total: true,
          },
          {
            key: "gain",
            label: "Gain",
            width: 120,
            value: (p) => (p.sale ? p.sale.salePrice - p.sale.costBasis : 0),
            numeric: true,
            total: true,
          },
          {
            key: "actions",
            label: "Actions",
            width: 130,
            value: () => "",
            render: (p) =>
              p.sale ? (
                <button onClick={() => setViewing(p)}>Open sale</button>
              ) : manage && p.acquired ? (
                <button onClick={() => setSelling(p)}>Sell as-is</button>
              ) : null,
          },
        ] as GridColumn<Parcel>[])
      : []),
  ];
  return (
    <div className="lb-page" style={toneStyle("emerald")}>
      {notice && (
        <p role="status" className="lb-notice">
          <CircleCheck size={16} /> {notice}
        </p>
      )}
      <div className="pt-summary">
        <Tile
          tone="emerald"
          icon={<LandPlot size={18} />}
          label="Land parcels"
          value={String(data.parcels.length)}
          hint="Plots across all your projects"
        >
          <ul className="pt-lines">
            <Line label="Held (acquired, unsold)" value={String(held.length)} />
            <Line label="Not yet acquired" value={String(notYet.length)} />
            <Line label="Sold as-is" value={String(sold.length)} />
          </ul>
        </Tile>
        <Tile
          tone="teal"
          icon={<Ruler size={18} />}
          label="Area held"
          value={formatIn(
            held.reduce((sum, p) => sum + (p.area ? areaToSqft(p.area) : 0), 0),
            areaSettings.landUnit,
            areaSettings.marlaSqft,
          )}
          hint="Land you own and have not sold"
        >
          <ul className="pt-lines">
            <Line
              label="All plots"
              value={formatIn(
                data.parcels.reduce((sum, p) => sum + (p.area ? areaToSqft(p.area) : 0), 0),
                areaSettings.landUnit,
                areaSettings.marlaSqft,
              )}
            />
          </ul>
        </Tile>
        {data.finance ? (
          <>
            <Tile
              tone="indigo"
              icon={<Wallet size={18} />}
              label="Cost of land held"
              value={held.reduce((s, p) => s + p.cost, 0)}
              hint="What the land you still hold cost"
            >
              <ul className="pt-lines">
                <Line
                  label="Cost of all land"
                  value={data.parcels.reduce((s, p) => s + p.cost, 0)}
                />
              </ul>
            </Tile>
            <Tile
              tone="sky"
              icon={<HandCoins size={18} />}
              label="Due from land buyers"
              value={soldFor - received}
              hint={
                sold.length
                  ? `${pct(received, soldFor)}% of land sales received`
                  : "No land sold as-is yet"
              }
            >
              {sold.length > 0 && (
                <span className="pt-meter" aria-hidden>
                  <span style={{ width: `${pct(received, soldFor)}%` }} />
                </span>
              )}
              <ul className="pt-lines">
                <Line label="Sold for" value={soldFor} />
                <Line label="Received" value={received} />
              </ul>
            </Tile>
          </>
        ) : (
          <Tile
            tone="sky"
            icon={<HandCoins size={18} />}
            label="Sold as-is"
            value={String(sold.length)}
            hint="Plots sold without building on them"
          />
        )}
      </div>
      <section className="pt-panel lb-panel">
        <div className="pt-panel-head">
          <span className="pt-icon">
            <MapPin size={18} />
          </span>
          <div>
            <h3>Your land</h3>
            <p>Every plot, its status and money. Sell land you will not build on as-is.</p>
          </div>
          <ViewSwitch view={view} setView={setView} label="Show land as" />
        </div>
        <StatusPills
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            {
              value: "",
              label: "All land",
              count: data.parcels.length,
              tone: "slate",
              icon: <LandPlot size={14} />,
            },
            {
              value: "Held",
              label: "Held",
              count: held.length,
              tone: "emerald",
              icon: <CircleCheck size={14} />,
            },
            {
              value: "Not yet acquired",
              label: "Not yet acquired",
              count: notYet.length,
              tone: "amber",
              icon: <Clock3 size={14} />,
            },
            {
              value: "Sold",
              label: "Sold as-is",
              count: sold.length,
              tone: "sky",
              icon: <HandCoins size={14} />,
            },
          ]}
        />
        <div className="sl-filterbar">
          <SearchBox value={text} onChange={setText} placeholder="Search land, project or buyer…" />
          <span className="sl-filter-count">
            Showing <b>{rows.length}</b> of {data.parcels.length}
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
        {!data.parcels.length ? (
          <div className="pt-empty lb-empty">
            <span className="pt-icon pt-empty-icon">
              <LandPlot size={24} />
            </span>
            <h3>No land yet</h3>
            <p>Open a project and add its land in the Land tab. It will show here.</p>
            <Link className="projects-primary" to="/projects">
              Go to projects
            </Link>
          </div>
        ) : !rows.length ? (
          <p className="pt-empty-line">No land matches these filters.</p>
        ) : view === "table" ? (
          <DataGrid name="Land overview" columns={columns} rows={rows} />
        ) : (
          <div className="lb-cards">
            {rows.map((p) => {
              const st = status(p);
              const sale = p.sale;
              return (
                <article key={p.id} className="lb-card" style={toneStyle(landTones[st])}>
                  <header>
                    <span className="pt-icon">
                      <MapPin size={18} />
                    </span>
                    <div className="lb-card-title">
                      <h4>{p.name}</h4>
                      <Link to={`/projects/${p.projectCode}/land`}>{p.projectName}</Link>
                    </div>
                    <span className="sl-chip">
                      <i />
                      {st}
                    </span>
                  </header>
                  <dl className="lb-facts">
                    <div>
                      <dt>Area</dt>
                      <dd>{area(p)}</dd>
                    </div>
                    {data.finance && (
                      <div>
                        <dt>Land cost</dt>
                        <dd>{p.cost ? pkr(p.cost) : "—"}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Came from</dt>
                      <dd>
                        {p.acquisitionType === "partner_contribution" ? "Partner's land" : "Bought"}
                      </dd>
                    </div>
                    {p.hasBuilding && (
                      <div>
                        <dt>Building</dt>
                        <dd>Planned on it</dd>
                      </div>
                    )}
                  </dl>
                  {sale && data.finance && (
                    <div className="lb-sale">
                      <div className="lb-sale-head">
                        <span>
                          Sold to <b>{sale.buyer}</b> on {formatDate(sale.saleDate)}
                        </span>
                        <b>{pkr(sale.salePrice)}</b>
                      </div>
                      <span className="pt-meter" aria-hidden>
                        <span style={{ width: `${pct(sale.received, sale.salePrice)}%` }} />
                      </span>
                      <div className="lb-sale-foot">
                        <span>Received {pkr(sale.received)}</span>
                        <span>
                          {sale.salePrice - sale.received > 0
                            ? `Due ${pkr(sale.salePrice - sale.received)}`
                            : "Paid in full"}
                        </span>
                      </div>
                    </div>
                  )}
                  <div className="lb-actions">
                    <Link className="lb-btn" to={`/projects/${p.projectCode}/land`}>
                      <ExternalLink size={14} /> Open in project
                    </Link>
                    {data.finance && sale ? (
                      <button
                        type="button"
                        className="lb-btn is-main"
                        onClick={() => setViewing(p)}
                      >
                        <Banknote size={14} /> Open sale
                      </button>
                    ) : data.finance && manage && p.acquired ? (
                      <button
                        type="button"
                        className="lb-btn is-main"
                        onClick={() => setSelling(p)}
                      >
                        <HandCoins size={14} /> Sell as-is
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <p className="pt-tip">
          Add land and record its purchase inside a project's Land tab. Land that will not be built
          on can be sold here as-is.
        </p>
      </section>
      {selling && options.data && (
        <SellLand
          parcel={selling}
          options={options.data}
          close={() => setSelling(undefined)}
          saved={(m) => {
            setNotice(m);
            refresh();
          }}
        />
      )}
      {viewing && options.data && (
        <SaleDetail
          parcel={viewing}
          options={options.data}
          manage={manage}
          close={() => setViewing(undefined)}
          saved={(m) => {
            setNotice(m);
            refresh();
          }}
        />
      )}
    </div>
  );
}

type Purchase = {
  id: string;
  projectCode: string;
  projectName: string;
  parcelName: string;
  seller: string;
  agreementDate: string;
  agreedPrice: number;
  paid: number;
  remaining: number;
  costs: number;
  status: string;
  voucherId: string;
  payments: {
    id: string;
    paidOn: string;
    amount: number;
    sources: string;
    reference: string;
    status: string;
    voucherId: string;
  }[];
};
function Purchases() {
  const { data, error } = useApi<Purchase[]>("land/purchases");
  const [open, setOpen] = useState<Purchase>(),
    [filter, setFilter] = useState(""),
    [text, setText] = useState(""),
    [view, setView] = useState<"cards" | "table">("cards");
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading purchases…"}</p>;
  const posted = data.filter((p) => p.status === "posted");
  const owed = posted.filter((p) => p.remaining > 0);
  const done = posted.filter((p) => p.remaining <= 0);
  const agreed = posted.reduce((s, p) => s + p.agreedPrice, 0);
  const paid = posted.reduce((s, p) => s + p.paid, 0);
  const remaining = posted.reduce((s, p) => s + p.remaining, 0);
  const needle = text.trim().toLowerCase();
  const rows = posted
    .filter((p) => !filter || (filter === "owed" ? p.remaining > 0 : p.remaining <= 0))
    .filter(
      (p) =>
        !needle || [p.parcelName, p.projectName, p.seller].join(" ").toLowerCase().includes(needle),
    );
  return (
    <div className="lb-page" style={toneStyle("emerald")}>
      <div className="pt-summary">
        <Tile
          tone="emerald"
          icon={<FileSignature size={18} />}
          label="Agreed land price"
          value={agreed}
          hint={`${posted.length} ${posted.length === 1 ? "purchase" : "purchases"} agreed with sellers`}
        >
          <ul className="pt-lines">
            <Line label="Sellers" value={String(new Set(posted.map((p) => p.seller)).size)} />
          </ul>
        </Tile>
        <Tile
          tone="teal"
          icon={<CircleCheck size={18} />}
          label="Paid to sellers"
          value={paid}
          hint={agreed ? `${pct(paid, agreed)}% of the agreed price` : "Nothing paid yet"}
        >
          <span className="pt-meter" aria-hidden>
            <span style={{ width: `${pct(paid, agreed)}%` }} />
          </span>
          <ul className="pt-lines">
            <Line
              label="Payments made"
              value={String(
                posted.reduce(
                  (s, p) => s + p.payments.filter((x) => x.status === "posted").length,
                  0,
                ),
              )}
            />
          </ul>
        </Tile>
        <Tile
          tone={remaining ? "rose" : "slate"}
          icon={<Clock3 size={18} />}
          label="Still owed to sellers"
          value={remaining}
          hint={
            remaining
              ? `${owed.length} ${owed.length === 1 ? "plot" : "plots"} not fully paid`
              : "Every seller is paid in full"
          }
        >
          <ul className="pt-lines">
            <Line label="Fully paid plots" value={String(done.length)} />
          </ul>
        </Tile>
        <Tile
          tone="violet"
          icon={<ReceiptIcon size={18} />}
          label="Registration & other costs"
          value={posted.reduce((s, p) => s + p.costs, 0)}
          hint="Registry, transfer, broker and similar"
        />
      </div>
      <section className="pt-panel lb-panel">
        <div className="pt-panel-head">
          <span className="pt-icon">
            <FileSignature size={18} />
          </span>
          <div>
            <h3>Land purchases</h3>
            <p>Each plot you agreed to buy: what was agreed, what is paid and what is left.</p>
          </div>
          <ViewSwitch view={view} setView={setView} label="Show purchases as" />
        </div>
        <StatusPills
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            {
              value: "",
              label: "All purchases",
              count: posted.length,
              tone: "slate",
              icon: <FileSignature size={14} />,
            },
            {
              value: "owed",
              label: "Still owed",
              count: owed.length,
              tone: "rose",
              icon: <Clock3 size={14} />,
            },
            {
              value: "paid",
              label: "Paid in full",
              count: done.length,
              tone: "emerald",
              icon: <CircleCheck size={14} />,
            },
          ]}
        />
        <div className="sl-filterbar">
          <SearchBox
            value={text}
            onChange={setText}
            placeholder="Search land, project or seller…"
          />
          <span className="sl-filter-count">
            Showing <b>{rows.length}</b> of {posted.length}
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
        {!posted.length ? (
          <div className="pt-empty lb-empty">
            <span className="pt-icon pt-empty-icon">
              <FileSignature size={24} />
            </span>
            <h3>No land purchases yet</h3>
            <p>Record a land purchase in a project's Land tab. Its payments will show here.</p>
            <Link className="projects-primary" to="/projects">
              Go to projects
            </Link>
          </div>
        ) : !rows.length ? (
          <p className="pt-empty-line">No purchases match these filters.</p>
        ) : view === "table" ? (
          <DataGrid
            name="Land purchases"
            rows={rows}
            columns={[
              { key: "parcel", label: "Land", width: 140, value: (p) => p.parcelName },
              {
                key: "project",
                label: "Project",
                width: 150,
                value: (p) => p.projectName,
                render: (p) => <Link to={`/projects/${p.projectCode}/land`}>{p.projectName}</Link>,
              },
              { key: "seller", label: "Seller", width: 140, value: (p) => p.seller },
              { key: "date", label: "Agreement", width: 120, value: (p) => p.agreementDate },
              {
                key: "price",
                label: "Agreed price",
                width: 130,
                value: (p) => p.agreedPrice,
                numeric: true,
                total: true,
              },
              {
                key: "paid",
                label: "Paid",
                width: 130,
                value: (p) => p.paid,
                numeric: true,
                total: true,
              },
              {
                key: "remaining",
                label: "Remaining",
                width: 130,
                value: (p) => p.remaining,
                numeric: true,
                total: true,
              },
              {
                key: "costs",
                label: "Costs",
                width: 110,
                value: (p) => p.costs,
                numeric: true,
                total: true,
              },
              {
                key: "open",
                label: "Payments",
                width: 130,
                value: (p) => p.payments.length,
                render: (p) => (
                  <button onClick={() => setOpen(p)}>{p.payments.length} payments</button>
                ),
              },
            ]}
          />
        ) : (
          <div className="lb-cards">
            {rows.map((p) => {
              const full = p.remaining <= 0;
              return (
                <article
                  key={p.id}
                  className="lb-card"
                  style={toneStyle(full ? "emerald" : "rose")}
                >
                  <header>
                    <span className="pt-icon">
                      <MapPin size={18} />
                    </span>
                    <div className="lb-card-title">
                      <h4>{p.parcelName}</h4>
                      <Link to={`/projects/${p.projectCode}/land`}>{p.projectName}</Link>
                    </div>
                    <span className="sl-chip">
                      <i />
                      {full ? "Paid in full" : "Still owed"}
                    </span>
                  </header>
                  <p className="lb-seller">
                    Bought from <b>{p.seller || "—"}</b>
                    {p.agreementDate && <> · agreed {formatDate(p.agreementDate)}</>}
                  </p>
                  <div className="lb-progress">
                    <div>
                      <span>Paid</span>
                      <b>{pct(p.paid, p.agreedPrice)}%</b>
                    </div>
                    <span className="pt-meter" aria-hidden>
                      <span style={{ width: `${pct(p.paid, p.agreedPrice)}%` }} />
                    </span>
                  </div>
                  <dl className="lb-facts is-three">
                    <div>
                      <dt>Agreed</dt>
                      <dd title={pkr(p.agreedPrice)}>{short(p.agreedPrice)}</dd>
                    </div>
                    <div>
                      <dt>Paid</dt>
                      <dd title={pkr(p.paid)}>{short(p.paid)}</dd>
                    </div>
                    <div className={full ? undefined : "is-due"}>
                      <dt>Left to pay</dt>
                      <dd title={pkr(p.remaining)}>{short(p.remaining)}</dd>
                    </div>
                  </dl>
                  {p.costs > 0 && (
                    <p className="lb-costs">
                      <ReceiptIcon size={13} /> Registration and other costs: <b>{pkr(p.costs)}</b>
                    </p>
                  )}
                  <div className="lb-actions">
                    <Link className="lb-btn" to={`/projects/${p.projectCode}/land`}>
                      <ExternalLink size={14} /> Open in project
                    </Link>
                    <button type="button" className="lb-btn is-main" onClick={() => setOpen(p)}>
                      <Banknote size={14} /> {p.payments.length}{" "}
                      {p.payments.length === 1 ? "payment" : "payments"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      {open && (
        <SalesDialog
          title={`${open.parcelName} payments`}
          subtitle={`Paid to ${open.seller || "the seller"} for ${open.projectName}. Record or correct payments in the project's Land tab.`}
          icon={<Banknote size={18} />}
          tone="emerald"
          size="medium"
          close={() => setOpen(undefined)}
        >
          <dl className="lb-facts is-three lb-dialog-facts">
            <div>
              <dt>Agreed</dt>
              <dd>{pkr(open.agreedPrice)}</dd>
            </div>
            <div>
              <dt>Paid</dt>
              <dd>{pkr(open.paid)}</dd>
            </div>
            <div className={open.remaining > 0 ? "is-due" : undefined}>
              <dt>Left to pay</dt>
              <dd>{pkr(open.remaining)}</dd>
            </div>
          </dl>
          <div className="lb-table-wrap">
            <table className="lb-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Paid from</th>
                  <th>Reference</th>
                  <th>Entry no.</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {open.payments.length === 0 && (
                  <tr>
                    <td colSpan={5}>No payments yet.</td>
                  </tr>
                )}
                {open.payments.map((x) => (
                  <tr key={x.id} className={x.status === "void" ? "is-off" : ""}>
                    <td>{formatDate(x.paidOn)}</td>
                    <td className="lb-cap">{x.sources.replace(/_/g, " ")}</td>
                    <td>{x.reference || "—"}</td>
                    <td>{x.voucherId}</td>
                    <td className="num">
                      {pkr(x.amount)}
                      {x.status === "void" && <small> Cancelled</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SalesDialog>
      )}
    </div>
  );
}
function LandDocuments({ role }: { role: Role }) {
  const { data, error } = useApi<{ parcels: Parcel[] }>("land/overview");
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading…"}</p>;
  const projects = [
    ...new Map(data.parcels.map((p) => [p.projectCode, p.projectName])).entries(),
  ].map(([code, name]) => ({ code, name }));
  return (
    <DocumentsPanel
      query="land=1"
      manage={can(role, "manageProjects")}
      projects={projects}
      parcels={data.parcels.map((p) => ({
        id: p.parcelId,
        name: p.name,
        projectCode: p.projectCode,
      }))}
      showProject
    />
  );
}
export function Lands({
  role,
  tab,
}: {
  role: Role;
  tab: "land-list" | "purchases-payments" | "documents";
}) {
  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="LAND BANK"
        icon={<MapPin size={16} />}
        art="land"
        title="All Land"
        description="Every plot across your projects: what it cost, what you still hold, and what was sold as-is."
      />
      <SectionTabs to="/land" />
      {tab === "land-list" ? (
        <LandList role={role} />
      ) : tab === "purchases-payments" ? (
        can(role, "ledger") ? (
          <Purchases />
        ) : (
          <p role="alert">Only the owner and the accountant can see land payments.</p>
        )
      ) : (
        <LandDocuments role={role} />
      )}
    </section>
  );
}
