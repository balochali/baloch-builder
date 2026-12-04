import { formatDate } from "@/lib/dates";
import { LayoutDashboard } from "lucide-react";
import { Link } from "react-router-dom";
import { can, type Role } from "@baloch/shared";
import { DataGrid, whole } from "@/components/grid/DataGrid";
import { PageHeader, Stat, pkr, useApi } from "@/features/money/MoneyUI";

type DashboardData = {
  finance: boolean;
  projects: {
    id: string;
    code: string;
    name: string;
    draft: boolean;
    status: string | null;
    type: string | null;
    revenue?: number;
    costs?: number;
    cash?: number;
  }[];
  money?: { bank: number; cash: number };
  receivables?: number;
  payables?: number;
  advances?: number;
  loans?: number;
  landHeld?: number;
  month?: { from: string; revenue: number; costs: number };
  units?: { total: number; sold: number };
  overdue?: {
    projectCode: string;
    projectName: string;
    customer: string;
    label: string;
    dueDate: string;
    amount: number;
  }[];
  recent?: {
    id: string;
    date: string;
    narration: string;
    project: string | null;
    amount: number;
  }[];
};

export function Dashboard({ role }: { role: Role }) {
  const { data, error } = useApi<DashboardData>("dashboard");
  const write = can(role, "postEntries");
  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="YOUR BUSINESS AT A GLANCE"
        icon={<LayoutDashboard size={16} />}
        art="photo"
        title="Dashboard"
        description="Your money, sales and projects today, worked out from every saved entry."
        action={
          write ? (
            <>
              <Link className="projects-primary" to="/add-entry">
                Add entry
              </Link>
              <Link className="projects-secondary" to="/reports">
                Reports
              </Link>
            </>
          ) : undefined
        }
      />
      {!data ? (
        <p role={error ? "alert" : "status"}>{error || "Loading dashboard…"}</p>
      ) : (
        <>
          {data.finance && data.money && (
            <>
              <div className="money-stats">
                <Stat label="Money in banks" value={pkr(data.money.bank)} />
                <Stat label="Cash in hand" value={pkr(data.money.cash)} />
                <Stat label="Buyers still to pay" value={pkr(data.receivables ?? 0)} />
                <Stat
                  label="We owe (bills & land)"
                  value={pkr(data.payables ?? 0)}
                  tone={data.payables ? "bad" : ""}
                />
                <Stat label="Advance money from buyers" value={pkr(data.advances ?? 0)} />
                <Stat label="Loans to repay" value={pkr(data.loans ?? 0)} />
                <Stat label="Land you own (what it cost)" value={pkr(data.landHeld ?? 0)} />
                <Stat
                  label="Units sold or booked"
                  value={`${data.units?.sold ?? 0} of ${data.units?.total ?? 0}`}
                />
              </div>
              <div className="money-stats">
                <Stat label="Income this month" value={pkr(data.month?.revenue ?? 0)} />
                <Stat label="Costs this month" value={pkr(data.month?.costs ?? 0)} />
                <Stat
                  label="Profit this month"
                  value={pkr((data.month?.revenue ?? 0) - (data.month?.costs ?? 0))}
                  tone={(data.month?.revenue ?? 0) - (data.month?.costs ?? 0) < 0 ? "bad" : "good"}
                />
              </div>
              <section className="money-section">
                <div className="money-section-head">
                  <h2>Overdue instalments</h2>
                  <span>{pkr((data.overdue ?? []).reduce((s, o) => s + o.amount, 0))}</span>
                </div>
                <div className="money-table-scroll">
                  <table className="money-table">
                    <thead>
                      <tr>
                        <th>Due</th>
                        <th>Customer</th>
                        <th>Project</th>
                        <th>Instalment</th>
                        <th className="num">Unpaid</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.overdue ?? []).length === 0 && (
                        <tr>
                          <td colSpan={5}>Nothing overdue.</td>
                        </tr>
                      )}
                      {(data.overdue ?? []).slice(0, 10).map((o, i) => (
                        <tr key={i}>
                          <td>{formatDate(o.dueDate)}</td>
                          <td>{o.customer}</td>
                          <td>
                            <Link to={`/projects/${o.projectCode}/sales`}>{o.projectName}</Link>
                          </td>
                          <td>{o.label}</td>
                          <td className="num">{whole(o.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
          <section className="money-section">
            <div className="money-section-head">
              <h2>Projects</h2>
              <Link to="/projects">All projects</Link>
            </div>
            <DataGrid
              name="Dashboard projects"
              rows={data.projects ?? []}
              columns={[
                {
                  key: "name",
                  label: "Project",
                  value: (p) => p.name,
                  render: (p) => <Link to={`/projects/${p.code}`}>{p.name}</Link>,
                },
                { key: "type", label: "Type", value: (p) => p.type ?? "" },
                {
                  key: "status",
                  label: "Status",
                  value: (p) => (p.draft ? "Draft" : (p.status ?? "")),
                },
                ...(data.finance
                  ? [
                      {
                        key: "revenue",
                        label: "Revenue",
                        value: (p: DashboardData["projects"][number]) => p.revenue ?? 0,
                        numeric: true,
                        total: true,
                      },
                      {
                        key: "costs",
                        label: "Costs",
                        value: (p: DashboardData["projects"][number]) => p.costs ?? 0,
                        numeric: true,
                        total: true,
                      },
                      {
                        key: "cash",
                        label: "Project cash & bank",
                        value: (p: DashboardData["projects"][number]) => p.cash ?? 0,
                        numeric: true,
                        total: true,
                      },
                    ]
                  : []),
              ]}
            />
          </section>
          {data.finance && (
            <section className="money-section">
              <div className="money-section-head">
                <h2>Latest entries</h2>
                <Link to="/ledger">Open ledger</Link>
              </div>
              <div className="money-table-scroll">
                <table className="money-table">
                  <tbody>
                    {(data.recent ?? []).length === 0 && (
                      <tr>
                        <td>No entries yet.</td>
                      </tr>
                    )}
                    {(data.recent ?? []).map((v) => (
                      <tr key={v.id}>
                        <td>{formatDate(v.date)}</td>
                        <td>
                          <Link to={`/ledger?voucher=${v.id}`}>{v.id}</Link>
                        </td>
                        <td>
                          {v.narration}
                          {v.project ? <small> · {v.project}</small> : null}
                        </td>
                        <td className="num">{whole(v.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </section>
  );
}
