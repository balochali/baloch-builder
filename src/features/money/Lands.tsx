import { formatDate } from "@/lib/dates";
import { areaToSqft, formatIn, formatParcelArea, type AreaValue } from "@baloch/shared";
import { useAreaSettings } from "@/stores/areaStore";
import { MapPin } from "lucide-react";
import { useState } from "react";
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
    <SalesDialog title={`Sell ${parcel.name} as-is`} close={close} money>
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
    <SalesDialog title={`${parcel.name} · sold to ${sale.buyer}`} close={close} money>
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

function LandList({ role }: { role: Role }) {
  const { data, error, refresh } = useApi<{ parcels: Parcel[]; finance: boolean }>("land/overview");
  const manage = can(role, "manageProjects");
  const areaSettings = useAreaSettings();
  const options = useApi<EntryOptions>(data?.finance ? "entry-options" : null);
  const [selling, setSelling] = useState<Parcel>(),
    [viewing, setViewing] = useState<Parcel>(),
    [notice, setNotice] = useState(""),
    [filter, setFilter] = useState("");
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading land…"}</p>;
  const status = (p: Parcel) => (p.sale ? "Sold" : p.acquired ? "Held" : "Not yet acquired");
  const rows = data.parcels.filter((p) => !filter || status(p) === filter);
  const held = data.parcels.filter((p) => p.acquired && !p.sale);
  const sold = data.parcels.filter((p) => p.sale);
  const columns: GridColumn<Parcel>[] = [
    { key: "name", label: "Land", value: (p) => p.name },
    {
      key: "project",
      label: "Project",
      value: (p) => p.projectName,
      render: (p) => <Link to={`/projects/${p.projectCode}/land`}>{p.projectName}</Link>,
    },
    {
      key: "area",
      label: "Area",
      value: (p) => (p.area ? formatParcelArea(p.area, areaSettings) : ""),
    },
    {
      key: "status",
      label: "Status",
      value: status,
      render: (p) => (
        <span className={"money-badge " + (p.sale ? "sold" : p.acquired ? "" : "open")}>
          {status(p)}
        </span>
      ),
    },
    ...(data.finance
      ? ([
          { key: "cost", label: "Land cost", value: (p) => p.cost, numeric: true, total: true },
          { key: "buyer", label: "Buyer", value: (p) => p.sale?.buyer ?? "" },
          {
            key: "price",
            label: "Sale price",
            value: (p) => p.sale?.salePrice ?? 0,
            numeric: true,
            total: true,
          },
          {
            key: "received",
            label: "Received",
            value: (p) => p.sale?.received ?? 0,
            numeric: true,
            total: true,
          },
          {
            key: "gain",
            label: "Gain",
            value: (p) => (p.sale ? p.sale.salePrice - p.sale.costBasis : 0),
            numeric: true,
            total: true,
          },
          {
            key: "actions",
            label: "Actions",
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
    <>
      <div className="money-stats">
        <Stat label="Land parcels" value={data.parcels.length} />
        <Stat label="Held (acquired, unsold)" value={held.length} />
        <Stat
          label="Area held"
          value={formatIn(
            held.reduce((sum, p) => sum + (p.area ? areaToSqft(p.area) : 0), 0),
            areaSettings.landUnit,
            areaSettings.marlaSqft,
          )}
        />
        {data.finance && (
          <Stat label="Cost of land held" value={pkr(held.reduce((s, p) => s + p.cost, 0))} />
        )}
        <Stat label="Sold as-is" value={sold.length} />
        {data.finance && (
          <Stat
            label="Due from land buyers"
            value={pkr(sold.reduce((s, p) => s + p.sale!.salePrice - p.sale!.received, 0))}
          />
        )}
      </div>
      <div className="money-filters">
        <Select label="Show" value={filter} onChange={setFilter}>
          <option value="">All land</option>
          <option>Held</option>
          <option>Sold</option>
          <option>Not yet acquired</option>
        </Select>
      </div>
      {notice && <p role="status">{notice}</p>}
      <DataGrid name="Land overview" columns={columns} rows={rows} />
      <p className="money-hint">
        Add land and record its purchase inside a project's Land tab. Land that will not be built on
        can be sold here as-is.
      </p>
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
    </>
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
  const [open, setOpen] = useState<Purchase>();
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading purchases…"}</p>;
  const posted = data.filter((p) => p.status === "posted");
  return (
    <>
      <div className="money-stats">
        <Stat
          label="Agreed land price"
          value={pkr(posted.reduce((s, p) => s + p.agreedPrice, 0))}
        />
        <Stat label="Paid to sellers" value={pkr(posted.reduce((s, p) => s + p.paid, 0))} />
        <Stat
          label="Still owed to sellers"
          value={pkr(posted.reduce((s, p) => s + p.remaining, 0))}
          tone={posted.some((p) => p.remaining) ? "bad" : ""}
        />
        <Stat
          label="Registration & other costs"
          value={pkr(posted.reduce((s, p) => s + p.costs, 0))}
        />
      </div>
      <DataGrid
        name="Land purchases"
        rows={posted}
        columns={[
          { key: "parcel", label: "Land", value: (p) => p.parcelName },
          {
            key: "project",
            label: "Project",
            value: (p) => p.projectName,
            render: (p) => <Link to={`/projects/${p.projectCode}/land`}>{p.projectName}</Link>,
          },
          { key: "seller", label: "Seller", value: (p) => p.seller },
          { key: "date", label: "Agreement", value: (p) => p.agreementDate },
          {
            key: "price",
            label: "Agreed price",
            value: (p) => p.agreedPrice,
            numeric: true,
            total: true,
          },
          { key: "paid", label: "Paid", value: (p) => p.paid, numeric: true, total: true },
          {
            key: "remaining",
            label: "Remaining",
            value: (p) => p.remaining,
            numeric: true,
            total: true,
          },
          { key: "costs", label: "Costs", value: (p) => p.costs, numeric: true, total: true },
          {
            key: "open",
            label: "Payments",
            value: (p) => p.payments.length,
            render: (p) => <button onClick={() => setOpen(p)}>{p.payments.length} payments</button>,
          },
        ]}
      />
      {open && (
        <SalesDialog title={`${open.parcelName} payments`} close={() => setOpen(undefined)}>
          <div className="money-table-scroll">
            <table className="money-table">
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
                  <tr key={x.id} className={x.status === "void" ? "sales-void" : ""}>
                    <td>{x.paidOn}</td>
                    <td>{x.sources.replace(/_/g, " ")}</td>
                    <td>{x.reference}</td>
                    <td>{x.voucherId}</td>
                    <td className="num">{pkr(x.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="money-hint">Record or correct payments in the project's Land tab.</p>
        </SalesDialog>
      )}
    </>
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
