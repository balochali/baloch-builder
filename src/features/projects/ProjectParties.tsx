import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  FileText,
  HardHat,
  Hash,
  Hourglass,
  Landmark,
  ListChecks,
  Phone,
  PieChart,
  ReceiptText,
  Users,
  Wallet,
} from "lucide-react";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { StatementTable, useApi } from "@/features/money/MoneyUI";
import { toneStyle, type Tone } from "@/lib/tone";
import { SalesDialog } from "./Sales";
import { ViewSwitch } from "./BuildingCards";
import { formatSummaryPKR } from "./feasibilityFormat";
import "./partners-look.css";
import "./spending-look.css";

type PartyRow = {
  id: string;
  name: string;
  type: string;
  phone: string | null;
  receivable: number;
  payable: number;
  advances: number;
  loans: number;
  spent: number;
  entries: number;
};
type SpendingRow = {
  id: string;
  code: string;
  name: string;
  class: string;
  amount: number;
  entries: number;
};
type Statement = {
  party: { name: string };
  lines: Parameters<typeof StatementTable>[0]["lines"];
};

const typeLabels: Record<string, string> = {
  client: "Buyer",
  other: "Other",
  supplier: "Supplier",
  contractor: "Thekedar",
  lender: "Lender",
  seller: "Land seller",
  person: "Person",
};
const typeTones: Record<string, Tone> = {
  contractor: "orange",
  supplier: "amber",
  client: "teal",
  lender: "violet",
  seller: "emerald",
  person: "sky",
  other: "slate",
};
/** Filter groups, in the order the builder cares about them. */
const groups: { key: string; label: string; types: string[] }[] = [
  { key: "contractor", label: "Thekedars", types: ["contractor"] },
  { key: "supplier", label: "Suppliers", types: ["supplier"] },
  { key: "client", label: "Buyers", types: ["client"] },
  { key: "lender", label: "Lenders", types: ["lender"] },
  { key: "other", label: "Others", types: ["seller", "person", "other"] },
];
const typeOrder = ["contractor", "supplier", "lender", "client", "seller", "person", "other"];
const spendTones: Tone[] = ["rose", "orange", "amber", "violet", "sky", "teal", "emerald", "pink"];

const kindLabel = (r: SpendingRow) =>
  r.class === "Cost of Sales" ? "Building cost" : "Running cost";
const full = (value: number) => `${value.toLocaleString("en-PK")} PKR`;
const short = (value: number) => (value ? formatSummaryPKR(value) : "0");
const money = (value: number) => (value ? value.toLocaleString("en-PK") : "—");
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const entriesText = (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");

function Tile({
  tone,
  icon,
  label,
  value,
  hint,
  children,
}: {
  tone: Tone;
  icon: ReactNode;
  label: string;
  value: number;
  hint: string;
  children?: ReactNode;
}) {
  return (
    <div className="pt-tile" style={toneStyle(tone)}>
      <div className="pt-tile-head">
        <span className="pt-icon">{icon}</span>
        <span>{label}</span>
      </div>
      <strong title={full(value)}>{short(value)}</strong>
      <small>{hint}</small>
      {children}
    </div>
  );
}

function Line({ label, value }: { label: string; value: number | string }) {
  return (
    <li>
      <span>{label}</span>
      {typeof value === "string" ? <b>{value}</b> : <b title={full(value)}>{short(value)}</b>}
    </li>
  );
}

/** Four boxes: what was spent, what we owe, what is owed to us, and advances and loans. */
function SpendingSummary({ spending, people }: { spending: SpendingRow[]; people: PartyRow[] }) {
  const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);
  const total = sum(spending);
  const building = sum(spending.filter((r) => r.class === "Cost of Sales"));
  const owe = people.filter((p) => p.payable > 0);
  const owed = people.filter((p) => p.receivable > 0);
  const oweTotal = owe.reduce((s, p) => s + p.payable, 0);
  const owedTotal = owed.reduce((s, p) => s + p.receivable, 0);
  const advances = people.reduce((s, p) => s + p.advances, 0);
  const loans = people.reduce((s, p) => s + p.loans, 0);
  const workers = people.filter((p) => p.type === "contractor" || p.type === "supplier").length;
  return (
    <div className="pt-summary">
      <Tile
        tone="rose"
        icon={<Wallet size={18} />}
        label="Spent on this project"
        value={total}
        hint={total ? `Across ${plural(spending.length, "type")} of spending` : "Nothing spent yet"}
      >
        <ul className="pt-lines">
          <Line label="Building cost" value={building} />
          <Line label="Running cost" value={total - building} />
        </ul>
      </Tile>
      <Tile
        tone="amber"
        icon={<Hourglass size={18} />}
        label="We still owe"
        value={oweTotal}
        hint="Unpaid bills to thekedars, suppliers and others"
      >
        <ul className="pt-lines">
          <Line label="People we owe" value={String(owe.length)} />
          <Line label="Thekedars & suppliers" value={String(workers)} />
        </ul>
      </Tile>
      <Tile
        tone="teal"
        icon={<ArrowDownLeft size={18} />}
        label="Owed to us"
        value={owedTotal}
        hint="Money others still have to pay the project"
      >
        <ul className="pt-lines">
          <Line label="People who owe us" value={String(owed.length)} />
        </ul>
      </Tile>
      <Tile
        tone="violet"
        icon={<Landmark size={18} />}
        label="Advances & loans"
        value={advances + loans}
        hint="Money taken in that we must give back or deliver for"
      >
        <ul className="pt-lines">
          <Line label="Advance from buyers" value={advances} />
          <Line label="Loans to repay" value={loans} />
        </ul>
      </Tile>
    </div>
  );
}

/** Three shortcuts into Add Entry, one for each way spending is recorded. */
function RecordSpending() {
  const actions = [
    {
      type: "expense",
      icon: <Banknote size={18} />,
      tone: "rose" as Tone,
      title: "Spent money",
      hint: "Paid today in cash or from the bank",
    },
    {
      type: "bill",
      icon: <ReceiptText size={18} />,
      tone: "amber" as Tone,
      title: "Bill to pay later",
      hint: "A thekedar or supplier bill not paid yet",
    },
    {
      type: "pay_party",
      icon: <ArrowUpRight size={18} />,
      tone: "teal" as Tone,
      title: "Paid a bill",
      hint: "Paying off a bill recorded earlier",
    },
  ];
  return (
    <div className="sp-actions">
      <div className="sp-actions-intro">
        <strong>Record spending</strong>
        <span>Pick what happened, then choose this project in the form.</span>
      </div>
      {actions.map((a) => (
        <Link
          key={a.type}
          to={`/add-entry?type=${a.type}`}
          className="sp-action"
          style={toneStyle(a.tone)}
        >
          <span className="pt-icon">{a.icon}</span>
          <span>
            <b>{a.title}</b>
            <small>{a.hint}</small>
          </span>
        </Link>
      ))}
    </div>
  );
}

/** What this project's money was spent on: a coloured bar plus one card per type. */
function SpendingByType({ code, rows }: { code: string; rows: SpendingRow[] }) {
  const [table, setTable] = useState(false);
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const sorted = [...rows].sort((a, b) => b.amount - a.amount);
  const toned = sorted.map((row, i) => ({ row, tone: spendTones[i % spendTones.length]! }));
  const columns: GridColumn<SpendingRow>[] = [
    { key: "name", label: "Spent on", value: (r) => r.name },
    { key: "class", label: "Kind", value: kindLabel },
    { key: "amount", label: "Amount", value: (r) => r.amount, numeric: true, total: true },
    {
      key: "share",
      label: "Share of spending",
      value: (r) => (total ? `${pct(r.amount, total)}%` : ""),
    },
    { key: "entries", label: "Entries", value: (r) => r.entries, numeric: true },
  ];
  return (
    <section className="pt-panel sp-panel" style={toneStyle("rose")}>
      <div className="pt-panel-head">
        <span className="pt-icon">
          <PieChart size={18} />
        </span>
        <div>
          <h3>Where the money went</h3>
          <p>Everything spent on this project, grouped by what it was for. Biggest first.</p>
        </div>
        {rows.length > 0 && (
          <ViewSwitch table={table} onChange={setTable} label="Show spending as" />
        )}
      </div>
      {!rows.length ? (
        <SpendingEmpty />
      ) : table ? (
        <>
          <DataGrid name="Project spending" columns={columns} rows={rows} />
          <p className="pt-tip">Use Export or Print above the table to share it.</p>
        </>
      ) : (
        <>
          <div className="sp-bar" aria-hidden>
            {toned.map(({ row, tone }) => (
              <span
                key={row.id}
                style={{ ...toneStyle(tone), flexGrow: Math.max(row.amount, 0) }}
                title={`${row.name}: ${pct(row.amount, total)}%`}
              />
            ))}
          </div>
          <div className="sp-types">
            {toned.map(({ row, tone }) => {
              const share = pct(row.amount, total);
              return (
                <article key={row.id} className="sp-type" style={toneStyle(tone)}>
                  <header>
                    <i />
                    <h4>{row.name}</h4>
                    <span className="pt-chip is-soft">{kindLabel(row)}</span>
                  </header>
                  <strong title={full(row.amount)}>{money(row.amount)}</strong>
                  <span className="pt-meter" aria-hidden>
                    <span style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
                  </span>
                  <p>
                    <b>{share}%</b> of all spending · {entriesText(row.entries)}
                  </p>
                </article>
              );
            })}
          </div>
          <p className="pt-tip">
            Want every single entry? Open{" "}
            <Link to={`/projects/${code}/transactions`}>Money in &amp; out</Link>.
          </p>
        </>
      )}
    </section>
  );
}

function SpendingEmpty() {
  return (
    <div className="pt-empty">
      <span className="pt-icon pt-empty-icon">
        <HardHat size={26} />
      </span>
      <h3>No spending recorded yet</h3>
      <p>
        When you buy cement, pay labour or get a thekedar’s bill, record it and it shows up here,
        grouped by type.
      </p>
      <ol className="pt-steps">
        <li>
          <b>1</b> Open Add Entry and pick Spent money or Bill to pay later
        </li>
        <li>
          <b>2</b> Choose this project and what the money was for
        </li>
        <li>
          <b>3</b> Pick the thekedar or supplier so we track what they are owed
        </li>
      </ol>
      <Link className="projects-primary" to="/add-entry?type=expense">
        <Banknote size={16} /> Add spending
      </Link>
    </div>
  );
}

/** One card per thekedar, supplier, buyer or lender, with what is owed each way. */
function PersonCard({ row, onStatement }: { row: PartyRow; onStatement: () => void }) {
  const tone = typeTones[row.type] ?? "slate";
  const status =
    row.payable > 0
      ? { label: "We owe them", cls: "waiting" }
      : row.receivable > 0
        ? { label: "They owe us", cls: "paying" }
        : row.loans > 0
          ? { label: "Loan to repay", cls: "waiting" }
          : row.advances > 0
            ? { label: "Paid us an advance", cls: "paying" }
            : row.payable < 0
              ? { label: "We paid ahead", cls: "extra" }
              : { label: "All settled", cls: "done" };
  const balance =
    row.payable > 0
      ? { label: "We still owe", value: row.payable }
      : row.receivable > 0
        ? { label: "They owe us", value: row.receivable }
        : row.loans > 0
          ? { label: "Loan to repay", value: row.loans }
          : null;
  // Buyers rarely have spending; their main figure is the advance they paid.
  const lead =
    row.type === "client" && !row.spent
      ? { label: "Advance they paid", value: row.advances }
      : { label: "Spent with them", value: row.spent };
  return (
    <article className="pt-card sp-person" style={toneStyle(tone)} aria-label={row.name}>
      <header className="pt-card-head">
        <span className="pt-avatar">{initials(row.name) || "?"}</span>
        <div>
          <h3>{row.name}</h3>
          <div className="pt-chips">
            <span className="pt-chip">{typeLabels[row.type] ?? row.type}</span>
            <span className={`pt-chip is-soft is-${status.cls}`}>{status.label}</span>
          </div>
        </div>
        <button className="projects-secondary pt-small" onClick={onStatement}>
          <FileText size={14} /> Statement
        </button>
      </header>

      <div className="pt-paid">
        <div className="pt-paid-top">
          <div>
            <small>{lead.label}</small>
            <strong title={full(lead.value)}>{money(lead.value)}</strong>
          </div>
          <div className="pt-paid-of">
            <small>{balance ? balance.label : "Balance"}</small>
            <strong title={balance ? full(balance.value) : undefined}>
              {balance ? money(balance.value) : "Nothing due"}
            </strong>
          </div>
        </div>
      </div>

      <dl className="pt-facts">
        <div>
          <dt>
            <Hourglass size={14} /> We still owe
          </dt>
          <dd>{money(row.payable)}</dd>
        </div>
        <div>
          <dt>
            <ArrowDownLeft size={14} /> Owes us
          </dt>
          <dd>{money(row.receivable)}</dd>
        </div>
        <div>
          <dt>
            <Wallet size={14} /> Advance they paid
          </dt>
          <dd>{money(row.advances)}</dd>
        </div>
        <div>
          <dt>
            <Landmark size={14} /> Loan balance
          </dt>
          <dd>{money(row.loans)}</dd>
        </div>
      </dl>

      <footer className="sp-person-foot">
        <span>
          <Phone size={13} /> {row.phone || "No phone saved"}
        </span>
        <span>
          <Hash size={13} /> {entriesText(row.entries)} on this project
        </span>
      </footer>
    </article>
  );
}

function People({ rows }: { rows: PartyRow[] }) {
  const [table, setTable] = useState(false);
  const [group, setGroup] = useState("all");
  const [viewing, setViewing] = useState<string>();
  const statement = useApi<Statement>(viewing ? `parties/${viewing}/statement` : null);
  const counts = groups
    .map((g) => ({ ...g, count: rows.filter((r) => g.types.includes(r.type)).length }))
    .filter((g) => g.count > 0);
  const chosen = groups.find((g) => g.key === group);
  const shown = (chosen ? rows.filter((r) => chosen.types.includes(r.type)) : rows)
    .slice()
    .sort((a, b) => typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type) || b.spent - a.spent);
  const columns: GridColumn<PartyRow>[] = [
    { key: "name", label: "Name", value: (r) => r.name },
    { key: "type", label: "Type", value: (r) => typeLabels[r.type] ?? r.type },
    { key: "phone", label: "Phone", value: (r) => r.phone ?? "" },
    { key: "spent", label: "Spent with them", value: (r) => r.spent, numeric: true, total: true },
    { key: "payable", label: "We still owe", value: (r) => r.payable, numeric: true, total: true },
    { key: "receivable", label: "Owes us", value: (r) => r.receivable, numeric: true, total: true },
    {
      key: "advances",
      label: "Advance they paid",
      value: (r) => r.advances,
      numeric: true,
      total: true,
    },
    { key: "loans", label: "Loan balance", value: (r) => r.loans, numeric: true, total: true },
    { key: "entries", label: "Entries", value: (r) => r.entries, numeric: true },
  ];
  return (
    <section className="pt-panel sp-panel" style={toneStyle("orange")}>
      <div className="pt-panel-head">
        <span className="pt-icon">
          <Users size={18} />
        </span>
        <div>
          <h3>Thekedars, suppliers &amp; others</h3>
          <p>
            Everyone this project has dealt with, and what is owed each way. Full contact list in{" "}
            <Link to="/parties">Buyers &amp; Suppliers</Link>.
          </p>
        </div>
        {rows.length > 0 && <ViewSwitch table={table} onChange={setTable} label="Show people as" />}
      </div>
      {!rows.length ? (
        <div className="pt-empty">
          <span className="pt-icon pt-empty-icon">
            <Users size={26} />
          </span>
          <h3>No thekedars or suppliers yet</h3>
          <p>
            When you record spending or a bill and pick who it was with, that thekedar or supplier
            appears here with what you owe them.
          </p>
          <Link className="projects-primary" to="/add-entry?type=bill">
            <ReceiptText size={16} /> Add a bill to pay later
          </Link>
        </div>
      ) : table ? (
        <>
          <DataGrid name="Project parties" columns={columns} rows={rows} />
          <p className="pt-tip">Use Export or Print above the table to share it.</p>
        </>
      ) : (
        <>
          {counts.length > 1 && (
            <div className="sp-filters" role="group" aria-label="Show only">
              <button type="button" aria-pressed={group === "all"} onClick={() => setGroup("all")}>
                <ListChecks size={14} /> Everyone <b>{rows.length}</b>
              </button>
              {counts.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={group === g.key}
                  onClick={() => setGroup(g.key)}
                  style={toneStyle(typeTones[g.types[0]!] ?? "slate")}
                >
                  <i /> {g.label} <b>{g.count}</b>
                </button>
              ))}
            </div>
          )}
          <div className="pt-cards">
            {shown.map((row) => (
              <PersonCard key={row.id} row={row} onStatement={() => setViewing(row.id)} />
            ))}
          </div>
        </>
      )}
      {viewing && (
        <SalesDialog
          title={statement.data ? `${statement.data.party.name} statement` : "Statement"}
          subtitle="Every bill and payment with this person, across all projects, oldest first."
          icon={<FileText size={18} />}
          tone="rose"
          close={() => setViewing(undefined)}
        >
          {statement.data ? (
            <StatementTable showAccount lines={statement.data.lines} />
          ) : (
            <p role={statement.error ? "alert" : "status"}>{statement.error || "Loading…"}</p>
          )}
          <div className="sl-dialog-spacer" />
        </SalesDialog>
      )}
    </section>
  );
}

/** Spending & thekedars tab: summary boxes, spending by type, and one card per person. */
export function ProjectParties({ code }: { code: string }) {
  const spending = useApi<Omit<SpendingRow, "id">[]>(`projects/${code}/spending`);
  const parties = useApi<PartyRow[]>(`projects/${code}/parties`);
  const error = spending.error || parties.error;
  if (!spending.data || !parties.data)
    return <p role={error ? "alert" : "status"}>{error || "Loading spending…"}</p>;
  const rows = spending.data.map((r) => ({ ...r, id: r.code }));
  return (
    <section className="sp-page">
      <SpendingSummary spending={rows} people={parties.data} />
      <RecordSpending />
      <SpendingByType code={code} rows={rows} />
      <People rows={parties.data} />
    </section>
  );
}
