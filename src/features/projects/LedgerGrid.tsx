import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CircleAlert,
  Info,
  Landmark,
  LayoutList,
  ListTree,
  Receipt,
  Search,
  Table2,
  Undo2,
  Wallet,
} from "lucide-react";
import { PageHero } from "@/components/PageHero";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { JournalRow } from "@baloch/shared";
import { api } from "@/data/api";
import { DataGrid, whole, type GridColumn } from "@/components/grid/DataGrid";
import { formatDate } from "@/lib/dates";
import { toneStyle, type Tone } from "@/lib/tone";
import { Line, Tile } from "./PartnerCards";
import { formatSummaryPKR } from "./feasibilityFormat";
import { MoneyCharts } from "./MoneyCharts";
import "./partners-look.css";
import "./spending-look.css";
import "./sales-look.css";
import "./money-look.css";

/** Cash in hand, bank and any other 10xx cash account. */
const isCash = (code: string) => code.startsWith("10");
type Kind = "in" | "out" | "other";
const kinds: Record<Kind, { label: string; tone: Tone; icon: typeof ArrowDownLeft; hint: string }> =
  {
    in: {
      label: "Money in",
      tone: "emerald",
      icon: ArrowDownLeft,
      hint: "Money that came into your bank or cash: buyer payments, partner money, loans taken.",
    },
    out: {
      label: "Money out",
      tone: "rose",
      icon: ArrowUpRight,
      hint: "Money paid from your bank or cash: land, materials, thekedars, loan repayments.",
    },
    other: {
      label: "No cash moved",
      tone: "slate",
      icon: ArrowLeftRight,
      hint: "Entries where no bank or cash changed, such as a bill to pay later or land a partner gave.",
    },
  };
const allHint = "Every saved entry, newest first. Pick a tab to see only money in or money out.";

type Period = "" | "month" | "last" | "year";
const periods: { value: Period; label: string }[] = [
  { value: "", label: "All time" },
  { value: "month", label: "This month" },
  { value: "last", label: "Last month" },
  { value: "year", label: "This year" },
];
const localDay = () => new Date().toLocaleDateString("en-CA");
function inPeriod(date: string, period: Period) {
  if (!period) return true;
  const now = localDay();
  if (period === "month") return date.startsWith(now.slice(0, 7));
  if (period === "year") return date.startsWith(now.slice(0, 4));
  const d = new Date(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 2, 1);
  const last = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  return date.startsWith(last);
}
const monthName = (key: string) =>
  new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
type Entry = {
  id: string;
  date: string;
  narration: string;
  party: string;
  project: string;
  kind: Kind;
  amount: number;
  balanced: boolean;
  cancelled: boolean;
  reversal: boolean;
  lines: JournalRow[];
};
const viewKey = "bb-money-view2";
type View = "table" | "cards" | "lines";

/** Turns journal lines into one entry per voucher, in plain words. */
function toEntries(lines: JournalRow[]): Entry[] {
  const byVoucher = new Map<string, JournalRow[]>();
  for (const line of lines)
    byVoucher.set(line.voucherId, [...(byVoucher.get(line.voucherId) ?? []), line]);
  return [...byVoucher.entries()].map(([id, rows]) => {
    const cash = rows
      .filter((l) => isCash(l.accountCode))
      .reduce((sum, l) => sum + l.debit - l.credit, 0);
    const debits = rows.reduce((sum, l) => sum + l.debit, 0);
    const first = rows[0];
    const who = rows.find((l) => l.partner || l.party);
    return {
      id,
      date: first.date,
      narration: rows.find((l) => l.narration)?.narration ?? "",
      party: who?.partner || who?.party || "",
      project: first.projectName || first.projectCode || "",
      kind: cash > 0 ? "in" : cash < 0 ? "out" : "other",
      amount: cash ? Math.abs(cash) : debits,
      balanced: rows.reduce((s, l) => s + BigInt(l.debit) - BigInt(l.credit), 0n) === 0n,
      cancelled: rows.some((l) => l.status === "void"),
      reversal: rows.some((l) => !!l.reversalOf),
      lines: rows,
    };
  });
}

function MoneySummary({ lines }: { lines: JournalRow[] }) {
  const live = lines.filter((l) => l.status === "posted" && !l.reversalOf);
  const entries = toEntries(live);
  const cash = live.filter((l) => isCash(l.accountCode));
  const moneyIn = cash.reduce((s, l) => s + l.debit, 0);
  const moneyOut = cash.reduce((s, l) => s + l.credit, 0);
  const held = (code: string) =>
    cash.filter((l) => l.accountCode === code).reduce((s, l) => s + l.debit - l.credit, 0);
  const count = (kind: Kind) => entries.filter((e) => e.kind === kind).length;
  const cancelled = new Set(lines.filter((l) => l.status === "void").map((l) => l.voucherId)).size;
  const unbalanced = entries.filter((e) => !e.balanced).length;
  const inPct = moneyIn + moneyOut ? Math.round((moneyIn / (moneyIn + moneyOut)) * 100) : 0;
  return (
    <div className="pt-summary">
      <Tile
        tone="emerald"
        icon={<ArrowDownLeft size={18} />}
        label="Money in"
        value={moneyIn}
        hint="Came into the bank or cash"
      >
        <span className="pt-meter" aria-hidden>
          <span style={{ width: `${inPct}%` }} />
        </span>
        <ul className="pt-lines">
          <Line label="Entries" value={String(count("in"))} />
        </ul>
      </Tile>
      <Tile
        tone="rose"
        icon={<ArrowUpRight size={18} />}
        label="Money out"
        value={moneyOut}
        hint="Paid from the bank or cash"
      >
        <span className="pt-meter" aria-hidden>
          <span style={{ width: `${moneyIn + moneyOut ? 100 - inPct : 0}%` }} />
        </span>
        <ul className="pt-lines">
          <Line label="Entries" value={String(count("out"))} />
        </ul>
      </Tile>
      <Tile
        tone="indigo"
        icon={<Wallet size={18} />}
        label="Left in bank & cash"
        value={moneyIn - moneyOut}
        hint="Money in minus money out"
      >
        <ul className="pt-lines">
          <Line label="In the bank" value={held("1010")} />
          <Line label="Cash in hand" value={held("1000")} />
        </ul>
      </Tile>
      <Tile
        tone="amber"
        icon={<Receipt size={18} />}
        label="Entries saved"
        value={String(entries.length)}
        hint={
          unbalanced
            ? `${unbalanced} ${unbalanced === 1 ? "entry does" : "entries do"} not add up`
            : "Every entry adds up on both sides"
        }
      >
        <ul className="pt-lines">
          <Line label="No cash moved (paid directly, transfers)" value={String(count("other"))} />
          <Line label="Cancelled" value={String(cancelled)} />
        </ul>
      </Tile>
    </div>
  );
}

function EntryCard({
  entry,
  pick,
  showProject,
}: {
  entry: Entry;
  pick: (code: string) => void;
  showProject: boolean;
}) {
  const kind = kinds[entry.kind];
  const Icon = kind.icon;
  const from = entry.lines.filter((l) => l.credit > 0);
  const to = entry.lines.filter((l) => l.debit > 0);
  const side = (title: string, rows: JournalRow[], key: "debit" | "credit") => (
    <div className="mf-side">
      <span className="mf-side-title">{title}</span>
      {rows.length ? (
        rows.map((l) => (
          <div className="mf-line" key={l.id}>
            <button
              type="button"
              className="mf-account"
              title={`Show only ${l.accountName} (${l.accountCode})`}
              onClick={() => pick(l.accountCode)}
            >
              <i aria-hidden className={isCash(l.accountCode) ? "is-cash" : undefined} />
              <span>{l.accountName}</span>
            </button>
            <b>{whole(l[key])}</b>
          </div>
        ))
      ) : (
        <span className="mf-none">—</span>
      )}
    </div>
  );
  return (
    <article
      className={"mf-entry" + (entry.cancelled || entry.reversal ? " is-off" : "")}
      style={toneStyle(kind.tone)}
    >
      <header>
        <span className="pt-icon">
          <Icon size={18} />
        </span>
        <div className="mf-entry-title">
          <h4>{entry.narration || "Entry " + entry.id}</h4>
          <p>
            <span>{formatDate(entry.date)}</span>
            <span className="mf-no">{entry.id}</span>
            {entry.party && <span>{entry.party}</span>}
            {showProject && entry.project && <span>{entry.project}</span>}
          </p>
        </div>
        <div className="mf-entry-amount">
          <strong>
            {entry.kind === "in" ? "+ " : entry.kind === "out" ? "− " : ""}
            {whole(entry.amount)}
          </strong>
          <span className="sl-chip">
            <i />
            {entry.cancelled ? "Cancelled" : entry.reversal ? "Cancels an entry" : kind.label}
          </span>
        </div>
      </header>
      <div className="mf-flow">
        {side("Came from", from, "credit")}
        <span className="mf-arrow" aria-hidden>
          <ArrowRight size={15} />
        </span>
        {side("Went to", to, "debit")}
      </div>
      {!entry.balanced && (
        <p className="mf-warn">
          <CircleAlert size={14} /> The two sides of this entry do not add up.
        </p>
      )}
    </article>
  );
}

function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="sl-toggle">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span aria-hidden />
      {children}
    </label>
  );
}

export function LedgerGrid({
  lines,
  emptyAction,
  actions,
  inProject = false,
}: {
  lines: JournalRow[];
  emptyAction?: ReactNode;
  /** Buttons shown beside the heading, for example "Record money in". */
  actions?: ReactNode;
  /** On a project's own tab the project column and heading are not repeated. */
  inProject?: boolean;
}) {
  const [params] = useSearchParams();
  const [group, setGroup] = useState(true),
    [voided, setVoided] = useState(false),
    [account, setAccount] = useState(() => params.get("account") ?? ""),
    [direction, setDirection] = useState<"" | Kind>(""),
    [period, setPeriod] = useState<Period>(""),
    [project, setProject] = useState(""),
    [text, setText] = useState(""),
    [view, setView] = useState<View>(() => {
      try {
        const saved = localStorage.getItem(viewKey);
        return saved === "cards" || saved === "lines" ? saved : "table";
      } catch {
        return "table";
      }
    });
  useEffect(() => {
    try {
      localStorage.setItem(viewKey, view);
    } catch {
      /* Storage is optional. */
    }
  }, [view]);
  const voucher = params.get("voucher");
  const projectOf = (l: JournalRow) => l.projectName || l.projectCode || "";
  const projects = [...new Set(lines.map(projectOf).filter(Boolean))].sort();
  const scoped = lines.filter(
    (l) => inPeriod(l.date, period) && (!project || projectOf(l) === project),
  );
  const all = scoped.filter(
    (l) =>
      (voided || (l.status === "posted" && !l.reversalOf)) && (!voucher || l.voucherId === voucher),
  );
  const entries = toEntries(all);
  const kindOf = new Map(entries.map((e) => [e.id, e.kind]));
  const ordered = all
    .filter((l) => !account || l.accountCode === account)
    .filter((l) => !direction || kindOf.get(l.voucherId) === direction)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.voucherId.localeCompare(b.voucherId, undefined, { numeric: true }),
    );
  const rows = ordered.map((l, i) => {
    const running = ordered.slice(0, i + 1).reduce((sum, row) => sum + row.debit - row.credit, 0);
    const first = i === 0 || l.voucherId !== ordered[i - 1].voucherId;
    const balanced =
      all
        .filter((x) => x.voucherId === l.voucherId)
        .reduce((s, x) => s + BigInt(x.debit) - BigInt(x.credit), 0n) === 0n;
    return { ...l, running, first, balanced };
  });
  const accounts = [...new Set(lines.map((l) => l.accountCode))].sort();
  const accountName = (code: string) => lines.find((l) => l.accountCode === code)?.accountName;
  const needle = text.trim().toLowerCase();
  const shown = entries
    .filter((e) => !direction || e.kind === direction)
    .filter((e) => !account || e.lines.some((l) => l.accountCode === account))
    .filter(
      (e) =>
        !needle ||
        [e.id, e.narration, e.party, e.project, ...e.lines.map((l) => l.accountName)]
          .join(" ")
          .toLowerCase()
          .includes(needle),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.id.localeCompare(a.id, undefined, { numeric: true }),
    );
  const accountBalance = all
    .filter((l) => l.accountCode === account && l.status === "posted" && !l.reversalOf)
    .reduce((sum, l) => sum + l.debit - l.credit, 0);
  const columns: GridColumn<(typeof rows)[number]>[] = [
    {
      key: "voucher",
      label: "Entry no.",
      width: 130,
      value: (l) => l.voucherId,
      render: (l) =>
        !group || l.first ? (
          <span className="mf-cell-no">
            <b className={l.status === "void" ? "sales-void" : ""}>{l.voucherId}</b>
            {l.first && (
              <em className={l.status === "void" ? "is-void" : l.balanced ? "is-ok" : "is-bad"}>
                {l.status === "void" ? " Cancelled" : l.balanced ? " Balanced" : " Unbalanced"}
              </em>
            )}
          </span>
        ) : (
          <span className="mf-cell-cont" aria-hidden>
            ↳
          </span>
        ),
    },
    {
      key: "kind",
      label: "Type",
      width: 110,
      value: (l) => kinds[kindOf.get(l.voucherId) ?? "other"].label,
      render: (l) => {
        if (group && !l.first) return "";
        const kind = kinds[kindOf.get(l.voucherId) ?? "other"];
        return (
          <span className="sl-chip" style={toneStyle(kind.tone)}>
            <i />
            {kind.label}
          </span>
        );
      },
    },
    { key: "date", label: "Date", width: 105, value: (l) => l.date },
    {
      key: "account",
      label: "Account",
      width: account ? 180 : 210,
      value: (l) => l.accountCode + " " + l.accountName,
      render: (l) => (
        <button className="mf-account" onClick={() => setAccount(l.accountCode)}>
          <i aria-hidden className={isCash(l.accountCode) ? "is-cash" : undefined} />
          {l.accountName}
          <small>{l.accountCode}</small>
        </button>
      ),
    },
    { key: "party", label: "Party", width: 120, value: (l) => l.partner || l.party || "" },
    ...(inProject
      ? []
      : [
          {
            key: "project",
            label: "Project",
            width: 150,
            value: (l: (typeof rows)[number]) => l.projectName || l.projectCode || "",
          },
        ]),
    {
      key: "memo",
      label: "Details",
      width: account ? 180 : 220,
      value: (l) => (l.first ? l.narration : ""),
      render: (l) => (l.first ? l.narration : ""),
    },
    {
      key: "debit",
      label: "Debit (Dr)",
      width: 120,
      value: (l) => l.debit,
      numeric: true,
      total: true,
    },
    {
      key: "credit",
      label: "Credit (Cr)",
      width: 120,
      value: (l) => l.credit,
      numeric: true,
      total: true,
    },
    ...(account
      ? [
          {
            key: "running",
            label: "Running balance",
            width: 130,
            value: (l: (typeof rows)[number]) => l.running,
            numeric: true,
          },
        ]
      : []),
  ];
  const names = (rows: JournalRow[]) => rows.map((l) => l.accountName).join(", ");
  const plainColumns: GridColumn<Entry>[] = [
    { key: "date", label: "Date", width: 100, value: (e) => e.date },
    {
      key: "kind",
      label: "Type",
      width: 120,
      value: (e) => kinds[e.kind].label,
      render: (e) => (
        <span className="sl-chip" style={toneStyle(kinds[e.kind].tone)}>
          <i />
          {e.cancelled ? "Cancelled" : e.reversal ? "Cancels an entry" : kinds[e.kind].label}
        </span>
      ),
    },
    {
      key: "details",
      label: "Details",
      width: 195,
      value: (e) => e.narration,
      render: (e) => (
        <span className={"mf-cell-details" + (e.cancelled ? " sales-void" : "")}>
          {e.narration || "Entry " + e.id}
          <small>
            {e.id}
            {e.party ? " · " + e.party : ""}
            {e.kind === "other" ? " · no cash moved, " + whole(e.amount) : ""}
          </small>
        </span>
      ),
    },
    {
      key: "from",
      label: "Came from",
      width: 135,
      value: (e) => names(e.lines.filter((l) => l.credit > 0)),
    },
    {
      key: "to",
      label: "Went to",
      width: 135,
      value: (e) => names(e.lines.filter((l) => l.debit > 0)),
    },
    ...(inProject
      ? []
      : [{ key: "project", label: "Project", width: 110, value: (e: Entry) => e.project }]),
    {
      key: "in",
      label: "Money in",
      width: 110,
      value: (e) => (e.kind === "in" ? e.amount : 0),
      render: (e) => (e.kind === "in" ? <b className="mf-num-in">+ {whole(e.amount)}</b> : ""),
      numeric: true,
      total: true,
    },
    {
      key: "out",
      label: "Money out",
      width: 110,
      value: (e) => (e.kind === "out" ? e.amount : 0),
      render: (e) => (e.kind === "out" ? <b className="mf-num-out">− {whole(e.amount)}</b> : ""),
      numeric: true,
      total: true,
    },
  ];
  const chartEntries = toEntries(
    scoped.filter((l) => l.status === "posted" && !l.reversalOf),
  ).filter((e) => !account || e.lines.some((l) => l.accountCode === account));
  const filtered = !!(account || direction || text || period || project);
  const months = shown.reduce<{ key: string; items: Entry[] }[]>((list, e) => {
    const key = e.date.slice(0, 7);
    const last = list[list.length - 1];
    if (last && last.key === key) last.items.push(e);
    else list.push({ key, items: [e] });
    return list;
  }, []);
  return (
    <section className="mf-page" style={toneStyle("amber")}>
      {inProject && (
        <div className="pt-head">
          <div>
            <h2>Money in &amp; out</h2>
            <p>What came in, what went out, and what is left in the bank and cash.</p>
          </div>
          {actions && <div className="mf-head-actions">{actions}</div>}
        </div>
      )}
      <MoneySummary lines={scoped} />
      <MoneyCharts entries={chartEntries} />
      <section className="pt-panel sp-panel mf-panel">
        <div className="pt-panel-head">
          <span className="pt-icon">
            <ListTree size={18} />
          </span>
          <div>
            <h3>Transactions</h3>
            <p>
              {view === "table"
                ? "One row per entry: where the money came from, where it went, and how much."
                : view === "cards"
                  ? "One card per entry, grouped by month."
                  : "Accountant view: every line of every entry, with debit and credit."}
            </p>
          </div>
          <div className="sl-switch" role="group" aria-label="Show transactions as">
            <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>
              <Table2 size={14} /> Table
            </button>
            <button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>
              <LayoutList size={14} /> Cards
            </button>
            <button type="button" aria-pressed={view === "lines"} onClick={() => setView("lines")}>
              <BookOpen size={14} /> Accountant
            </button>
          </div>
        </div>
        <div className="mf-kinds" role="group" aria-label="Show">
          {(["", "in", "out", "other"] as const).map((k) => {
            const meta = k ? kinds[k] : undefined;
            const Icon = meta?.icon ?? Receipt;
            const n = k ? entries.filter((e) => e.kind === k).length : entries.length;
            return (
              <button
                key={k || "all"}
                type="button"
                aria-pressed={direction === k}
                style={toneStyle(meta?.tone ?? "amber")}
                onClick={() => setDirection(k)}
              >
                <Icon size={14} /> {meta?.label ?? "All entries"} <b>{n}</b>
              </button>
            );
          })}
        </div>
        <p className="mf-kind-hint" style={toneStyle(direction ? kinds[direction].tone : "amber")}>
          <Info size={15} aria-hidden />
          {direction ? kinds[direction].hint : allHint}
        </p>
        <div className="sl-filterbar mf-filterbar">
          {view === "cards" && (
            <label className="mf-search">
              <Search size={14} aria-hidden />
              <span className="sr-only">Search entries</span>
              <input
                type="search"
                placeholder="Search entries…"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
          )}
          <label>
            <span>
              <CalendarDays size={14} aria-hidden /> When
            </span>
            <select
              className="mf-small-select"
              value={period}
              onChange={(e) => setPeriod(e.target.value as Period)}
            >
              {periods.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {!inProject && projects.length > 0 && (
            <label>
              <span>Project</span>
              <select
                className="mf-small-select"
                value={project}
                onChange={(e) => setProject(e.target.value)}
              >
                <option value="">All projects</option>
                {projects.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span>Account</span>
            <select value={account} onChange={(e) => setAccount(e.target.value)}>
              <option value="">All accounts</option>
              {accounts.map((code) => (
                <option key={code} value={code}>
                  {code} {accountName(code)}
                </option>
              ))}
            </select>
          </label>
          {view === "lines" && (
            <Toggle checked={group} onChange={setGroup}>
              Group lines by entry
            </Toggle>
          )}
          <Toggle checked={voided} onChange={setVoided}>
            Show cancelled
          </Toggle>
          <span className="sl-filter-count">
            {view === "cards" && (
              <>
                Showing <b>{shown.length}</b> of {entries.length}
              </>
            )}
          </span>
          {filtered && (
            <button
              type="button"
              className="sl-clear"
              onClick={() => {
                setAccount("");
                setDirection("");
                setText("");
                setPeriod("");
                setProject("");
              }}
            >
              <Undo2 size={14} /> Clear filters
            </button>
          )}
          <Link className="mf-link" to="/accounts">
            <BookOpen size={14} /> Account list
          </Link>
        </div>
        {account && (
          <p className="mf-account-note">
            <Landmark size={16} />
            <span>
              Showing only entries that touch <b>{accountName(account)}</b> ({account}). Its balance
              now: <b>{accountBalance.toLocaleString("en-PK")}</b>
            </span>
          </p>
        )}
        {view === "table" ? (
          <DataGrid
            name="Entries plain"
            columns={plainColumns}
            rows={shown}
            emptyAction={emptyAction}
            rowClassName={(e) => (e.cancelled || e.reversal ? "mf-row-void" : undefined)}
          />
        ) : view === "cards" ? (
          shown.length ? (
            <div className="mf-months">
              {months.map((m) => {
                const sum = (k: Kind) =>
                  m.items.filter((e) => e.kind === k).reduce((t, e) => t + e.amount, 0);
                return (
                  <section key={m.key} className="mf-month" aria-label={monthName(m.key)}>
                    <header className="mf-month-head">
                      <span className="pt-icon" aria-hidden>
                        <CalendarDays size={16} />
                      </span>
                      <h4>{monthName(m.key)}</h4>
                      <span className="mf-month-count">
                        {m.items.length} {m.items.length === 1 ? "entry" : "entries"}
                      </span>
                      <span className="mf-month-sum is-in" title={whole(sum("in"))}>
                        <ArrowDownLeft size={13} aria-hidden /> In {formatSummaryPKR(sum("in"))}
                      </span>
                      <span className="mf-month-sum is-out" title={whole(sum("out"))}>
                        <ArrowUpRight size={13} aria-hidden /> Out {formatSummaryPKR(sum("out"))}
                      </span>
                    </header>
                    <div className="mf-entries">
                      {m.items.map((entry) => (
                        <EntryCard
                          key={entry.id}
                          entry={entry}
                          pick={setAccount}
                          showProject={!inProject}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="pt-empty mf-empty">
              <Receipt size={22} />
              <p>{entries.length ? "No entries match these filters." : "No money recorded yet."}</p>
              {!entries.length && emptyAction}
            </div>
          )
        ) : (
          <DataGrid
            name="All entries"
            columns={columns}
            rows={rows}
            emptyAction={emptyAction}
            rowClassName={(l) =>
              [
                group && l.first ? "mf-row-start" : group ? "mf-row-cont" : "",
                l.status === "void" ? "mf-row-void" : "",
              ].join(" ")
            }
          />
        )}
      </section>
    </section>
  );
}
export function GlobalLedger() {
  const [params] = useSearchParams();
  const [lines, setLines] = useState<JournalRow[]>(),
    [error, setError] = useState("");
  useEffect(() => {
    api<JournalRow[]>("ledger")
      .then(setLines)
      .catch((e) => setError(String(e)));
  }, []);
  return (
    <section className="builder-projects">
      <PageHero
        art="ledger"
        icon={<BookOpen size={16} />}
        eyebrow="Money"
        title="All Entries"
        description="Every amount that came in, went out or moved between accounts, newest first. Each entry shows where the money came from and where it went."
      />
      {lines ? (
        <LedgerGrid key={params.toString()} lines={lines} />
      ) : (
        <p role={error ? "alert" : "status"}>{error || "Loading ledger…"}</p>
      )}
    </section>
  );
}
