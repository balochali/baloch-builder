import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarDays,
  ChartColumn,
  CircleAlert,
  Equal,
  HandCoins,
  Info,
  Landmark,
  Layers,
  Plus,
  Printer,
  Receipt,
  Scale,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  balanceSheet,
  naturalBalance,
  profitAndLoss,
  trialBalance,
  type AccountTotal,
} from "@baloch/shared";
import { DataGrid, whole } from "@/components/grid/DataGrid";
import { toneStyle, type Tone } from "@/lib/tone";
import { Tile } from "@/features/projects/PartnerCards";
import { formatSummaryPKR } from "@/features/projects/feasibilityFormat";
import "@/features/projects/partners-look.css";
import "@/features/projects/sales-look.css";
import "./reports-look.css";
import { PageHeader, SectionTabs, pkr, today, useApi, type Option } from "./MoneyUI";

type Tab = "trial-balance" | "profit-loss" | "balance-sheet" | "by-project";
type ProjectRow = {
  id: string;
  code: string;
  name: string;
  revenue: number;
  costOfSales: number;
  expenses: number;
  profit: number;
  land: number;
  receivables: number;
  advances: number;
  payables: number;
  capital: number;
  cash: number;
};
type Line = { code: string; name: string; amount: number };

/** Chart colours, checked for colour-blind readers in light and dark mode. */
const chart = { in: "#0d9488", out: "#e11d48", own: "#7c3aed", run: "#d97706" };

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const yearStart = () => {
  // Fiscal year starts in July.
  const d = new Date();
  const year = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
  return `${year}-07-01`;
};
export const rangePresets: { label: string; get: () => [string, string] }[] = [
  { label: "This financial year", get: () => [yearStart(), today()] },
  {
    label: "This month",
    get: () => [today().slice(0, 8) + "01", today()],
  },
  {
    label: "Last month",
    get: () => {
      const d = new Date();
      return [
        iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)),
        iso(new Date(d.getFullYear(), d.getMonth(), 0)),
      ];
    },
  },
  { label: "All time", get: () => ["", today()] },
];
const asOfPresets: { label: string; get: () => string }[] = [
  { label: "Today", get: () => today() },
  {
    label: "End of last month",
    get: () => {
      const d = new Date();
      return iso(new Date(d.getFullYear(), d.getMonth(), 0));
    },
  },
  {
    label: "End of last financial year",
    get: () => `${Number(yearStart().slice(0, 4))}-06-30`,
  },
];

export function Hint({ children, tone = "teal" }: { children: ReactNode; tone?: Tone }) {
  return (
    <p className="rp-hint" style={toneStyle(tone)}>
      <Info size={15} aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** A panel with a title, an explanation and one row per account with its share. */
export function StatementCard({
  title,
  hint,
  icon: Icon,
  tone,
  lines,
  total,
  totalLabel,
  color,
}: {
  title: string;
  hint: string;
  icon: LucideIcon;
  tone: Tone;
  lines: Line[];
  total: number;
  totalLabel: string;
  color: string;
}) {
  const base = lines.reduce((t, l) => t + Math.abs(l.amount), 0);
  return (
    <section className="pt-panel rp-card" style={toneStyle(tone)}>
      <div className="pt-panel-head">
        <span className="pt-icon">
          <Icon size={18} />
        </span>
        <div>
          <h3>{title}</h3>
          <p>{hint}</p>
        </div>
        <strong className="rp-card-total" title={whole(total)}>
          {formatSummaryPKR(total)}
        </strong>
      </div>
      {lines.length === 0 ? (
        <p className="rp-nothing">Nothing recorded in this period.</p>
      ) : (
        <ul className="rp-lines">
          {lines.map((l) => {
            const share = base ? Math.round((Math.abs(l.amount) / base) * 100) : 0;
            return (
              <li key={l.code || l.name}>
                {l.code ? (
                  <Link to={`/ledger?account=${l.code}`} title="See the entries">
                    {l.name}
                  </Link>
                ) : (
                  <span>{l.name}</span>
                )}
                <span className="rp-share" aria-hidden>
                  <span style={{ width: `${Math.max(2, share)}%`, background: color }} />
                </span>
                <b className={l.amount < 0 ? "is-negative" : ""}>{whole(l.amount)}</b>
                <small>{share < 1 && l.amount ? "<1" : share}%</small>
              </li>
            );
          })}
        </ul>
      )}
      <div className="rp-card-foot">
        <span>{totalLabel}</span>
        <b>{pkr(total)}</b>
      </div>
    </section>
  );
}

/** Horizontal bars with the name and value written beside each bar. */
export function Bars({
  rows,
}: {
  rows: { label: string; value: number; color: string; note?: string }[];
}) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="rp-bars">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${whole(r.value)}`}>
          <span className="rp-bar-label">
            <i style={{ background: r.color }} aria-hidden />
            {r.label}
          </span>
          <span className="rp-bar-track" aria-hidden>
            <span
              style={{
                width: `${Math.max(r.value ? 2 : 0, (Math.abs(r.value) / max) * 100)}%`,
                background: r.color,
              }}
            />
          </span>
          <b className={r.value < 0 ? "is-negative" : ""}>
            {r.value < 0 ? "−" : ""}
            {formatSummaryPKR(Math.abs(r.value))}
          </b>
          {r.note && <small>{r.note}</small>}
        </li>
      ))}
    </ul>
  );
}

export function ChartPanel({
  title,
  hint,
  icon: Icon,
  children,
  legend,
}: {
  title: string;
  hint: string;
  icon: LucideIcon;
  children: ReactNode;
  legend?: { label: string; color: string }[];
}) {
  return (
    <section className="pt-panel rp-chart">
      <div className="pt-panel-head">
        <span className="pt-icon">
          <Icon size={18} />
        </span>
        <div>
          <h3>{title}</h3>
          <p>{hint}</p>
        </div>
        {legend && (
          <ul className="rp-legend" aria-label="Legend">
            {legend.map((l) => (
              <li key={l.label}>
                <i style={{ background: l.color }} /> {l.label}
              </li>
            ))}
          </ul>
        )}
      </div>
      {children}
    </section>
  );
}

function StatusTile({ balanced, label }: { balanced: boolean; label: string }) {
  return (
    <Tile
      tone={balanced ? "emerald" : "rose"}
      icon={balanced ? <BadgeCheck size={17} /> : <CircleAlert size={17} />}
      label="Check"
      value={balanced ? "Balanced" : "Not balanced"}
      hint={balanced ? label : "Something does not add up. Ask your accountant to look."}
    />
  );
}

function TrialBalance({ rows }: { rows: AccountTotal[] }) {
  const tb = trialBalance(rows);
  const types = [...new Set(tb.lines.map((l) => l.class))];
  const byType = types
    .map((t) => ({
      label: t,
      value: tb.lines.filter((l) => l.class === t).reduce((s, l) => s + naturalBalance(l), 0),
    }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const typeTone: Record<string, Tone> = {
    Asset: "teal",
    Liability: "rose",
    Equity: "violet",
    Revenue: "emerald",
    "Cost of Sales": "orange",
    Expense: "amber",
  };
  const typeName: Record<string, string> = {
    Asset: "What we own",
    Liability: "What we owe",
    Equity: "Owners' money",
    Revenue: "Income",
    "Cost of Sales": "Direct project costs",
    Expense: "Running costs",
  };
  return (
    <>
      <div className="pt-summary">
        <Tile
          tone="sky"
          icon={<ArrowDownLeft size={17} />}
          label="Debit side"
          value={tb.totalDebit}
          hint="What we own and what we spent"
        />
        <Tile
          tone="violet"
          icon={<ArrowUpRight size={17} />}
          label="Credit side"
          value={tb.totalCredit}
          hint="What we owe, owners' money and income"
        />
        <StatusTile balanced={tb.balanced} label="Both sides are equal, so the books add up" />
        <Tile
          tone="amber"
          icon={<Layers size={17} />}
          label="Accounts used"
          value={String(tb.lines.length)}
          hint="Accounts with a balance on this date"
        />
      </div>
      <Hint>
        Every entry has two equal sides, so the two totals must always match. Click an account to
        see its entries.
      </Hint>
      <div className="rp-stacked">
        <ChartPanel
          title="Balance by type"
          hint="How much sits in each kind of account."
          icon={ChartColumn}
        >
          <Bars
            rows={byType.map((t) => ({
              label: typeName[t.label] ?? t.label,
              value: t.value,
              color: `var(--c-${typeTone[t.label] ?? "slate"})`,
            }))}
          />
        </ChartPanel>
        <section className="pt-panel rp-table">
          <DataGrid
            name="Trial balance"
            rows={tb.lines.map((l) => ({ ...l, id: l.code }))}
            columns={[
              {
                key: "account",
                label: "Account",
                width: 240,
                value: (l) => `${l.code} ${l.name}`,
                render: (l) => (
                  <Link to={`/ledger?account=${l.code}`}>
                    {l.name} <small>{l.code}</small>
                  </Link>
                ),
              },
              {
                key: "class",
                label: "Type",
                width: 170,
                value: (l) => typeName[l.class] ?? l.class,
                render: (l) => (
                  <span className="sl-chip" style={toneStyle(typeTone[l.class] ?? "slate")}>
                    <i />
                    {typeName[l.class] ?? l.class}
                  </span>
                ),
              },
              {
                key: "debit",
                label: "Debit",
                width: 130,
                value: (l) => l.balanceDebit,
                numeric: true,
                total: true,
              },
              {
                key: "credit",
                label: "Credit",
                width: 130,
                value: (l) => l.balanceCredit,
                numeric: true,
                total: true,
              },
            ]}
          />
        </section>
      </div>
    </>
  );
}

function ProfitLoss({ rows }: { rows: AccountTotal[] }) {
  const pl = profitAndLoss(rows);
  const costs = pl.costOfSales.total + pl.expenses.total;
  const margin = pl.revenue.total ? Math.round((pl.netProfit / pl.revenue.total) * 100) : 0;
  return (
    <>
      <div className="pt-summary">
        <Tile
          tone="teal"
          icon={<TrendingUp size={17} />}
          label="Income"
          value={pl.revenue.total}
          hint="Sales and other income"
        />
        <Tile
          tone="orange"
          icon={<Building2 size={17} />}
          label="Direct project costs"
          value={pl.costOfSales.total}
          hint="Land, building and selling costs of what was sold"
        />
        <Tile
          tone="amber"
          icon={<Receipt size={17} />}
          label="Running costs"
          value={pl.expenses.total}
          hint="Office, salaries, loan markup and other costs"
        />
        <Tile
          tone={pl.netProfit < 0 ? "rose" : "violet"}
          icon={pl.netProfit < 0 ? <TrendingDown size={17} /> : <TrendingUp size={17} />}
          label={pl.netProfit < 0 ? "Net loss" : "Net profit"}
          value={pl.netProfit}
          hint={
            pl.revenue.total
              ? `${margin}% of income`
              : pl.netProfit < 0
                ? "Costs so far, with no income yet"
                : "Income minus all costs"
          }
        />
      </div>
      <div className="rp-split">
        <ChartPanel
          title="Income, costs and profit"
          hint="Income minus direct costs minus running costs leaves the profit."
          icon={ChartColumn}
        >
          <Bars
            rows={[
              { label: "Income", value: pl.revenue.total, color: chart.in },
              { label: "Direct project costs", value: pl.costOfSales.total, color: chart.out },
              { label: "Running costs", value: pl.expenses.total, color: chart.run },
              {
                label: pl.netProfit < 0 ? "Net loss" : "Net profit",
                value: pl.netProfit,
                color: pl.netProfit < 0 ? chart.out : chart.own,
              },
            ]}
          />
          <div className="rp-equation">
            <span>
              Income <b>{formatSummaryPKR(pl.revenue.total)}</b>
            </span>
            <span className="rp-op">−</span>
            <span>
              Costs <b>{formatSummaryPKR(costs)}</b>
            </span>
            <span className="rp-op">
              <Equal size={14} />
            </span>
            <span className={pl.netProfit < 0 ? "is-negative" : "is-positive"}>
              {pl.netProfit < 0 ? "Loss" : "Profit"}{" "}
              <b>{formatSummaryPKR(Math.abs(pl.netProfit))}</b>
            </span>
          </div>
        </ChartPanel>
        <StatementCard
          title="Income"
          hint="Money earned from sales and other income."
          icon={TrendingUp}
          tone="teal"
          lines={pl.revenue.lines}
          total={pl.revenue.total}
          totalLabel="Total income"
          color={chart.in}
        />
      </div>
      <div className="rp-split is-even">
        <StatementCard
          title="Direct project costs"
          hint="What it cost to build and sell the units and land that were sold."
          icon={Building2}
          tone="orange"
          lines={pl.costOfSales.lines}
          total={pl.costOfSales.total}
          totalLabel="Total direct project costs"
          color={chart.out}
        />
        <StatementCard
          title="Running costs"
          hint="Costs of running the business, not tied to one unit."
          icon={Receipt}
          tone="amber"
          lines={pl.expenses.lines}
          total={pl.expenses.total}
          totalLabel="Total running costs"
          color={chart.run}
        />
      </div>
      <div className="rp-results">
        <div style={toneStyle("sky")}>
          <span>Gross profit</span>
          <small>Income minus direct project costs</small>
          <b>{pkr(pl.grossProfit)}</b>
        </div>
        <div style={toneStyle(pl.netProfit < 0 ? "rose" : "violet")}>
          <span>{pl.netProfit < 0 ? "Net loss" : "Net profit"}</span>
          <small>Gross profit minus running costs</small>
          <b>{pkr(pl.netProfit)}</b>
        </div>
      </div>
    </>
  );
}

function BalanceSheet({ rows }: { rows: AccountTotal[] }) {
  const bs = balanceSheet(rows);
  const own = bs.assets.total,
    owe = bs.liabilities.total,
    owners = bs.equity.total;
  const scale = Math.max(1, own, owe + Math.max(0, owners));
  const w = (v: number) => `${Math.max(0, (v / scale) * 100)}%`;
  return (
    <>
      <div className="pt-summary">
        <Tile
          tone="teal"
          icon={<Wallet size={17} />}
          label="What we own"
          value={own}
          hint="Cash, bank, land and money people owe us"
        />
        <Tile
          tone="rose"
          icon={<HandCoins size={17} />}
          label="What we owe"
          value={owe}
          hint="Loans, bills and advances from buyers"
        />
        <Tile
          tone="violet"
          icon={<Users size={17} />}
          label="Owners' money"
          value={owners}
          hint="Money put in by owners and partners, plus profit"
        />
        <StatusTile balanced={bs.balanced} label="What we own = what we owe + owners' money" />
      </div>
      <ChartPanel
        title="What we own and how it is paid for"
        hint="Everything we own is paid for either by money we owe or by the owners' own money."
        icon={Scale}
        legend={[
          { label: "What we own", color: chart.in },
          { label: "What we owe", color: chart.out },
          { label: "Owners' money", color: chart.own },
        ]}
      >
        <div className="rp-stack">
          <span className="rp-stack-label">We own</span>
          <span className="rp-stack-bar">
            <span style={{ width: w(own), background: chart.in }} title={whole(own)}>
              {formatSummaryPKR(own)}
            </span>
          </span>
          <span className="rp-stack-label">Paid for by</span>
          <span className="rp-stack-bar">
            <span style={{ width: w(owe), background: chart.out }} title={whole(owe)}>
              {owe ? "Owe " + formatSummaryPKR(owe) : ""}
            </span>
            <span
              style={{ width: w(Math.max(0, owners)), background: chart.own }}
              title={whole(owners)}
            >
              {owners > 0 ? "Owners " + formatSummaryPKR(owners) : ""}
            </span>
          </span>
        </div>
        <div className="rp-equation">
          <span>
            We own <b>{formatSummaryPKR(own)}</b>
          </span>
          <span className="rp-op">
            <Equal size={14} />
          </span>
          <span>
            We owe <b>{formatSummaryPKR(owe)}</b>
          </span>
          <span className="rp-op">
            <Plus size={14} />
          </span>
          <span>
            Owners' money <b>{formatSummaryPKR(owners)}</b>
          </span>
        </div>
      </ChartPanel>
      <div className="rp-split is-even">
        <StatementCard
          title="What we own"
          hint="Cash, bank, land, and money that buyers or others owe us."
          icon={Wallet}
          tone="teal"
          lines={bs.assets.lines}
          total={own}
          totalLabel="Total we own"
          color={chart.in}
        />
        <div className="rp-stack-cards">
          <StatementCard
            title="What we owe"
            hint="Loans, unpaid bills and advances from buyers."
            icon={HandCoins}
            tone="rose"
            lines={bs.liabilities.lines}
            total={owe}
            totalLabel="Total we owe"
            color={chart.out}
          />
          <StatementCard
            title="Owners' and partners' money"
            hint="What owners and partners put in, plus profit kept in the business."
            icon={Users}
            tone="violet"
            lines={[
              ...bs.equity.lines,
              { code: "", name: "Profit to date", amount: bs.equity.earnings },
            ]}
            total={owners}
            totalLabel="Total owners' money"
            color={chart.own}
          />
        </div>
      </div>
    </>
  );
}

function ByProject({ rows }: { rows: ProjectRow[] }) {
  const sum = (k: keyof ProjectRow) => rows.reduce((t, r) => t + Number(r[k] || 0), 0);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.revenue, r.costOfSales + r.expenses)));
  return (
    <>
      <div className="pt-summary">
        <Tile
          tone="indigo"
          icon={<Building2 size={17} />}
          label="Projects"
          value={String(rows.length)}
          hint="With money recorded in this period"
        />
        <Tile
          tone="teal"
          icon={<TrendingUp size={17} />}
          label="Income"
          value={sum("revenue")}
          hint="All projects together"
        />
        <Tile
          tone={sum("profit") < 0 ? "rose" : "violet"}
          icon={<Scale size={17} />}
          label={sum("profit") < 0 ? "Loss" : "Profit"}
          value={sum("profit")}
          hint="Income minus all costs"
        />
        <Tile
          tone="sky"
          icon={<Landmark size={17} />}
          label="Cash & bank"
          value={sum("cash")}
          hint="Money held for the projects"
        />
      </div>
      <ChartPanel
        title="Income and costs by project"
        hint="Each project's income next to everything it has cost."
        icon={ChartColumn}
        legend={[
          { label: "Income", color: chart.in },
          { label: "Costs", color: chart.out },
        ]}
      >
        {rows.length === 0 ? (
          <p className="rp-nothing">No project has money recorded in this period.</p>
        ) : (
          <ul className="rp-projects">
            {rows.map((r) => {
              const cost = r.costOfSales + r.expenses;
              return (
                <li key={r.id}>
                  <div className="rp-project-name">
                    {r.code ? <Link to={`/projects/${r.code}`}>{r.name}</Link> : r.name}
                    <small className={r.profit < 0 ? "is-negative" : "is-positive"}>
                      {r.profit < 0 ? "Loss" : "Profit"} {formatSummaryPKR(Math.abs(r.profit))}
                    </small>
                  </div>
                  <div className="rp-project-bars">
                    <span title={`Income ${whole(r.revenue)}`}>
                      <span
                        style={{ width: `${(r.revenue / max) * 100}%`, background: chart.in }}
                      />
                      <b>{formatSummaryPKR(r.revenue)}</b>
                    </span>
                    <span title={`Costs ${whole(cost)}`}>
                      <span style={{ width: `${(cost / max) * 100}%`, background: chart.out }} />
                      <b>{formatSummaryPKR(cost)}</b>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </ChartPanel>
      <section className="pt-panel rp-table">
        <div className="pt-panel-head">
          <span className="pt-icon">
            <Layers size={18} />
          </span>
          <div>
            <h3>Every project's numbers</h3>
            <p>Scroll sideways for land, what buyers owe, what we owe and cash.</p>
          </div>
        </div>
        <DataGrid
          name="Report by project"
          rows={rows}
          columns={[
            {
              key: "name",
              label: "Project",
              width: 170,
              value: (r) => r.name,
              render: (r) => (r.code ? <Link to={`/projects/${r.code}`}>{r.name}</Link> : r.name),
            },
            {
              key: "revenue",
              label: "Income",
              width: 125,
              value: (r) => r.revenue,
              numeric: true,
              total: true,
            },
            {
              key: "cos",
              label: "Direct costs",
              width: 125,
              value: (r) => r.costOfSales,
              numeric: true,
              total: true,
            },
            {
              key: "exp",
              label: "Running costs",
              width: 125,
              value: (r) => r.expenses,
              numeric: true,
              total: true,
            },
            {
              key: "profit",
              label: "Profit",
              width: 125,
              value: (r) => r.profit,
              numeric: true,
              total: true,
            },
            {
              key: "land",
              label: "Land owned",
              width: 125,
              value: (r) => r.land,
              numeric: true,
              total: true,
            },
            {
              key: "recv",
              label: "Buyers owe us",
              width: 125,
              value: (r) => r.receivables,
              numeric: true,
              total: true,
            },
            {
              key: "adv",
              label: "Advance from buyers",
              width: 150,
              value: (r) => r.advances,
              numeric: true,
              total: true,
            },
            {
              key: "pay",
              label: "We owe (bills and loans)",
              width: 170,
              value: (r) => r.payables,
              numeric: true,
              total: true,
            },
            {
              key: "cap",
              label: "Partner money (net)",
              width: 150,
              value: (r) => r.capital,
              numeric: true,
              total: true,
            },
            {
              key: "cash",
              label: "Cash & bank",
              width: 125,
              value: (r) => r.cash,
              numeric: true,
              total: true,
            },
          ]}
        />
      </section>
    </>
  );
}

const tabInfo: Record<Tab, string> = {
  "trial-balance": "Account totals: every account's balance on one date, for checking the books.",
  "profit-loss": "Profit & Loss: did the business make money in this period?",
  "balance-sheet": "What we own & owe: everything the business has and how it is paid for.",
  "by-project": "By Project: income, costs and money for each project side by side.",
};

export function Reports({ tab }: { tab: Tab }) {
  const [from, setFrom] = useState(yearStart()),
    [to, setTo] = useState(today()),
    [projectId, setProjectId] = useState("");
  const ranged = tab === "profit-loss" || tab === "by-project";
  const query = new URLSearchParams();
  if (ranged && from) query.set("from", from);
  if (to) query.set(ranged ? "to" : "asOf", to);
  if (tab === "profit-loss" && projectId) query.set("projectId", projectId);
  const totals = useApi<AccountTotal[]>(
    tab === "by-project" ? null : `reports/totals?${query.toString()}`,
  );
  const projects = useApi<ProjectRow[]>(
    tab === "by-project" ? `reports/by-project?${query}` : null,
  );
  const options = useApi<{ projects: Option[] }>(tab === "profit-loss" ? "entry-options" : null);
  const loading = (error: string) => (
    <p role={error ? "alert" : "status"}>{error || "Loading report…"}</p>
  );
  let body: ReactNode;
  if (tab === "by-project")
    body = projects.data ? <ByProject rows={projects.data} /> : loading(projects.error);
  else if (!totals.data) body = loading(totals.error);
  else if (tab === "trial-balance") body = <TrialBalance rows={totals.data} />;
  else if (tab === "profit-loss") body = <ProfitLoss rows={totals.data} />;
  else body = <BalanceSheet rows={totals.data} />;
  return (
    <section className="builder-projects money-page rp-page">
      <PageHeader
        eyebrow="REPORTS"
        icon={<ChartColumn size={16} />}
        art="reports"
        title="Reports"
        description="Company books only. Personal money is reported in the Personal tab."
        action={
          <button className="projects-secondary" onClick={() => window.print()}>
            <Printer size={15} /> Print
          </button>
        }
      />
      <SectionTabs to="/reports" />
      <section className="pt-panel rp-filters">
        <div className="rp-filter-head">
          <span className="pt-icon" aria-hidden>
            <CalendarDays size={17} />
          </span>
          <div>
            <b>{ranged ? "Which period?" : "On which date?"}</b>
            <small>{tabInfo[tab]}</small>
          </div>
        </div>
        <div className="rp-filter-row">
          <div className="rp-presets" role="group" aria-label="Quick dates">
            {ranged
              ? rangePresets.map((p) => {
                  const [f, t] = p.get();
                  return (
                    <button
                      key={p.label}
                      type="button"
                      aria-pressed={from === f && to === t}
                      onClick={() => {
                        setFrom(f);
                        setTo(t);
                      }}
                    >
                      {p.label}
                    </button>
                  );
                })
              : asOfPresets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={to === p.get()}
                    onClick={() => setTo(p.get())}
                  >
                    {p.label}
                  </button>
                ))}
          </div>
          <div className="rp-fields">
            {ranged && (
              <label>
                <span>From</span>
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
            )}
            <label>
              <span>{ranged ? "To" : "As of"}</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            {tab === "profit-loss" && (
              <label>
                <span>Project</span>
                <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">All projects and general</option>
                  {(options.data?.projects ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
      </section>
      {body}
    </section>
  );
}
