import { formatDate } from "@/lib/dates";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarClock,
  CalendarDays,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Plus,
  Repeat,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { can, type Role } from "@baloch/shared";
import { whole } from "@/components/grid/DataGrid";
import { PageHeader, useApi } from "@/features/money/MoneyUI";
import { formatSummaryPKR } from "@/features/projects/feasibilityFormat";
import { toneStyle, type Tone } from "@/lib/tone";
import "./dashboard.css";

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
    moneyChange?: number;
  }[];
};

/** Short money figure (e.g. "2.25 crore") with the full amount on hover. */
const Money = ({ value }: { value: number }) => (
  <span title={"PKR " + whole(value)}>{formatSummaryPKR(value)}</span>
);

/** Full rupee amount; zero shows as "0" rather than a dash. */
const rupees = (n: number) => (n < 0 ? "-" : "") + "PKR " + (n === 0 ? "0" : whole(Math.abs(n)));

const daysSince = (iso: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(iso + "T00:00:00").getTime()) / 86_400_000));

export function Dashboard({ role }: { role: Role }) {
  const { data, error } = useApi<DashboardData>("dashboard");
  const write = can(role, "postEntries");
  return (
    <section className="builder-projects money-page db-page">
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
          {data.finance && data.money && <FinanceSections data={data} />}
          <ProjectsSection projects={data.projects ?? []} finance={data.finance} />
        </>
      )}
    </section>
  );
}

function FinanceSections({ data }: { data: DashboardData }) {
  const bank = data.money?.bank ?? 0,
    cash = data.money?.cash ?? 0,
    land = data.landHeld ?? 0,
    receivables = data.receivables ?? 0,
    payables = data.payables ?? 0,
    loans = data.loans ?? 0,
    advances = data.advances ?? 0;
  const overdue = data.overdue ?? [];
  const late = overdue.reduce((s, o) => s + o.amount, 0);
  const income = data.month?.revenue ?? 0,
    costs = data.month?.costs ?? 0,
    profit = income - costs;
  const sold = data.units?.sold ?? 0,
    units = data.units?.total ?? 0;
  const monthName = data.month
    ? new Date(data.month.from + "T00:00:00").toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
      })
    : "This month";
  return (
    <>
      <SectionHead
        title="Your money today"
        hint="What you have, what is still coming to you, and what you still have to pay."
      />
      <div className="db-money">
        <MoneyPanel
          tone="emerald"
          icon={Wallet}
          title="What you have"
          caption="Money in your accounts plus land, at what it cost"
          total={bank + cash + land}
          parts={[
            { label: "In the bank", value: bank, to: "/bank" },
            { label: "Cash in hand", value: cash, to: "/bank" },
            { label: "Land you own", value: land, to: "/land" },
          ]}
        />
        <MoneyPanel
          tone="sky"
          icon={ArrowDownLeft}
          title="Coming to you"
          caption="Money buyers still have to pay you"
          total={receivables}
          parts={[
            { label: "Not due yet", value: Math.max(0, receivables - late), to: "/parties" },
            { label: "Late", value: late, to: "/parties", warn: late > 0 },
          ]}
        />
        <MoneyPanel
          tone="rose"
          icon={ArrowUpRight}
          title="What you owe"
          caption="Bills, land payments and loans still to pay"
          total={payables + loans + advances}
          parts={[
            { label: "Bills and land payments", value: payables, to: "/parties/suppliers" },
            { label: "Loans to repay", value: loans, to: "/partners" },
            {
              label: "Buyers' advance (flats still to hand over)",
              value: advances,
              to: "/parties",
            },
          ]}
        />
      </div>

      <div className="db-row">
        <section className="db-panel db-month" style={toneStyle("indigo")}>
          <PanelHead icon={CalendarDays} title={monthName} hint="Income and costs since the 1st" />
          <div className="db-month-figures">
            <Figure label="Income this month" value={income} tone="emerald" />
            <Figure label="Costs this month" value={costs} tone="orange" />
            <Figure
              label="Profit this month"
              value={profit}
              tone={profit < 0 ? "rose" : "indigo"}
              strong
            />
          </div>
          <div className="db-compare" aria-hidden="true">
            <CompareBar
              label="Income"
              value={income}
              max={Math.max(income, costs)}
              tone="emerald"
            />
            <CompareBar label="Costs" value={costs} max={Math.max(income, costs)} tone="orange" />
          </div>
        </section>
        <section className="db-panel db-sales" style={toneStyle("teal")}>
          <PanelHead icon={KeyRound} title="Flats and shops" hint="Sold or booked, all projects" />
          <div className="db-sales-body">
            <Ring part={sold} whole={units} />
            <div>
              <strong className="db-big">
                {sold} of {units}
              </strong>
              <p>
                {units - sold} still for sale
                <br />
                {data.projects.length} {data.projects.length === 1 ? "project" : "projects"}
              </p>
            </div>
          </div>
        </section>
      </div>

      <div className="db-row db-row-even">
        <section className="db-panel" style={toneStyle("rose")}>
          <PanelHead
            icon={CalendarClock}
            title="Late payments"
            hint="Instalments buyers should already have paid"
            extra={
              late > 0 ? <span className="db-pill is-bad">{formatSummaryPKR(late)}</span> : null
            }
          />
          {overdue.length === 0 ? (
            <p className="db-empty">
              <BadgeCheck size={22} aria-hidden="true" /> Nobody is late. All buyers are up to date.
            </p>
          ) : (
            <ul className="db-list">
              {overdue.slice(0, 6).map((o, i) => (
                <li key={i}>
                  <Link to={`/projects/${o.projectCode}/sales`}>
                    <span className="db-avatar">{o.customer.slice(0, 1).toUpperCase()}</span>
                    <span className="db-list-main">
                      <strong>{o.customer}</strong>
                      <small>
                        {o.label} · {o.projectName}
                      </small>
                    </span>
                    <span className="db-list-side">
                      <strong className="is-bad">{rupees(o.amount)}</strong>
                      <small>
                        Due {formatDate(o.dueDate)} · {daysSince(o.dueDate)} days late
                      </small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {overdue.length > 0 && (
            <Link className="db-callout" to={`/projects/${overdue[0].projectCode}/sales`}>
              <span>
                <small>Total late</small>
                <strong>{rupees(late)}</strong>
                <small>
                  {new Set(overdue.map((o) => o.customer)).size} buyers · oldest{" "}
                  {daysSince(overdue[0].dueDate)} days late
                </small>
              </span>
              <span className="db-callout-action">
                Collect in Sales <ArrowRight size={14} aria-hidden="true" />
              </span>
            </Link>
          )}
        </section>
        <section className="db-panel" style={toneStyle("amber")}>
          <PanelHead
            icon={ListChecks}
            title="Latest entries"
            hint="The last things recorded in your books"
            extra={
              <Link className="db-link" to="/ledger">
                See all <ArrowRight size={14} aria-hidden="true" />
              </Link>
            }
          />
          {(data.recent ?? []).length === 0 ? (
            <p className="db-empty">No entries yet.</p>
          ) : (
            <ul className="db-list">
              {(data.recent ?? []).slice(0, 6).map((v) => {
                const change = v.moneyChange ?? 0;
                const kind = change > 0 ? "in" : change < 0 ? "out" : "other";
                const Icon = kind === "in" ? ArrowDownLeft : kind === "out" ? ArrowUpRight : Repeat;
                return (
                  <li key={v.id}>
                    <Link to={`/ledger?voucher=${v.id}`}>
                      <span className={"db-entry-icon is-" + kind}>
                        <Icon size={17} aria-hidden="true" />
                      </span>
                      <span className="db-list-main">
                        <strong>{v.narration}</strong>
                        <small>
                          {formatDate(v.date)}
                          {v.project ? " · " + v.project : ""}
                        </small>
                      </span>
                      <span className="db-list-side">
                        <strong className={"is-" + kind}>
                          {kind === "in" ? "+ " : kind === "out" ? "− " : ""}
                          {whole(kind === "other" ? v.amount : Math.abs(change))}
                        </strong>
                        <small>
                          {kind === "in" ? "Money in" : kind === "out" ? "Money out" : "Recorded"}
                        </small>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function ProjectsSection({
  projects,
  finance,
}: {
  projects: DashboardData["projects"];
  finance: boolean;
}) {
  const tones: Tone[] = ["violet", "teal", "orange", "sky", "pink", "emerald"];
  return (
    <>
      <SectionHead
        title="Your projects"
        hint="Open a project to see its land, building, partners and sales."
        extra={
          <Link className="db-link" to="/projects">
            All projects <ArrowRight size={14} aria-hidden="true" />
          </Link>
        }
      />
      <div className="db-projects">
        {projects.map((p, i) => (
          <Link
            key={p.id}
            className="db-project"
            to={`/projects/${p.code}`}
            style={toneStyle(tones[i % tones.length])}
          >
            <span className="db-project-head">
              <span className="db-project-icon" aria-hidden="true">
                <Building2 size={20} />
              </span>
              <span className="db-project-name">
                <strong>{p.name}</strong>
                <small>
                  {p.code}
                  {p.type ? " · " + p.type : ""}
                </small>
              </span>
              <span className="db-pill">{p.draft ? "Draft" : (p.status ?? "—")}</span>
            </span>
            {finance && (
              <dl className="db-project-figures">
                <div>
                  <dt>Income</dt>
                  <dd>
                    <Money value={p.revenue ?? 0} />
                  </dd>
                </div>
                <div>
                  <dt>Costs</dt>
                  <dd>
                    <Money value={p.costs ?? 0} />
                  </dd>
                </div>
                <div>
                  <dt>Cash & bank</dt>
                  <dd>
                    <Money value={p.cash ?? 0} />
                  </dd>
                </div>
              </dl>
            )}
            <span className="db-project-open">
              Open project <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>
        ))}
        <Link className="db-project db-project-new" to="/projects">
          <Plus size={22} aria-hidden="true" />
          <span>Start a new project</span>
        </Link>
      </div>
    </>
  );
}

function SectionHead({ title, hint, extra }: { title: string; hint: string; extra?: ReactNode }) {
  return (
    <header className="db-section-head">
      <div>
        <h2>{title}</h2>
        <p>{hint}</p>
      </div>
      {extra}
    </header>
  );
}

function PanelHead({
  icon: Icon,
  title,
  hint,
  extra,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  extra?: ReactNode;
}) {
  return (
    <header className="db-panel-head">
      <span className="db-panel-icon" aria-hidden="true">
        <Icon size={20} />
      </span>
      <span className="db-panel-title">
        <h3>{title}</h3>
        <small>{hint}</small>
      </span>
      {extra}
    </header>
  );
}

function MoneyPanel({
  tone,
  icon,
  title,
  caption,
  total,
  parts,
}: {
  tone: Tone;
  icon: LucideIcon;
  title: string;
  caption: string;
  total: number;
  parts: { label: string; value: number; to: string; warn?: boolean }[];
}) {
  const shades = [
    "var(--tone)",
    "color-mix(in srgb, var(--tone) 55%, #fff)",
    "color-mix(in srgb, var(--tone) 30%, #fff)",
  ];
  const sum = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  return (
    <section className="db-panel db-money-panel" style={toneStyle(tone)}>
      <PanelHead icon={icon} title={title} hint={caption} />
      <strong className="db-big">
        <Money value={total} />
      </strong>
      <span className="db-stack" aria-hidden="true">
        {sum > 0 &&
          parts.map((p, i) => (
            <span
              key={p.label}
              style={{
                width: (Math.max(0, p.value) / sum) * 100 + "%",
                background: p.warn ? "var(--c-bad)" : shades[i],
              }}
            />
          ))}
      </span>
      <ul className="db-parts">
        {parts.map((p, i) => (
          <li key={p.label} className={p.warn ? "is-warn" : ""}>
            <Link to={p.to}>
              <i style={{ background: p.warn ? "var(--c-bad)" : shades[i] }} aria-hidden="true" />
              <span>{p.label}</span>
              <strong>{rupees(p.value)}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Figure({
  label,
  value,
  tone,
  strong,
}: {
  label: string;
  value: number;
  tone: Tone;
  strong?: boolean;
}) {
  return (
    <div className={"db-figure" + (strong ? " is-strong" : "")} style={toneStyle(tone)}>
      <span>{label}</span>
      <strong>{rupees(value)}</strong>
    </div>
  );
}

function CompareBar({
  label,
  value,
  max,
  tone,
}: {
  label: string;
  value: number;
  max: number;
  tone: Tone;
}) {
  return (
    <div className="db-compare-row" style={toneStyle(tone)}>
      <span>{label}</span>
      <span className="db-compare-track">
        <span style={{ width: max > 0 ? (value / max) * 100 + "%" : "0%" }} />
      </span>
    </div>
  );
}

function Ring({ part, whole: total }: { part: number; whole: number }) {
  const share = total > 0 ? part / total : 0;
  const r = 42,
    c = 2 * Math.PI * r;
  return (
    <svg
      className="db-ring"
      viewBox="0 0 100 100"
      role="img"
      aria-label={`${Math.round(share * 100)}% sold`}
    >
      <circle cx="50" cy="50" r={r} className="db-ring-track" />
      <circle
        cx="50"
        cy="50"
        r={r}
        className="db-ring-fill"
        strokeDasharray={`${share * c} ${c}`}
        transform="rotate(-90 50 50)"
      />
      <text x="50" y="50" dominantBaseline="central" textAnchor="middle">
        {Math.round(share * 100)}%
      </text>
    </svg>
  );
}
