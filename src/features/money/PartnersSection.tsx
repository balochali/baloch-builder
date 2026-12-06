import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Clock3,
  FileText,
  HandCoins,
  Handshake,
  PiggyBank,
  TrendingUp,
  UserRound,
  Users,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { JournalRow, Role } from "@baloch/shared";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { toneStyle } from "@/lib/tone";
import { Tile } from "@/features/projects/PartnerCards";
import { PartnersMaster, initials } from "@/features/projects/PartnersMaster";
import { formatSummaryPKR } from "@/features/projects/feasibilityFormat";
import { Bars, ChartPanel, Hint } from "./Reports";
import { PageHeader, SectionTabs, StatementTable, useApi } from "./MoneyUI";
import "@/features/projects/partners-look.css";
import "@/features/projects/sales-look.css";
import "./land-bank-look.css";
import "./reports-look.css";
import "@/features/projects/partners-page-look.css";

type Row = {
  id: string;
  projectCode: string;
  projectName: string;
  partnerId: string;
  partnerName: string;
  committed: number;
  contributed: number;
  returned: number;
  netCapital: number;
  sharePercent: number;
  shareBasis: string;
  projectProfit: number;
  profitShare: number;
  distributed: number;
  undistributed: number;
};
export type PartnersTab = "partner-list" | "investments" | "profit-share" | "statement";

const chart = { in: "#0d9488", owe: "#e11d48", own: "#7c3aed" };
const total = (rows: Row[], pick: (r: Row) => number) => rows.reduce((t, r) => t + pick(r), 0);
const pct = (part: number, whole: number) =>
  whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;

/** One row per partner, adding up their projects. */
function byPartner(rows: Row[]) {
  const map = new Map<string, { id: string; name: string; rows: Row[] }>();
  for (const r of rows) {
    const p = map.get(r.partnerId) ?? { id: r.partnerId, name: r.partnerName, rows: [] };
    p.rows.push(r);
    map.set(r.partnerId, p);
  }
  return [...map.values()];
}

function Investments({ rows }: { rows: Row[] }) {
  const promised = total(rows, (r) => r.committed);
  const paid = total(rows, (r) => r.contributed);
  const returned = total(rows, (r) => r.returned);
  const pending = total(rows, (r) => Math.max(0, r.committed - r.contributed));
  const partners = byPartner(rows)
    .map((p) => ({
      ...p,
      promised: total(p.rows, (r) => r.committed),
      paid: total(p.rows, (r) => r.contributed),
    }))
    .sort((a, b) => b.paid - a.paid);
  const columns: GridColumn<Row>[] = [
    {
      key: "partner",
      label: "Partner",
      value: (r) => r.partnerName,
      render: (r) => <Link to={`/partners/${r.partnerId}`}>{r.partnerName}</Link>,
      width: 150,
    },
    {
      key: "project",
      label: "Project",
      value: (r) => r.projectName,
      render: (r) => <Link to={`/projects/${r.projectCode}/partners`}>{r.projectName}</Link>,
      width: 160,
    },
    {
      key: "committed",
      label: "Promised",
      value: (r) => r.committed,
      numeric: true,
      total: true,
      width: 120,
    },
    {
      key: "contributed",
      label: "Paid in",
      value: (r) => r.contributed,
      numeric: true,
      total: true,
      width: 120,
    },
    {
      key: "returned",
      label: "Paid back",
      value: (r) => r.returned,
      numeric: true,
      total: true,
      width: 110,
    },
    {
      key: "net",
      label: "Still invested",
      value: (r) => r.netCapital,
      numeric: true,
      total: true,
      width: 120,
    },
    {
      key: "pending",
      label: "Still to pay in",
      value: (r) => Math.max(0, r.committed - r.contributed),
      numeric: true,
      total: true,
      width: 120,
    },
  ];
  return (
    <>
      <div className="pt-summary">
        <Tile
          tone="violet"
          icon={<Handshake size={18} />}
          label="Promised"
          value={promised}
          hint="Money partners agreed to put in"
        />
        <Tile
          tone="teal"
          icon={<ArrowDownLeft size={18} />}
          label="Paid in"
          value={paid}
          hint={`${pct(paid, promised)}% of the promise received`}
        >
          <span className="pt-meter" aria-hidden>
            <span style={{ width: `${pct(paid, promised)}%` }} />
          </span>
        </Tile>
        <Tile
          tone="amber"
          icon={<ArrowUpRight size={18} />}
          label="Paid back"
          value={returned}
          hint={`${formatSummaryPKR(paid - returned)} still working in projects`}
        />
        <Tile
          tone="rose"
          icon={<Clock3 size={18} />}
          label="Still to pay in"
          value={pending}
          hint="Promised but not paid yet"
        />
      </div>
      <Hint tone="sky">
        Each row is one partner in one project. Paid back is their own money you returned, not
        profit.
      </Hint>
      <ChartPanel
        title="Paid in by each partner"
        hint="The bar shows how much of their promise each partner has paid."
        icon={BarChart3}
        legend={[
          { label: "Paid in", color: chart.in },
          { label: "Still to pay in", color: chart.owe },
        ]}
      >
        <ul className="pm-progress-bars">
          {partners.map((p) => {
            const left = Math.max(0, p.promised - p.paid);
            const base = Math.max(p.promised, p.paid, 1);
            return (
              <li
                key={p.id}
                title={`${p.name}: paid ${formatSummaryPKR(p.paid)} of ${formatSummaryPKR(p.promised)}`}
              >
                <span className="pm-bar-name">
                  <span className="pm-avatar is-small">{initials(p.name) || "?"}</span>
                  <Link to={`/partners/${p.id}`}>{p.name}</Link>
                </span>
                <span className="pm-stack" aria-hidden>
                  <span style={{ width: `${(p.paid / base) * 100}%`, background: chart.in }} />
                  {left > 0 && (
                    <span style={{ width: `${(left / base) * 100}%`, background: chart.owe }} />
                  )}
                </span>
                <b>{formatSummaryPKR(p.paid)}</b>
                <small>
                  {p.promised
                    ? `${pct(p.paid, p.promised)}% of ${formatSummaryPKR(p.promised)}`
                    : "No promise set"}
                </small>
              </li>
            );
          })}
        </ul>
      </ChartPanel>
      <section className="pt-panel lb-panel" style={toneStyle("sky")}>
        <div className="pt-panel-head">
          <span className="pt-icon">
            <PiggyBank size={18} />
          </span>
          <div>
            <h3>Money put in, by partner and project</h3>
            <p>Click a partner or project name to open it.</p>
          </div>
        </div>
        <DataGrid name="Partner investments" columns={columns} rows={rows} />
      </section>
    </>
  );
}

function ProfitShare({ rows }: { rows: Row[] }) {
  const projectProfit = [...new Map(rows.map((r) => [r.projectCode, r.projectProfit])).values()];
  const profit = projectProfit.reduce((t, v) => t + v, 0);
  const share = total(rows, (r) => r.profitShare);
  const paid = total(rows, (r) => r.distributed);
  const left = total(rows, (r) => r.undistributed);
  const partners = byPartner(rows)
    .map((p) => ({
      ...p,
      share: total(p.rows, (r) => r.profitShare),
      paid: total(p.rows, (r) => r.distributed),
    }))
    .sort((a, b) => b.share - a.share);
  const columns: GridColumn<Row>[] = [
    {
      key: "partner",
      label: "Partner",
      value: (r) => r.partnerName,
      render: (r) => <Link to={`/partners/${r.partnerId}`}>{r.partnerName}</Link>,
      width: 120,
    },
    {
      key: "project",
      label: "Project",
      value: (r) => r.projectName,
      render: (r) => <Link to={`/projects/${r.projectCode}/partners`}>{r.projectName}</Link>,
      width: 150,
    },
    { key: "share", label: "Share %", value: (r) => r.sharePercent, numeric: true, width: 90 },
    { key: "basis", label: "Share based on", value: (r) => r.shareBasis, width: 140 },
    {
      key: "profit",
      label: "Project profit",
      value: (r) => r.projectProfit,
      numeric: true,
      width: 120,
    },
    {
      key: "earned",
      label: "Partner's share",
      value: (r) => r.profitShare,
      numeric: true,
      total: true,
      width: 120,
    },
    {
      key: "paid",
      label: "Paid out",
      value: (r) => r.distributed,
      numeric: true,
      total: true,
      width: 110,
    },
    {
      key: "left",
      label: "Still to pay out",
      value: (r) => r.undistributed,
      numeric: true,
      total: true,
      width: 120,
    },
  ];
  return (
    <>
      <div className="pt-summary">
        <Tile
          tone="indigo"
          icon={<TrendingUp size={18} />}
          label="Profit so far"
          value={profit}
          hint="Sales less costs, for projects with partners"
        />
        <Tile
          tone="violet"
          icon={<Users size={18} />}
          label="Partners' share"
          value={share}
          hint="The part of that profit that belongs to partners"
        />
        <Tile
          tone="teal"
          icon={<HandCoins size={18} />}
          label="Paid out"
          value={paid}
          hint={`${pct(paid, share)}% of their share already paid`}
        >
          <span className="pt-meter" aria-hidden>
            <span style={{ width: `${pct(paid, share)}%` }} />
          </span>
        </Tile>
        <Tile
          tone="rose"
          icon={<Clock3 size={18} />}
          label="Still to pay out"
          value={left}
          hint="Profit you still owe partners"
        />
      </div>
      <Hint tone="violet">
        Profit is each project's sales less its costs so far. A partner's share comes from the
        profit split agreed in Feasibility; if none was set, from the money they planned or paid in.
        Pay out profit from the project's Partners tab.
      </Hint>
      <ChartPanel
        title="Profit share by partner"
        hint="How much profit belongs to each partner, and how much is already paid."
        icon={BarChart3}
        legend={[{ label: "Partner's share", color: chart.own }]}
      >
        {partners.length ? (
          <Bars
            rows={partners.map((p) => ({
              label: p.name,
              value: p.share,
              color: chart.own,
              note: p.share
                ? `${formatSummaryPKR(p.paid)} paid out, ${formatSummaryPKR(Math.max(0, p.share - p.paid))} still to pay`
                : "No profit yet",
            }))}
          />
        ) : (
          <p className="rp-nothing">No partner profit yet.</p>
        )}
      </ChartPanel>
      <section className="pt-panel lb-panel" style={toneStyle("violet")}>
        <div className="pt-panel-head">
          <span className="pt-icon">
            <TrendingUp size={18} />
          </span>
          <div>
            <h3>Profit share, by partner and project</h3>
            <p>Share % and what it is based on, with what is paid and still owed.</p>
          </div>
        </div>
        <DataGrid name="Partner profit share" columns={columns} rows={rows} />
      </section>
    </>
  );
}

function Statement() {
  const partners = useApi<{ id: string; name: string }[]>("partners");
  const list = Array.isArray(partners.data) ? partners.data : [];
  const [picked, setPicked] = useState("");
  const partner = picked || list[0]?.id || "";
  const detail = useApi<{ lines: JournalRow[] }>(partner ? `partners/${partner}` : null);
  const lines = (detail.data?.lines ?? [])
    .filter((l) => l.status === "posted" && !l.reversalOf)
    .sort((a, b) => a.date.localeCompare(b.date))
    .reduce<(JournalRow & { memo: string; balance: number })[]>((list, l) => {
      const before = list.length ? list[list.length - 1]!.balance : 0;
      return [...list, { ...l, memo: l.projectName ?? "", balance: before + l.credit - l.debit }];
    }, []);
  const putIn = lines.reduce((t, l) => t + l.credit, 0);
  const out = lines.reduce((t, l) => t + l.debit, 0);
  return (
    <>
      <section className="pt-panel pm-picker" style={toneStyle("sky")}>
        <div className="pt-panel-head">
          <span className="pt-icon">
            <UserRound size={18} />
          </span>
          <div>
            <h3>Whose statement?</h3>
            <p>Pick a partner to see every payment in and out, with a running balance.</p>
          </div>
          {partner && (
            <Link className="lb-btn" to={`/partners/${partner}`}>
              <UserRound size={14} /> Open profile
            </Link>
          )}
        </div>
        {partners.data && !list.length ? (
          <p className="pt-empty-line">No partners yet. Add one in the Partner List tab.</p>
        ) : (
          <div className="pm-chooser" role="radiogroup" aria-label="Partner">
            {list.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={p.id === partner}
                onClick={() => setPicked(p.id)}
              >
                <span className="pm-avatar is-small">{initials(p.name) || "?"}</span>
                {p.name}
              </button>
            ))}
          </div>
        )}
      </section>
      {partner &&
        (detail.data ? (
          <>
            <div className="pt-summary is-three">
              <Tile
                tone="teal"
                icon={<ArrowDownLeft size={18} />}
                label="Put in"
                value={putIn}
                hint="Money the partner paid you"
              />
              <Tile
                tone="amber"
                icon={<ArrowUpRight size={18} />}
                label="Paid to them"
                value={out}
                hint="Money returned and profit paid out"
              />
              <Tile
                tone="sky"
                icon={<PiggyBank size={18} />}
                label="Balance"
                value={putIn - out}
                hint={
                  putIn - out >= 0
                    ? "Their money still with you"
                    : "Paid them more than they put in"
                }
              />
            </div>
            <section className="pt-panel lb-panel" style={toneStyle("slate")}>
              <div className="pt-panel-head">
                <span className="pt-icon">
                  <FileText size={18} />
                </span>
                <div>
                  <h3>Statement</h3>
                  <p>
                    Every entry for this partner, oldest first. The project is shown on each line.
                  </p>
                </div>
              </div>
              <StatementTable
                showAccount
                labels={{ debit: "Paid to them", credit: "Put in" }}
                lines={lines}
              />
            </section>
          </>
        ) : (
          <p role={detail.error ? "alert" : "status"}>{detail.error || "Loading…"}</p>
        ))}
    </>
  );
}

export function PartnersSection({ role, tab }: { role: Role; tab: PartnersTab }) {
  const summary = useApi<Row[]>(
    tab === "investments" || tab === "profit-share" ? "partners/summary" : null,
  );
  if (tab === "partner-list")
    return <PartnersMaster role={role} tabs={<SectionTabs to="/partners" />} />;
  const rows = Array.isArray(summary.data) ? summary.data : undefined;
  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="PROJECT FUNDING"
        icon={<Users size={16} />}
        art="people"
        title="Partners"
        description={
          tab === "statement"
            ? "Every payment in and out for one partner."
            : tab === "investments"
              ? "What each partner promised, has paid in and has been paid back."
              : "How much profit belongs to each partner, and how much you have paid out."
        }
      />
      <SectionTabs to="/partners" />
      <div className="lb-page rp-page pm-page" style={toneStyle("sky")}>
        {tab === "statement" ? (
          <Statement />
        ) : !rows ? (
          <p role={summary.error ? "alert" : "status"}>{summary.error || "Loading…"}</p>
        ) : !rows.length ? (
          <div className="pt-empty">
            <span className="pt-icon pt-empty-icon">
              <Users size={24} />
            </span>
            <h3>No partner money yet</h3>
            <p>Add partners to a project in its Partners tab. Their money will show here.</p>
            <Link className="projects-primary" to="/projects">
              Go to projects
            </Link>
          </div>
        ) : tab === "investments" ? (
          <Investments rows={rows} />
        ) : (
          <ProfitShare rows={rows} />
        )}
      </div>
    </section>
  );
}
