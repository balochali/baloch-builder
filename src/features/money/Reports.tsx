import { ChartColumn } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { balanceSheet, profitAndLoss, trialBalance, type AccountTotal } from "@baloch/shared";
import { DataGrid, whole } from "@/components/grid/DataGrid";
import {
  PageHeader,
  SectionTabs,
  Select,
  Stat,
  Text,
  pkr,
  today,
  useApi,
  type Option,
} from "./MoneyUI";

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
const yearStart = () => {
  // Fiscal year starts in July.
  const d = new Date();
  const year = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
  return `${year}-07-01`;
};

function Section({
  title,
  lines,
  total,
  totalLabel,
}: {
  title: string;
  lines: { code: string; name: string; amount: number }[];
  total: number;
  totalLabel: string;
}) {
  return (
    <>
      <tr className="money-group">
        <td colSpan={2}>{title}</td>
      </tr>
      {lines.length === 0 && (
        <tr>
          <td colSpan={2}>
            <small>Nothing recorded.</small>
          </td>
        </tr>
      )}
      {lines.map((l) => (
        <tr key={l.code || l.name}>
          <td>
            {l.code ? (
              <Link to={`/ledger?account=${l.code}`}>
                {l.code} {l.name}
              </Link>
            ) : (
              l.name
            )}
          </td>
          <td className="num">{whole(l.amount)}</td>
        </tr>
      ))}
      <tr className="money-total">
        <td>{totalLabel}</td>
        <td className="num">{whole(total)}</td>
      </tr>
    </>
  );
}
function Statement({ children }: { children: ReactNode }) {
  return (
    <div className="money-table-scroll money-report">
      <table className="money-table">
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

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
  if (tab === "by-project") {
    const rows = projects.data ?? [];
    body = projects.data ? (
      <DataGrid
        name="Report by project"
        rows={rows}
        columns={[
          {
            key: "name",
            label: "Project",
            value: (r) => r.name,
            render: (r) => (r.code ? <Link to={`/projects/${r.code}`}>{r.name}</Link> : r.name),
          },
          { key: "revenue", label: "Revenue", value: (r) => r.revenue, numeric: true, total: true },
          {
            key: "cos",
            label: "Direct project costs",
            value: (r) => r.costOfSales,
            numeric: true,
            total: true,
          },
          {
            key: "exp",
            label: "Running costs",
            value: (r) => r.expenses,
            numeric: true,
            total: true,
          },
          { key: "profit", label: "Profit", value: (r) => r.profit, numeric: true, total: true },
          { key: "land", label: "Land owned", value: (r) => r.land, numeric: true, total: true },
          {
            key: "recv",
            label: "Customers owe us",
            value: (r) => r.receivables,
            numeric: true,
            total: true,
          },
          {
            key: "adv",
            label: "Advance from buyers",
            value: (r) => r.advances,
            numeric: true,
            total: true,
          },
          {
            key: "pay",
            label: "We owe (bills and loans)",
            value: (r) => r.payables,
            numeric: true,
            total: true,
          },
          {
            key: "cap",
            label: "Partner capital (net)",
            value: (r) => r.capital,
            numeric: true,
            total: true,
          },
          { key: "cash", label: "Cash & bank", value: (r) => r.cash, numeric: true, total: true },
        ]}
      />
    ) : (
      loading(projects.error)
    );
  } else if (!totals.data) body = loading(totals.error);
  else if (tab === "trial-balance") {
    const tb = trialBalance(totals.data);
    body = (
      <>
        <div className="money-stats">
          <Stat label="Total debits (Dr)" value={pkr(tb.totalDebit)} />
          <Stat label="Total credits (Cr)" value={pkr(tb.totalCredit)} />
          <Stat
            label="Status"
            value={tb.balanced ? "Balanced" : "Not balanced"}
            tone={tb.balanced ? "good" : "bad"}
          />
        </div>
        <DataGrid
          name="Trial balance"
          rows={tb.lines.map((l) => ({ ...l, id: l.code }))}
          columns={[
            {
              key: "account",
              label: "Account",
              value: (l) => `${l.code} ${l.name}`,
              render: (l) => (
                <Link to={`/ledger?account=${l.code}`}>
                  {l.code} {l.name}
                </Link>
              ),
            },
            { key: "class", label: "Type", value: (l) => l.class },
            {
              key: "debit",
              label: "Debit",
              value: (l) => l.balanceDebit,
              numeric: true,
              total: true,
            },
            {
              key: "credit",
              label: "Credit",
              value: (l) => l.balanceCredit,
              numeric: true,
              total: true,
            },
          ]}
        />
      </>
    );
  } else if (tab === "profit-loss") {
    const pl = profitAndLoss(totals.data);
    body = (
      <>
        <div className="money-stats">
          <Stat label="Income" value={pkr(pl.revenue.total)} />
          <Stat label="Profit before running costs" value={pkr(pl.grossProfit)} />
          <Stat
            label="Net profit"
            value={pkr(pl.netProfit)}
            tone={pl.netProfit < 0 ? "bad" : "good"}
          />
        </div>
        <Statement>
          <Section
            title="Income"
            lines={pl.revenue.lines}
            total={pl.revenue.total}
            totalLabel="Total income"
          />
          <Section
            title="Direct project costs"
            lines={pl.costOfSales.lines}
            total={pl.costOfSales.total}
            totalLabel="Total direct project costs"
          />
          <tr className="money-total">
            <td>Gross profit</td>
            <td className="num">{whole(pl.grossProfit)}</td>
          </tr>
          <Section
            title="Running costs"
            lines={pl.expenses.lines}
            total={pl.expenses.total}
            totalLabel="Total running costs"
          />
          <tr className="money-total">
            <td>{pl.netProfit < 0 ? "Net loss" : "Net profit"}</td>
            <td className="num">{whole(pl.netProfit)}</td>
          </tr>
        </Statement>
      </>
    );
  } else {
    const bs = balanceSheet(totals.data);
    body = (
      <>
        <div className="money-stats">
          <Stat label="What we own" value={pkr(bs.assets.total)} />
          <Stat label="What we owe + owners' money" value={pkr(bs.totalLiabilitiesAndEquity)} />
          <Stat
            label="Status"
            value={bs.balanced ? "Balanced" : "Not balanced"}
            tone={bs.balanced ? "good" : "bad"}
          />
        </div>
        <Statement>
          <Section
            title="What we own"
            lines={bs.assets.lines}
            total={bs.assets.total}
            totalLabel="Total we own"
          />
          <Section
            title="What we owe"
            lines={bs.liabilities.lines}
            total={bs.liabilities.total}
            totalLabel="Total we owe"
          />
          <Section
            title="Owner and partners' money"
            lines={[
              ...bs.equity.lines,
              { code: "", name: "Profit to date (retained earnings)", amount: bs.equity.earnings },
            ]}
            total={bs.equity.total}
            totalLabel="Total owners' money"
          />
          <tr className="money-total">
            <td>Total liabilities and equity</td>
            <td className="num">{whole(bs.totalLiabilitiesAndEquity)}</td>
          </tr>
        </Statement>
      </>
    );
  }
  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="REPORTS"
        icon={<ChartColumn size={16} />}
        art="reports"
        title="Reports"
        description="Company books only. Personal money is reported in the Personal tab."
        action={
          <button className="projects-secondary" onClick={() => window.print()}>
            Print
          </button>
        }
      />
      <SectionTabs to="/reports" />
      <div className="money-filters">
        {ranged && <Text label="From" type="date" value={from} onChange={setFrom} />}
        <Text label={ranged ? "To" : "As of"} type="date" value={to} onChange={setTo} />
        {tab === "profit-loss" && (
          <Select label="Project" value={projectId} onChange={setProjectId}>
            <option value="">All projects and general</option>
            {(options.data?.projects ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {body}
    </section>
  );
}
