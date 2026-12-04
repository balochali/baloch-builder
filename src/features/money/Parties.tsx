import { Contact } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { can, type PartyBalance, type Role } from "@baloch/shared";
import { api } from "@/data/api";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { SalesDialog, friendlyError } from "@/features/projects/Sales";
import { PageHeader, SectionTabs, Stat, StatementTable, Text, pkr, useApi } from "./MoneyUI";

const types = {
  clients: { type: "client", label: "Buyer", plural: "Buyers" },
  suppliers: { type: "supplier", label: "Supplier", plural: "Suppliers" },
  contractors: { type: "contractor", label: "Thekedar", plural: "Thekedars" },
} as const;
type Tab = keyof typeof types;
type Statement = {
  party: { name: string; phone: string };
  lines: {
    id: string;
    voucherId: string;
    date: string;
    narration: string;
    memo: string;
    accountName: string;
    accountCode: string;
    debit: number;
    credit: number;
  }[];
};

function PartyDialog({
  type,
  label,
  party,
  close,
  saved,
}: {
  type: string;
  label: string;
  party?: PartyBalance;
  close: () => void;
  saved: () => void;
}) {
  const [name, setName] = useState(party?.name ?? ""),
    [phone, setPhone] = useState(party?.phone ?? ""),
    [cnic, setCnic] = useState(party?.cnic ?? ""),
    [address, setAddress] = useState(party?.address ?? ""),
    [notes, setNotes] = useState(party?.notes ?? ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <SalesDialog title={party ? `Edit ${party.name}` : `Add ${label.toLowerCase()}`} close={close}>
      <form
        className="money-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const body = { name, phone, cnic, address, notes, second_contact: "" };
            if (party) await api(`parties/${party.id}`, "PUT", body);
            else await api("parties", "POST", { ...body, type });
            saved();
            close();
          } catch (err) {
            setError(friendlyError(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="sales-fields">
          <Text label="Name" value={name} onChange={setName} />
          <Text label="Phone" value={phone} onChange={setPhone} />
          <Text label="CNIC (optional)" value={cnic} onChange={setCnic} />
          <Text label="Address" value={address} onChange={setAddress} />
          <Text label="Notes" value={notes} onChange={setNotes} />
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="projects-primary" disabled={busy || !name.trim()}>
          Save {label.toLowerCase()}
        </button>
      </form>
    </SalesDialog>
  );
}

export function Parties({ role, tab }: { role: Role; tab: Tab }) {
  const t = types[tab];
  const { data, error, refresh } = useApi<PartyBalance[]>(`parties/balances?type=${t.type}`);
  const [adding, setAdding] = useState(false),
    [editing, setEditing] = useState<PartyBalance>(),
    [viewing, setViewing] = useState<string>();
  const statement = useApi<Statement>(viewing ? `parties/${viewing}/statement` : null);
  const create = can(role, "postEntries");
  const edit = can(role, "postEntries");
  const rows = data ?? [];
  const sum = (key: keyof PartyBalance) => rows.reduce((s, p) => s + Number(p[key] ?? 0), 0);
  const columns: GridColumn<PartyBalance>[] = [
    {
      key: "name",
      label: "Name",
      value: (p) => p.name,
      render: (p) => <button onClick={() => setViewing(p.id)}>{p.name}</button>,
    },
    { key: "phone", label: "Phone", value: (p) => p.phone },
    ...(tab === "clients"
      ? [
          {
            key: "receivable",
            label: "They owe us",
            value: (p: PartyBalance) => p.receivable,
            numeric: true,
            total: true,
          },
          {
            key: "advances",
            label: "Advance they paid",
            value: (p: PartyBalance) => p.advances,
            numeric: true,
            total: true,
          },
        ]
      : [
          {
            key: "payable",
            label: "We owe them",
            value: (p: PartyBalance) => p.payable,
            numeric: true,
            total: true,
          },
          {
            key: "receivable",
            label: "They owe us",
            value: (p: PartyBalance) => p.receivable,
            numeric: true,
            total: true,
          },
        ]),
    {
      key: "actions",
      label: "Actions",
      value: () => "",
      render: (p) => (
        <span className="money-row-actions">
          <button onClick={() => setViewing(p.id)}>Statement</button>
          {edit && <button onClick={() => setEditing(p)}>Edit</button>}
        </span>
      ),
    },
  ];
  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="PEOPLE YOU DEAL WITH"
        icon={<Contact size={16} />}
        art="people"
        title="Buyers & Suppliers"
        description="Your buyers, suppliers and thekedars, and how much each one owes you or you owe them."
        action={
          <Link className="projects-secondary" to="/add-entry?type=bill">
            Record a bill
          </Link>
        }
      />
      <SectionTabs to="/parties" />
      <div className="money-stats">
        <Stat label={t.plural} value={rows.length} />
        {tab === "clients" ? (
          <>
            <Stat label="Buyers owe us" value={pkr(sum("receivable"))} />
            <Stat label="Advance money held" value={pkr(sum("advances"))} />
          </>
        ) : (
          <Stat
            label={`We owe ${t.plural.toLowerCase()}`}
            value={pkr(sum("payable"))}
            tone={sum("payable") ? "bad" : ""}
          />
        )}
      </div>
      <div className="money-section-head">
        <h2>{t.plural}</h2>
        {create && (
          <button className="projects-primary" onClick={() => setAdding(true)}>
            Add {t.label.toLowerCase()}
          </button>
        )}
      </div>
      {data ? (
        <DataGrid name={`Parties ${tab}`} columns={columns} rows={rows} />
      ) : (
        <p role={error ? "alert" : "status"}>{error || "Loading…"}</p>
      )}
      {(adding || editing) && (
        <PartyDialog
          type={t.type}
          label={t.label}
          party={editing}
          close={() => {
            setAdding(false);
            setEditing(undefined);
          }}
          saved={refresh}
        />
      )}
      {viewing && (
        <SalesDialog
          title={statement.data ? `${statement.data.party.name} statement` : "Statement"}
          close={() => setViewing(undefined)}
        >
          {statement.data ? (
            <StatementTable showAccount lines={statement.data.lines} />
          ) : (
            <p role={statement.error ? "alert" : "status"}>{statement.error || "Loading…"}</p>
          )}
          <p className="money-hint">
            Debit increases what the party owes us; credit increases what we owe them or have
            received.
          </p>
        </SalesDialog>
      )}
    </section>
  );
}
