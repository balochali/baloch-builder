import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  CircleCheck,
  Contact,
  FileText,
  HardHat,
  IdCard,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Receipt,
  ShoppingBag,
  StickyNote,
  Trophy,
  Truck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { can, type PartyBalance, type Role } from "@baloch/shared";
import { api } from "@/data/api";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { toneStyle, type Tone } from "@/lib/tone";
import { Field, Footer, SalesDialog, Section, friendlyError } from "@/features/projects/Sales";
import { Line, Tile } from "@/features/projects/PartnerCards";
import { formatSummaryPKR } from "@/features/projects/feasibilityFormat";
import { SearchBox, StatusPills, ViewSwitch } from "./Lands";
import { Bars, ChartPanel, Hint } from "./Reports";
import { PageHeader, SectionTabs, StatementTable, pkr, useApi } from "./MoneyUI";
import "@/features/projects/partners-look.css";
import "@/features/projects/sales-look.css";
import "./land-bank-look.css";
import "./reports-look.css";
import "@/features/projects/partners-page-look.css";
import "./parties-look.css";

type Key = "receivable" | "payable" | "advances";
type Amount = {
  key: Key;
  /** Column name in the table and on the cards. */
  label: string;
  /** Summary box title. */
  tile: string;
  hint: string;
  tone: Tone;
  icon: LucideIcon;
  /** Status shown on a person who has this amount open. */
  status: string;
  /** What one person carries on this side (open money only, never below zero). */
  pick: (p: PartyBalance) => number;
  /** Title of the chart for this amount, and its line when nobody has it. */
  chart: string;
  none: string;
  color: string;
};
type Kind = {
  type: string;
  label: string;
  plural: string;
  tone: Tone;
  icon: LucideIcon;
  who: string;
  /** What money each person mostly carries, then the other side. */
  main: Amount;
  other: Amount;
  /** Shortcut in the banner. */
  record: { label: string; to: string };
  /** Words for the two sides of a statement. */
  sides: { debit: string; credit: string };
};

const color = { in: "#0d9488", owe: "#e11d48", held: "#7c3aed" };
const theyOweUs = (plural: string): Amount => ({
  key: "receivable",
  label: "They owe us",
  tile: `${plural} owe us`,
  hint: "Money still to come in from them",
  tone: "teal",
  icon: ArrowDownLeft,
  status: "Owes us",
  pick: (p) => Math.max(0, p.receivable),
  chart: "Who owes us the most",
  none: `No ${plural.toLowerCase()} owe you money right now.`,
  color: color.in,
});
const weOweThem = (plural: string): Amount => ({
  key: "payable",
  label: "We owe them",
  tile: `We owe ${plural.toLowerCase()}`,
  hint: "Bills you have not paid yet",
  tone: "rose",
  icon: ArrowUpRight,
  status: "We owe them",
  pick: (p) => Math.max(0, p.payable),
  chart: "Who we owe the most",
  none: `You do not owe any ${plural.toLowerCase()} right now.`,
  color: color.owe,
});
/** Paid to a supplier or thekedar before their bill, or more than the bill. */
const paidAhead = (plural: string): Amount => ({
  key: "receivable",
  label: "Paid ahead",
  tile: `Paid ahead to ${plural.toLowerCase()}`,
  hint: "Advances or extra money you paid before their bill",
  tone: "violet",
  icon: Receipt,
  status: "Paid ahead",
  pick: (p) => Math.max(0, p.receivable) + Math.max(0, -p.payable),
  chart: "Who you paid ahead",
  none: `You have not paid any ${plural.toLowerCase()} ahead.`,
  color: color.held,
});
const kinds = {
  clients: {
    type: "client",
    label: "Buyer",
    plural: "Buyers",
    tone: "teal",
    icon: ShoppingBag,
    who: "People who buy flats, shops or land from you",
    main: theyOweUs("Buyers"),
    other: {
      key: "advances",
      label: "Advance they paid",
      tile: "Advance money held",
      hint: "Paid before the sale was booked. You hold it for them.",
      tone: "violet",
      icon: Receipt,
      status: "Paid advance",
      // Money paid beyond what they were charged is also held for them.
      pick: (p) => Math.max(0, p.advances) + Math.max(0, -p.receivable),
      chart: "Advance money held, by buyer",
      none: "No buyer has paid an advance yet.",
      color: color.held,
    },
    record: { label: "Receive a payment", to: "/add-entry?type=receive" },
    sides: { debit: "Charged to them", credit: "Paid by them" },
  },
  suppliers: {
    type: "supplier",
    label: "Supplier",
    plural: "Suppliers",
    tone: "amber",
    icon: Truck,
    who: "Shops and companies you buy material from",
    main: weOweThem("Suppliers"),
    other: paidAhead("Suppliers"),
    record: { label: "Record a bill", to: "/add-entry?type=bill" },
    sides: { debit: "Paid to them", credit: "Billed to us" },
  },
  contractors: {
    type: "contractor",
    label: "Thekedar",
    plural: "Thekedars",
    tone: "orange",
    icon: HardHat,
    who: "Contractors who do labour and building work",
    main: weOweThem("Thekedars"),
    other: paidAhead("Thekedars"),
    record: { label: "Record a bill", to: "/add-entry?type=bill" },
    sides: { debit: "Paid to them", credit: "Billed to us" },
  },
} satisfies Record<string, Kind>;
type Tab = keyof typeof kinds;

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

const personTones: Tone[] = ["teal", "violet", "sky", "amber", "rose", "indigo", "emerald"];
const short = (n: number) => (n ? formatSummaryPKR(n) : "0");
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
/** One status per person, from the main amount first. */
const statusOf = (k: Kind, p: PartyBalance) =>
  k.main.pick(p) > 0 ? "main" : k.other.pick(p) > 0 ? "other" : "settled";

function PartyDialog({
  kind,
  party,
  close,
  saved,
}: {
  kind: Kind;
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
  const label = kind.label.toLowerCase();
  return (
    <SalesDialog
      title={party ? `Edit ${party.name}` : `Add ${label}`}
      subtitle={`${kind.who}. Only the name is required.`}
      icon={party ? <Pencil size={18} /> : <UserPlus size={18} />}
      tone={kind.tone}
      size="medium"
      close={close}
    >
      <form
        className="bs-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            const body = { name, phone, cnic, address, notes, second_contact: "" };
            if (party) await api(`parties/${party.id}`, "PUT", body);
            else await api("parties", "POST", { ...body, type: kind.type });
            saved();
            close();
          } catch (err) {
            setError(friendlyError(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Section
          n={1}
          title={`Who is the ${label}?`}
          hint="The name shows on bills and statements."
        >
          <div className="sales-fields">
            <Field
              label="Name"
              value={name}
              onChange={setName}
              placeholder={kind.type === "client" ? "Full name" : "Person or company name"}
            />
            <Field label="Phone" value={phone} onChange={setPhone} placeholder="03xx-xxxxxxx" />
          </div>
        </Section>
        <Section n={2} title="More details" hint="Optional. Useful on agreements and receipts.">
          <div className="sales-fields">
            <Field
              label="CNIC (optional)"
              value={cnic}
              onChange={setCnic}
              placeholder="xxxxx-xxxxxxx-x"
            />
            <Field label="Address (optional)" value={address} onChange={setAddress} />
            <div className="sl-span">
              <Field
                label="Notes (optional)"
                value={notes}
                onChange={setNotes}
                placeholder={
                  kind.type === "client" ? "e.g. Flat 3B, Block A" : "e.g. Cement, steel"
                }
              />
            </div>
          </div>
        </Section>
        {error && <p role="alert">{error}</p>}
        <Footer reason={!name.trim() && `Enter the ${label}'s name to save.`}>
          <button type="button" className="projects-secondary" onClick={close}>
            Cancel
          </button>
          <button className="projects-primary" disabled={busy || !name.trim()}>
            {busy ? "Saving…" : `Save ${label}`}
          </button>
        </Footer>
      </form>
    </SalesDialog>
  );
}

function StatementDialog({
  kind,
  person,
  close,
}: {
  kind: Kind;
  person: PartyBalance;
  close: () => void;
}) {
  const statement = useApi<Statement>(`parties/${person.id}/statement`);
  const lines = statement.data?.lines ?? [];
  const debit = lines.reduce((t, l) => t + l.debit, 0);
  const credit = lines.reduce((t, l) => t + l.credit, 0);
  const net = debit - credit;
  return (
    <SalesDialog
      title={`${person.name} statement`}
      subtitle="Every charge and payment with this person, oldest first."
      icon={<FileText size={18} />}
      tone={kind.tone}
      close={close}
    >
      {statement.data ? (
        <div className="bs-statement">
          <div className="bs-mini">
            <div style={toneStyle("sky")}>
              <span>{kind.sides.debit}</span>
              <b title={pkr(debit)}>{short(debit)}</b>
            </div>
            <div style={toneStyle("violet")}>
              <span>{kind.sides.credit}</span>
              <b title={pkr(credit)}>{short(credit)}</b>
            </div>
            <div style={toneStyle(net > 0 ? "teal" : net < 0 ? "rose" : "emerald")}>
              <span>
                {net > 0 ? "They owe you" : net < 0 ? "You owe or hold for them" : "Balance"}
              </span>
              <b title={pkr(Math.abs(net))}>{net ? short(Math.abs(net)) : "Settled"}</b>
            </div>
          </div>
          <StatementTable showAccount lines={lines} labels={kind.sides} />
          <Hint tone={kind.tone}>
            Balance above zero means they owe you. Below zero means you owe them, or you are holding
            their advance.
          </Hint>
        </div>
      ) : (
        <p role={statement.error ? "alert" : "status"}>{statement.error || "Loading…"}</p>
      )}
    </SalesDialog>
  );
}

export function Parties({ role, tab }: { role: Role; tab: Tab }) {
  const kind: Kind = kinds[tab];
  const { data, error, refresh } = useApi<PartyBalance[]>(`parties/balances?type=${kind.type}`);
  const [adding, setAdding] = useState(false),
    [editing, setEditing] = useState<PartyBalance>(),
    [viewing, setViewing] = useState<PartyBalance>(),
    [filter, setFilter] = useState(""),
    [text, setText] = useState(""),
    [view, setView] = useState<"cards" | "table">(
      () => (localStorage.getItem("bb-parties-view") as "cards") || "table",
    );
  const manage = can(role, "postEntries");
  const people = data ?? [];
  const { main, other } = kind;
  const sum = (a: Amount) => people.reduce((s, p) => s + a.pick(p), 0);
  const net = people.reduce((s, p) => s + Number(p[main.key] ?? 0), 0);
  const count = (s: string) => people.filter((p) => statusOf(kind, p) === s).length;
  const top = [...people].sort((a, b) => main.pick(b) - main.pick(a))[0];
  const topOther = [...people].sort((a, b) => other.pick(b) - other.pick(a))[0];
  // The biggest open amount: what they owe first, else what we hold or paid ahead.
  const biggest =
    top && main.pick(top) > 0
      ? { p: top, a: main }
      : topOther && other.pick(topOther) > 0
        ? { p: topOther, a: other }
        : undefined;
  const needle = text.trim().toLowerCase();
  const rows = people.filter(
    (p) =>
      (!filter || statusOf(kind, p) === filter) &&
      (view === "table" ||
        !needle ||
        [p.name, p.phone, p.cnic, p.address, p.notes].some((v) =>
          v?.toLowerCase().includes(needle),
        )),
  );
  const pickView = (v: "cards" | "table") => {
    localStorage.setItem("bb-parties-view", v);
    setView(v);
  };
  const statusChip = (p: PartyBalance) => {
    const s = statusOf(kind, p);
    const a = s === "main" ? main : s === "other" ? other : undefined;
    return (
      <span className="sl-chip bs-chip" style={toneStyle(a?.tone ?? "emerald")}>
        <i />
        {a?.status ?? "Settled"}
      </span>
    );
  };
  const chartRows = (a: Amount) =>
    people
      .filter((p) => a.pick(p) > 0)
      .sort((x, y) => a.pick(y) - a.pick(x))
      .slice(0, 6)
      .map((p) => ({ label: p.name, value: a.pick(p), color: a.color }));

  // The table keeps the plain account balances, as before.
  const money = (key: Key, label: string, width: number): GridColumn<PartyBalance> => ({
    key,
    label,
    value: (p) => p[key],
    numeric: true,
    total: true,
    width,
  });
  const columns: GridColumn<PartyBalance>[] = [
    {
      key: "name",
      label: kind.label,
      value: (p) => p.name,
      render: (p) => (
        <button type="button" className="bs-name" onClick={() => setViewing(p)}>
          {p.name}
        </button>
      ),
      width: 190,
    },
    { key: "phone", label: "Phone", value: (p) => p.phone || "—", width: 120 },
    { key: "address", label: "Address", value: (p) => p.address || "—", width: 140 },
    ...(kind.type === "client"
      ? [money("receivable", "They owe us", 135), money("advances", "Advance they paid", 155)]
      : [money("payable", "We owe them", 135), money("receivable", "They owe us", 135)]),
    {
      key: "status",
      label: "Status",
      value: (p) => {
        const s = statusOf(kind, p);
        return s === "main" ? main.status : s === "other" ? other.status : "Settled";
      },
      render: statusChip,
      width: 140,
    },
    {
      key: "actions",
      label: "Actions",
      value: () => "",
      render: (p) => (
        <span className="money-row-actions bs-row-actions">
          <button type="button" onClick={() => setViewing(p)}>
            <FileText size={13} aria-hidden /> Statement
          </button>
          {manage && (
            <button type="button" onClick={() => setEditing(p)}>
              <Pencil size={13} aria-hidden /> Edit
            </button>
          )}
        </span>
      ),
      width: 170,
    },
  ];
  const KindIcon = kind.icon;
  const label = kind.label.toLowerCase();

  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="PEOPLE YOU DEAL WITH"
        icon={<Contact size={16} />}
        art="people"
        title="Buyers & Suppliers"
        description="Your buyers, suppliers and thekedars, and how much each one owes you or you owe them."
        action={
          <>
            {manage && (
              <button type="button" className="projects-primary" onClick={() => setAdding(true)}>
                <UserPlus size={16} /> Add {label}
              </button>
            )}
            <Link className="projects-secondary" to={kind.record.to}>
              {kind.record.label}
            </Link>
          </>
        }
      />
      <SectionTabs to="/parties" />
      <div className="lb-page rp-page pm-page bs-page" style={toneStyle(kind.tone)}>
        {!data ? (
          <p role={error ? "alert" : "status"}>{error || "Loading…"}</p>
        ) : (
          <>
            <div className="pt-summary">
              <Tile
                tone={kind.tone}
                icon={<KindIcon size={18} />}
                label={kind.plural}
                value={String(people.length)}
                hint={kind.who}
              >
                <ul className="pt-lines">
                  <Line label="With money open" value={String(people.length - count("settled"))} />
                  <Line label="Settled" value={String(count("settled"))} />
                </ul>
              </Tile>
              <Tile
                tone={main.tone}
                icon={<main.icon size={18} />}
                label={main.tile}
                value={sum(main)}
                hint={
                  count("main") ? `${main.hint} · ${count("main")} of ${people.length}` : main.hint
                }
              >
                {net !== sum(main) && (
                  <ul className="pt-lines">
                    <Line
                      label={`After money ${kind.type === "client" ? "overpaid" : "paid ahead"}`}
                      value={net}
                    />
                  </ul>
                )}
              </Tile>
              <Tile
                tone={other.tone}
                icon={<other.icon size={18} />}
                label={other.tile}
                value={sum(other)}
                hint={other.hint}
              />
              <Tile
                tone="amber"
                icon={<Trophy size={18} />}
                label="Biggest balance"
                value={biggest ? biggest.p.name : "Nobody"}
                hint={
                  biggest
                    ? `${biggest.a.label}: ${pkr(biggest.a.pick(biggest.p))}`
                    : "Everyone is settled"
                }
              />
            </div>

            {people.length > 0 && (
              <div className="bs-charts">
                {[main, other].map((a) => {
                  const bars = chartRows(a);
                  return (
                    <ChartPanel
                      key={a.label}
                      title={a.chart}
                      hint={
                        bars.length > 1
                          ? `Top ${bars.length} ${kind.plural.toLowerCase()}, biggest first.`
                          : `${kind.plural} with money open on this side.`
                      }
                      icon={BarChart3}
                      legend={[{ label: a.label, color: a.color }]}
                    >
                      {bars.length ? (
                        <Bars rows={bars} />
                      ) : (
                        <p className="bs-chart-empty">
                          <CircleCheck size={18} aria-hidden /> {a.none}
                        </p>
                      )}
                    </ChartPanel>
                  );
                })}
              </div>
            )}

            {!people.length ? (
              <div className="pt-empty">
                <span className="pt-icon pt-empty-icon">
                  <KindIcon size={24} />
                </span>
                <h3>No {kind.plural.toLowerCase()} yet</h3>
                <p>
                  {kind.who}. Add one here, then record their bills and payments from Add Entry.
                </p>
                {manage && (
                  <button
                    type="button"
                    className="projects-primary"
                    onClick={() => setAdding(true)}
                  >
                    <Plus size={16} /> Add {label}
                  </button>
                )}
              </div>
            ) : (
              <section className="pt-panel lb-panel">
                <div className="pt-panel-head">
                  <span className="pt-icon">
                    <Users size={18} />
                  </span>
                  <div>
                    <h3>Your {kind.plural.toLowerCase()}</h3>
                    <p>Click a name to see every charge and payment with them.</p>
                  </div>
                  <ViewSwitch
                    view={view}
                    setView={pickView}
                    label={`Show ${kind.plural.toLowerCase()} as`}
                  />
                </div>
                <StatusPills
                  label="Show"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    {
                      value: "",
                      label: `All ${kind.plural.toLowerCase()}`,
                      count: people.length,
                      tone: "slate",
                      icon: <Users size={14} />,
                    },
                    {
                      value: "main",
                      label: main.status,
                      count: count("main"),
                      tone: main.tone,
                      icon: <main.icon size={14} />,
                    },
                    {
                      value: "other",
                      label: other.status,
                      count: count("other"),
                      tone: other.tone,
                      icon: <other.icon size={14} />,
                    },
                    {
                      value: "settled",
                      label: "Settled",
                      count: count("settled"),
                      tone: "emerald",
                      icon: <CircleCheck size={14} />,
                    },
                  ]}
                />
                {view === "cards" && (
                  <div className="sl-filterbar">
                    <SearchBox
                      value={text}
                      onChange={setText}
                      placeholder="Search name, phone, CNIC or address…"
                    />
                    <span className="sl-filter-count">
                      Showing <b>{rows.length}</b> of {people.length}
                    </span>
                  </div>
                )}
                {!rows.length ? (
                  <p className="pt-empty-line">
                    No {kind.plural.toLowerCase()} match these filters.
                  </p>
                ) : view === "table" ? (
                  <DataGrid name={`Parties ${tab}`} columns={columns} rows={rows} />
                ) : (
                  <div className="lb-cards">
                    {rows.map((p, i) => (
                      <article
                        key={p.id}
                        className="lb-card pm-card"
                        style={toneStyle(personTones[i % personTones.length]!)}
                      >
                        <header>
                          <span className="pm-avatar">{initials(p.name) || "?"}</span>
                          <div className="lb-card-title">
                            <h4>
                              <button
                                type="button"
                                className="bs-name"
                                onClick={() => setViewing(p)}
                              >
                                {p.name}
                              </button>
                            </h4>
                            <span className="pm-sub">
                              <Phone size={12} aria-hidden /> {p.phone || "No phone"}
                            </span>
                          </div>
                          {statusChip(p)}
                        </header>
                        <dl className="lb-facts">
                          {[main, other].map((a) => (
                            <div
                              key={a.label}
                              className={a.pick(p) > 0 ? "bs-open" : undefined}
                              style={toneStyle(a.tone)}
                            >
                              <dt>{a.label}</dt>
                              <dd title={pkr(a.pick(p))}>{short(a.pick(p))}</dd>
                            </div>
                          ))}
                        </dl>
                        <ul className="bs-details">
                          <li>
                            <IdCard size={13} aria-hidden /> {p.cnic || "No CNIC"}
                          </li>
                          <li>
                            <MapPin size={13} aria-hidden /> {p.address || "No address"}
                          </li>
                          {p.notes && (
                            <li>
                              <StickyNote size={13} aria-hidden /> {p.notes}
                            </li>
                          )}
                        </ul>
                        <div className="lb-actions">
                          <button
                            type="button"
                            className="lb-btn is-main"
                            onClick={() => setViewing(p)}
                          >
                            <FileText size={14} /> Statement
                          </button>
                          {manage && (
                            <button type="button" className="lb-btn" onClick={() => setEditing(p)}>
                              <Pencil size={14} /> Edit
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                    {manage && (
                      <button
                        type="button"
                        className="pm-add-card bs-add-card"
                        onClick={() => setAdding(true)}
                      >
                        <UserPlus size={22} />
                        <b>Add {label}</b>
                        <span>Name is all you need to start.</span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
      {(adding || editing) && (
        <PartyDialog
          kind={kind}
          party={editing}
          close={() => {
            setAdding(false);
            setEditing(undefined);
          }}
          saved={refresh}
        />
      )}
      {viewing && (
        <StatementDialog kind={kind} person={viewing} close={() => setViewing(undefined)} />
      )}
    </section>
  );
}
