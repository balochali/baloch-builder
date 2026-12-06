import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgePercent,
  FileText,
  Handshake,
  Hourglass,
  Landmark,
  PiggyBank,
  Plus,
  TrendingUp,
  Undo2,
  Users,
  Wallet,
} from "lucide-react";
import type { MasterPartner } from "@baloch/shared";
import { toneStyle, type Tone } from "@/lib/tone";
import { formatSummaryPKR, formatPercent } from "./feasibilityFormat";
import "./partners-look.css";

/** Everything one partner card shows, worked out once by ProjectFunding. */
export type PartnerRow = {
  partner: Pick<MasterPartner, "id" | "name">;
  /** Profit share from the feasibility plan, or null when the partner is not in the plan. */
  share: number | null;
  /** Amount promised in the plan, or null when the partner is not in the plan. */
  committed: number | null;
  contributed: number;
  returned: number;
  profit: number;
  pending: number;
  extra: number;
  /** Expected profit if sales go badly / well, or null without a plan. */
  worst: number | null;
  best: number | null;
};

const partnerTones: Tone[] = ["sky", "violet", "teal", "amber", "rose", "indigo", "emerald"];
const full = (value: number) => `${value.toLocaleString("en-PK")} PKR`;
const short = (value: number) => (value ? formatSummaryPKR(value) : "0");
const pct = (part: number, whole: number) =>
  whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");

export function Tile({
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
  value: number | string;
  hint: string;
  children?: ReactNode;
}) {
  return (
    <div className="pt-tile" style={toneStyle(tone)}>
      <div className="pt-tile-head">
        <span className="pt-icon">{icon}</span>
        <span>{label}</span>
      </div>
      {typeof value === "string" ? (
        <strong>{value}</strong>
      ) : (
        <strong title={full(value)}>{short(value)}</strong>
      )}
      <small>{hint}</small>
      {children}
    </div>
  );
}

export function Line({ label, value, to }: { label: string; value: number | string; to?: string }) {
  const shown =
    typeof value === "string" ? <b>{value}</b> : <b title={full(value)}>{short(value)}</b>;
  return (
    <li>
      <span>{label}</span>
      {to ? <Link to={to}>{shown}</Link> : shown}
    </li>
  );
}

/** Four boxes: what partners promised, what they paid, what the project holds, what it owes. */
export function FundingSummary({
  id,
  partners,
  planned,
  committed,
  contributed,
  pending,
  extra,
  returned,
  loans,
  advances,
  available,
}: {
  id: string;
  partners: number;
  planned: number;
  committed: number;
  contributed: number;
  pending: number | null;
  extra: number | null;
  returned: number;
  loans: number;
  advances: number;
  available: number;
}) {
  const paid = pct(contributed, committed);
  return (
    <div className="pt-summary">
      <Tile
        tone="sky"
        icon={<Handshake size={18} />}
        label="Partners promised"
        value={committed}
        hint={
          committed
            ? "Money partners agreed to put in, from the feasibility plan"
            : "No amounts promised in the feasibility plan yet"
        }
      >
        <ul className="pt-lines">
          <Line label="Partners on this project" value={String(partners)} />
          <Line label="With a promise in the plan" value={String(planned)} />
        </ul>
      </Tile>
      <Tile
        tone="teal"
        icon={<PiggyBank size={18} />}
        label="Partners paid in"
        value={contributed}
        hint={committed ? `${paid}% of what they promised` : "Money partners have put in"}
      >
        {committed > 0 && (
          <span className="pt-meter" aria-hidden>
            <span style={{ width: `${paid}%` }} />
          </span>
        )}
        <ul className="pt-lines">
          <Line label="Still to come" value={pending ?? 0} />
          <Line label="Paid above promise" value={extra ?? 0} />
        </ul>
      </Tile>
      <Tile
        tone="emerald"
        icon={<Wallet size={18} />}
        label="Project money now"
        value={available}
        hint="In the project’s bank and cash"
      >
        <ul className="pt-lines">
          <Line label="Given back to partners" value={returned} />
        </ul>
      </Tile>
      <Tile
        tone="amber"
        icon={<Landmark size={18} />}
        label="Project owes"
        value={loans + advances}
        hint="Loans and buyers’ advances"
      >
        <ul className="pt-lines">
          <Line label="Loans to repay" value={loans} />
          <Line
            label="Advance from buyers"
            value={advances}
            to={`/projects/${id}/transactions?account=2200`}
          />
        </ul>
      </Tile>
    </div>
  );
}

/** One coloured bar that shows how the profit is split between partners. */
export function ProfitSplit({ rows }: { rows: PartnerRow[] }) {
  const shared = rows
    .map((row, i) => ({ row, tone: partnerTones[i % partnerTones.length]! }))
    .filter(({ row }) => (row.share ?? 0) > 0);
  if (!shared.length) return null;
  return (
    <div className="pt-split">
      <div className="pt-split-head">
        <span className="pt-icon" style={toneStyle("sky")}>
          <BadgePercent size={18} />
        </span>
        <div>
          <h4>Who gets the profit</h4>
          <p>Each partner’s share of the project profit, from the feasibility plan.</p>
        </div>
      </div>
      <div className="pt-split-bar" aria-hidden>
        {shared.map(({ row, tone }) => (
          <span
            key={row.partner.id}
            style={{ ...toneStyle(tone), width: `${row.share}%` }}
            title={`${row.partner.name}: ${formatPercent(row.share)}`}
          />
        ))}
      </div>
      <ul className="pt-split-legend">
        {shared.map(({ row, tone }) => (
          <li key={row.partner.id} style={toneStyle(tone)}>
            <i /> {row.partner.name} <b>{formatPercent(row.share)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Fact({
  icon,
  label,
  value,
  hint,
  title,
  wide,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint?: string;
  title?: string;
  wide?: boolean;
}) {
  return (
    <div title={title} className={wide ? "is-wide" : undefined}>
      <dt>
        {icon} {label}
      </dt>
      <dd>{value}</dd>
      {hint && <small>{hint}</small>}
    </div>
  );
}

const money = (value: number) => (value ? value.toLocaleString("en-PK") : "—");

/** One card per partner: promise vs paid, profit share, what is still due and expected profit. */
export function PartnerCard({
  row,
  index,
  manage,
  onStatement,
  onRecord,
}: {
  row: PartnerRow;
  index: number;
  manage: boolean;
  onStatement: () => void;
  onRecord: () => void;
}) {
  const { partner, committed, contributed, pending, extra } = row;
  const progress = committed ? (contributed / committed) * 100 : null;
  const status =
    committed === null
      ? "Not in the plan"
      : progress! >= 100
        ? "Fully paid"
        : contributed > 0
          ? "Paying in"
          : "Not paid yet";
  const statusClass: Record<string, string> = {
    "Not in the plan": "extra",
    "Fully paid": "done",
    "Paying in": "paying",
    "Not paid yet": "waiting",
  };
  const received = row.returned + row.profit;
  return (
    <article
      className="pt-card"
      style={toneStyle(partnerTones[index % partnerTones.length]!)}
      aria-label={partner.name}
    >
      <header className="pt-card-head">
        <span className="pt-avatar">{initials(partner.name) || "?"}</span>
        <div>
          <h3>{partner.name}</h3>
          <div className="pt-chips">
            {row.share !== null && (
              <span className="pt-chip">{formatPercent(row.share)} of profit</span>
            )}
            <span className={`pt-chip is-soft is-${statusClass[status]}`}>{status}</span>
          </div>
        </div>
        <button className="projects-secondary pt-small" onClick={onStatement}>
          <FileText size={14} /> Statement
        </button>
      </header>

      <div className="pt-paid">
        <div className="pt-paid-top">
          <div>
            <small>Paid in so far</small>
            <strong title={full(contributed)}>{money(contributed)}</strong>
          </div>
          {committed !== null ? (
            <div className="pt-paid-of">
              <small>Promised</small>
              <strong title={full(committed)}>{money(committed)}</strong>
            </div>
          ) : null}
        </div>
        {progress !== null ? (
          <>
            <progress
              className="pt-progress"
              aria-label={partner.name + " contributed vs committed"}
              value={Math.min(100, progress)}
              max={100}
            />
            <p>
              <b>{formatPercent(progress)}</b> of the promise paid
            </p>
          </>
        ) : (
          <p>
            This partner has no promised amount in the feasibility plan, so all money they put in
            counts as extra.
          </p>
        )}
      </div>

      <dl className="pt-facts">
        <Fact
          icon={<Hourglass size={14} />}
          label="Still to pay"
          value={committed === null ? "—" : money(pending)}
          hint={committed === null ? undefined : pending ? "Left of promise" : "Nothing due"}
        />
        <Fact icon={<ArrowDownLeft size={14} />} label="Paid extra" value={money(extra)} />
        <Fact
          icon={<Undo2 size={14} />}
          label="Got back"
          value={money(received)}
          title={`Capital returned: ${row.returned.toLocaleString("en-PK")} · Profit received: ${row.profit.toLocaleString("en-PK")}`}
          hint="Capital + profit"
        />
        <Fact
          icon={<ArrowUpRight size={14} />}
          label="Return so far"
          value={formatPercent(contributed ? (row.profit / contributed) * 100 : null)}
          hint="Profit ÷ paid in"
        />
        {row.worst !== null && row.best !== null && (
          <Fact
            wide
            icon={<TrendingUp size={14} />}
            label="Expected profit"
            value={
              <>
                {money(row.worst)} <span className="pt-to">to</span> {money(row.best)}
              </>
            }
            hint="Their share if sales go slow, and if sales go well"
          />
        )}
      </dl>

      {manage && committed !== null && pending > 0 && (
        <div className="pt-next">
          <span className="pt-icon">
            <Hourglass size={18} />
          </span>
          <div>
            <strong>Waiting for {money(pending)}</strong>
            <p>When {partner.name} pays, record it here so the balance stays right.</p>
          </div>
          <button className="projects-primary pt-small" onClick={onRecord}>
            <Plus size={14} /> Record payment
          </button>
        </div>
      )}
    </article>
  );
}

export function PartnersEmpty({ manage, onAdd }: { manage: boolean; onAdd: () => void }) {
  return (
    <div className="pt-empty">
      <span className="pt-icon pt-empty-icon">
        <Users size={26} />
      </span>
      <h3>No partners on this project yet</h3>
      <p>Partners are the people who put money into the project and share its profit.</p>
      <ol className="pt-steps">
        <li>
          <b>1</b> Add each partner and their profit share in Feasibility
        </li>
        <li>
          <b>2</b> Or link a partner here from your partner list
        </li>
        <li>
          <b>3</b> Record every payment they make under Money in
        </li>
      </ol>
      {manage && (
        <button className="projects-primary" onClick={onAdd}>
          <Plus size={16} /> Add partner to project
        </button>
      )}
    </div>
  );
}
