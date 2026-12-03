import { useState } from "react";
import { Link } from "react-router-dom";
import type { JournalRow, Role } from "@baloch/shared";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { PartnersMaster } from "@/features/projects/PartnersMaster";
import { PageHeader, SectionTabs, Select, Stat, StatementTable, pkr, useApi } from "./MoneyUI";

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

function Investments({ rows }: { rows: Row[] }) {
  const columns: GridColumn<Row>[] = [
    {
      key: "partner",
      label: "Partner",
      value: (r) => r.partnerName,
      render: (r) => <Link to={`/partners/${r.partnerId}`}>{r.partnerName}</Link>,
    },
    {
      key: "project",
      label: "Project",
      value: (r) => r.projectName,
      render: (r) => <Link to={`/projects/${r.projectCode}/partners`}>{r.projectName}</Link>,
    },
    { key: "committed", label: "Committed", value: (r) => r.committed, numeric: true, total: true },
    {
      key: "contributed",
      label: "Paid in",
      value: (r) => r.contributed,
      numeric: true,
      total: true,
    },
    {
      key: "returned",
      label: "Capital returned",
      value: (r) => r.returned,
      numeric: true,
      total: true,
    },
    { key: "net", label: "Net capital", value: (r) => r.netCapital, numeric: true, total: true },
    {
      key: "pending",
      label: "Still to pay in",
      value: (r) => Math.max(0, r.committed - r.contributed),
      numeric: true,
      total: true,
    },
  ];
  return (
    <>
      <div className="money-stats">
        <Stat label="Committed" value={pkr(rows.reduce((s, r) => s + r.committed, 0))} />
        <Stat label="Paid in" value={pkr(rows.reduce((s, r) => s + r.contributed, 0))} />
        <Stat
          label="Net capital invested"
          value={pkr(rows.reduce((s, r) => s + r.netCapital, 0))}
        />
      </div>
      <DataGrid name="Partner investments" columns={columns} rows={rows} />
    </>
  );
}

function ProfitShare({ rows }: { rows: Row[] }) {
  const columns: GridColumn<Row>[] = [
    { key: "partner", label: "Partner", value: (r) => r.partnerName },
    { key: "project", label: "Project", value: (r) => r.projectName },
    { key: "share", label: "Share %", value: (r) => r.sharePercent, numeric: true },
    { key: "basis", label: "Based on", value: (r) => r.shareBasis },
    { key: "profit", label: "Project profit", value: (r) => r.projectProfit, numeric: true },
    {
      key: "earned",
      label: "Partner's share",
      value: (r) => r.profitShare,
      numeric: true,
      total: true,
    },
    { key: "paid", label: "Distributed", value: (r) => r.distributed, numeric: true, total: true },
    {
      key: "left",
      label: "Not yet distributed",
      value: (r) => r.undistributed,
      numeric: true,
      total: true,
    },
  ];
  return (
    <>
      <p className="money-hint">
        Profit is each project's revenue less its costs to date, from the journal. Shares use the
        agreed profit share in Feasibility; without one, planned capital; otherwise capital paid in.
        Record a distribution in the project's Partners tab.
      </p>
      <DataGrid name="Partner profit share" columns={columns} rows={rows} />
    </>
  );
}

function Statement() {
  const partners = useApi<{ id: string; name: string }[]>("partners");
  const [partner, setPartner] = useState("");
  const detail = useApi<{ lines: JournalRow[] }>(partner ? `partners/${partner}` : null);
  return (
    <>
      <div className="money-filters">
        <Select label="Partner" value={partner} onChange={setPartner}>
          <option value="">Select partner</option>
          {(partners.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        {partner && <Link to={`/partners/${partner}`}>Open partner profile</Link>}
      </div>
      {partner &&
        (detail.data ? (
          <StatementTable
            showAccount
            lines={detail.data.lines
              .filter((l) => l.status === "posted" && !l.reversalOf)
              .map((l) => ({ ...l, memo: l.projectName ?? "" }))}
          />
        ) : (
          <p role={detail.error ? "alert" : "status"}>{detail.error || "Loading…"}</p>
        ))}
      <p className="money-hint">
        Credits are money the partner put in; debits are money paid back out.
      </p>
    </>
  );
}

export function PartnersSection({ role, tab }: { role: Role; tab: PartnersTab }) {
  const summary = useApi<Row[]>(
    tab === "investments" || tab === "profit-share" ? "partners/summary" : null,
  );
  if (tab === "partner-list")
    return (
      <>
        <div className="builder-projects money-page" style={{ paddingBottom: 0 }}>
          <SectionTabs to="/partners" />
        </div>
        <PartnersMaster role={role} />
      </>
    );
  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="PROJECT FUNDING"
        title="Partners"
        description="Capital, profit share and statements for every partner."
      />
      <SectionTabs to="/partners" />
      {tab === "statement" ? (
        <Statement />
      ) : !summary.data ? (
        <p role={summary.error ? "alert" : "status"}>{summary.error || "Loading…"}</p>
      ) : tab === "investments" ? (
        <Investments rows={summary.data} />
      ) : (
        <ProfitShare rows={summary.data} />
      )}
    </section>
  );
}
