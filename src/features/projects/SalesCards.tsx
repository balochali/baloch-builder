import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  CalendarClock,
  ChevronRight,
  HandCoins,
  Hourglass,
  KeyRound,
  Layers,
  ListChecks,
  Phone,
  PlusCircle,
  Ruler,
  Store,
  TrendingUp,
  UserPlus,
  Wallet,
} from "lucide-react";
import type { SaleAgreement, SalesSheet, SaleUnit } from "@baloch/shared";
import { toneStyle, type Tone } from "@/lib/tone";
import { formatDate } from "@/lib/dates";
import { formatPKR, formatSummaryPKR } from "./feasibilityFormat";
import "./partners-look.css";
import "./spending-look.css";
import "./sales-look.css";

export type UnitRow = SaleUnit & {
  agreement?: SaleAgreement;
  state?: { percentPaid: number; remaining: number; overdue: number };
  status: string;
  customer: string;
  total: number;
  received: number;
  remaining: number;
};

/** Every unit status, in the order a sale moves through them. */
export const unitStatuses = ["Available", "Booked", "Sold", "Fully paid", "Handed over"] as const;
export const statusTones: Record<string, Tone> = {
  Available: "emerald",
  Booked: "amber",
  Sold: "sky",
  "Fully paid": "violet",
  "Handed over": "teal",
  Inactive: "slate",
};
const statusHints: Record<string, string> = {
  Available: "Ready to sell",
  Booked: "Token or booking paid",
  Sold: "Paying instalments",
  "Fully paid": "All money received",
  "Handed over": "Keys given",
};
export const statusOf = (u: Pick<UnitRow, "status" | "is_active">) =>
  u.is_active ? u.status : "Inactive";

const full = (n: number) => `${n.toLocaleString("en-PK")} PKR`;
const short = (n: number) => (n ? formatSummaryPKR(n) : "0");
const money = (n: number) => (n ? n.toLocaleString("en-PK") : "—");
const pct = (part: number, whole: number) =>
  whole > 0 ? Math.max(0, Math.min(100, Math.round((part / whole) * 100))) : 0;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
/** Ground is 0, basements below zero, so floors can be drawn top to bottom. */
export const floorRank = (label: string) =>
  /basement|^b\d*$/i.test(label)
    ? -1 - Number(label.match(/\d+/)?.[0] ?? 0)
    : /ground|^g$/i.test(label)
      ? 0
      : Number(label.match(/\d+/)?.[0] ?? 0);

function Tile({
  tone,
  icon,
  label,
  value,
  title,
  hint,
  children,
}: {
  tone: Tone;
  icon: ReactNode;
  label: string;
  value: string;
  title?: string;
  hint: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="pt-tile sl-tile" style={toneStyle(tone)}>
      <div className="pt-tile-head">
        <span className="pt-icon">{icon}</span>
        <span>{label}</span>
      </div>
      <strong title={title}>{value}</strong>
      <small>{hint}</small>
      {children}
    </div>
  );
}

/** Four boxes: units sold, what they sold for, money in, money still to come. */
export function SalesSummary({ sheet, code }: { sheet: SalesSheet; code: string }) {
  const t = sheet.totals;
  const sold = t.total - t.available;
  const expected = sheet.expectedSales;
  const target = expected?.min || expected?.max || 0;
  const late = t.overdue > 0;
  return (
    <div className="pt-summary sl-summary">
      <Tile
        tone="teal"
        icon={<KeyRound size={18} />}
        label="Units sold"
        value={`${sold} of ${t.total}`}
        hint={t.total ? `${pct(sold, t.total)}% of flats and shops sold` : "No units yet"}
      >
        <span className="pt-meter" aria-hidden>
          <span style={{ width: `${pct(sold, t.total)}%` }} />
        </span>
        <ul className="pt-lines">
          <li>
            <span>Still available</span>
            <b>{t.available}</b>
          </li>
          <li>
            <span>Fully paid · Handed over</span>
            <b>
              {t.fullyPaid} · {t.handedOver}
            </b>
          </li>
        </ul>
      </Tile>
      <Tile
        tone="violet"
        icon={<TrendingUp size={18} />}
        label="Sold for"
        value={short(t.saleValue)}
        title={full(t.saleValue)}
        hint={
          expected
            ? `${pct(t.saleValue, target)}% of the ${formatPKR(target)} expected`
            : "Total price of every sale"
        }
      >
        <span className="pt-meter" aria-hidden>
          <span style={{ width: `${pct(t.saleValue, target || t.saleValue)}%` }} />
        </span>
        <ul className="pt-lines">
          {expected ? (
            <li>
              <span>Expected</span>
              <b title={`${full(expected.min)} – ${full(expected.max)}`}>
                {short(expected.min)} – {short(expected.max)}
              </b>
            </li>
          ) : (
            <li>
              <span>Expected</span>
              <b>Add sales in Feasibility</b>
            </li>
          )}
          <li>
            <span>In the ledger</span>
            <Link to={`/projects/${code}/transactions?account=4000`}>Sales entries</Link>
          </li>
        </ul>
      </Tile>
      <Tile
        tone="emerald"
        icon={<Wallet size={18} />}
        label="Money received"
        value={short(t.received)}
        title={full(t.received)}
        hint={
          t.saleValue
            ? `${pct(t.received, t.saleValue)}% of the sale value`
            : "Nothing received yet"
        }
      >
        <span className="pt-meter" aria-hidden>
          <span style={{ width: `${pct(t.received, t.saleValue)}%` }} />
        </span>
        <ul className="pt-lines">
          <li>
            <span>Fully paid units</span>
            <b>{t.fullyPaid}</b>
          </li>
          <li>
            <span>In the ledger</span>
            <Link to={`/projects/${code}/transactions?account=1010`}>Money received</Link>
          </li>
        </ul>
      </Tile>
      <Tile
        tone={late ? "rose" : "amber"}
        icon={late ? <AlertTriangle size={18} /> : <Hourglass size={18} />}
        label="Still to receive"
        value={short(t.remaining)}
        title={full(t.remaining)}
        hint={late ? `${short(t.overdue)} of it is overdue` : "Nothing overdue"}
      >
        <span className="pt-meter" aria-hidden>
          <span style={{ width: `${pct(t.overdue, t.remaining)}%` }} />
        </span>
        <ul className="pt-lines">
          <li>
            <span>Overdue payments</span>
            <b title={full(t.overdue)}>
              {t.overdueCount} · {short(t.overdue)}
            </b>
          </li>
          <li>
            <span>In the ledger</span>
            <Link to={`/projects/${code}/transactions?account=1100`}>Buyers owe</Link>
          </li>
        </ul>
      </Tile>
    </div>
  );
}

/** Shortcuts for the four things done most on this tab. */
export function SalesShortcuts({
  onGenerate,
  onUnit,
  onCustomer,
  onReceive,
}: {
  onGenerate: () => void;
  onUnit: () => void;
  onCustomer: () => void;
  onReceive: () => void;
}) {
  const actions = [
    {
      tone: "teal" as Tone,
      icon: <Building2 size={18} />,
      title: "Create units from Building",
      hint: "Adds every flat and shop in the plan",
      run: onGenerate,
    },
    {
      tone: "orange" as Tone,
      icon: <PlusCircle size={18} />,
      title: "Add one unit",
      hint: "A flat, shop or office by hand",
      run: onUnit,
    },
    {
      tone: "sky" as Tone,
      icon: <UserPlus size={18} />,
      title: "Add customer",
      hint: "Save a buyer before selling",
      run: onCustomer,
    },
    {
      tone: "emerald" as Tone,
      icon: <HandCoins size={18} />,
      title: "Receive payment",
      hint: "Money from a buyer, with a receipt",
      run: onReceive,
    },
  ];
  return (
    <div className="sp-actions sl-actions">
      <div className="sp-actions-intro">
        <strong>Quick actions</strong>
        <span>To sell a unit, open it below and press Sell.</span>
      </div>
      {actions.map((a) => (
        <button
          key={a.title}
          type="button"
          className="sl-action"
          style={toneStyle(a.tone)}
          onClick={a.run}
        >
          <span className="pt-icon">{a.icon}</span>
          <span>
            <b>{a.title}</b>
            <small>{a.hint}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Overdue instalments, each opening its unit. */
export function OverdueList({
  items,
  total,
  open,
}: {
  items: {
    key: string;
    customer: string;
    label: string;
    amount: number;
    unitId: string;
    due: string;
  }[];
  total: number;
  open: (unitId: string) => void;
}) {
  if (!items.length) return null;
  return (
    <section className="sl-overdue" aria-label="Overdue payments">
      <header>
        <span className="pt-icon">
          <CalendarClock size={18} />
        </span>
        <div>
          <strong>
            {items.length} overdue {items.length === 1 ? "payment" : "payments"} ·{" "}
            <span title={full(total)}>{formatPKR(total)}</span>
          </strong>
          <p>These buyers missed a due date. Open one to receive the payment.</p>
        </div>
      </header>
      <div className="sl-overdue-list">
        {items.slice(0, 6).map((s) => (
          <button key={s.key} type="button" onClick={() => open(s.unitId)}>
            <span className="sl-mini-avatar">{initials(s.customer)}</span>
            <span>
              <b>{s.customer}</b>
              <small>
                {s.label} · due {formatDate(s.due)}
              </small>
            </span>
            <strong>{money(s.amount)}</strong>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    </section>
  );
}

/** One coloured bar of units by status. Each legend item filters the list. */
export function StatusFilter({
  rows,
  value,
  onChange,
}: {
  rows: UnitRow[];
  value: string;
  onChange: (status: string) => void;
}) {
  const live = rows.filter((r) => r.is_active);
  const counts = unitStatuses.map((s) => ({ s, n: live.filter((r) => r.status === s).length }));
  return (
    <div className="sl-status">
      <div className="sl-status-bar" aria-hidden>
        {counts
          .filter((c) => c.n)
          .map((c) => (
            <span
              key={c.s}
              style={{ ...toneStyle(statusTones[c.s]!), flexGrow: c.n }}
              title={`${c.s}: ${c.n}`}
            />
          ))}
      </div>
      <div className="sp-filters sl-filters" role="group" aria-label="Show units that are">
        <button type="button" aria-pressed={!value} onClick={() => onChange("")}>
          <ListChecks size={14} /> All units <b>{live.length}</b>
        </button>
        {counts.map((c) => (
          <button
            key={c.s}
            type="button"
            aria-pressed={value === c.s}
            onClick={() => onChange(value === c.s ? "" : c.s)}
            style={toneStyle(statusTones[c.s]!)}
            title={statusHints[c.s]}
          >
            <i /> {c.s} <b>{c.n}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

function StatusChip({ status }: { status: string }) {
  return (
    <span className="sl-chip" style={toneStyle(statusTones[status] ?? "slate")}>
      <i />
      {status}
    </span>
  );
}

/** One card per flat or shop: status, size, price and how much is paid. */
export function UnitCards({ rows, open }: { rows: UnitRow[]; open: (id: string) => void }) {
  return (
    <div className="sl-units">
      {rows.map((u) => {
        const status = statusOf(u);
        const paid = Math.round(u.state?.percentPaid ?? 0);
        const Icon = u.category === "Shop" ? Store : u.category === "Flat" ? KeyRound : Building2;
        return (
          <button
            key={u.id}
            type="button"
            className={`sl-unit ${u.is_active ? "" : "is-off"}`}
            style={toneStyle(statusTones[status] ?? "slate")}
            onClick={() => open(u.id)}
            aria-label={`${u.unit_no}, ${status}`}
          >
            <header>
              <span className="sl-unit-no">{u.unit_no}</span>
              <StatusChip status={status} />
            </header>
            <p className="sl-unit-meta">
              <span>
                <Icon size={13} /> {u.category}
              </span>
              <span>
                <Layers size={13} /> {u.floor_label || "—"}
              </span>
              <span>
                <Ruler size={13} />{" "}
                {u.size_sqft ? `${u.size_sqft.toLocaleString("en-PK")} sq ft` : "—"}
              </span>
            </p>
            {u.agreement ? (
              <div className="sl-unit-sale">
                <div className="sl-unit-who">
                  <span className="sl-mini-avatar">{initials(u.customer)}</span>
                  <b>{u.customer}</b>
                </div>
                <span className="pt-meter" aria-hidden>
                  <span style={{ width: `${paid}%` }} />
                </span>
                <div className="sl-unit-money">
                  <span>
                    Paid <b title={full(u.received)}>{short(u.received)}</b>
                  </span>
                  <span>
                    {u.remaining ? (
                      <>
                        Left <b title={full(u.remaining)}>{short(u.remaining)}</b>
                      </>
                    ) : (
                      <b className="sl-ok">
                        <BadgeCheck size={13} /> Paid in full
                      </b>
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <div className="sl-unit-price">
                <small>List price</small>
                <strong title={full(u.list_price)}>
                  {u.list_price ? short(u.list_price) : "Not set"}
                </strong>
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** The building drawn floor by floor, top floor first, each unit coloured by status. */
export function FloorGrid({ rows, open }: { rows: UnitRow[]; open: (id: string) => void }) {
  const floors = [...new Set(rows.map((u) => u.floor_label))].sort(
    (a, b) => floorRank(b) - floorRank(a),
  );
  return (
    <div className="sl-building">
      <div className="sl-legend">
        {unitStatuses.map((s) => (
          <span key={s} style={toneStyle(statusTones[s]!)}>
            <i /> {s}
          </span>
        ))}
      </div>
      <ol className="sl-floors">
        {floors.map((f) => {
          const units = rows.filter((u) => u.floor_label === f);
          const sold = units.filter((u) => u.status !== "Available").length;
          return (
            <li key={f} className="sl-floor">
              <div className="sl-floor-label">
                <b>{f || "No floor"}</b>
                <small>
                  {sold} of {units.length} sold
                </small>
              </div>
              <div className="sl-floor-units">
                {units.map((u) => {
                  const status = statusOf(u);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      style={toneStyle(statusTones[status] ?? "slate")}
                      onClick={() => open(u.id)}
                      title={`${u.unit_no} · ${status}`}
                      className={u.is_active ? "" : "is-off"}
                    >
                      <strong>{u.unit_no}</strong>
                      <span>{u.customer || u.category}</span>
                      <small>{status}</small>
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="sl-ground" aria-hidden />
    </div>
  );
}

export type CustomerRow = {
  id: string;
  name: string;
  phone: string;
  units: string;
  total: number;
  received: number;
  first?: string;
};

/** One card per buyer: their units, what they paid and what is left. */
export function CustomerCards({
  rows,
  open,
}: {
  rows: CustomerRow[];
  open: (unitId: string) => void;
}) {
  const tones: Tone[] = ["sky", "violet", "teal", "pink", "amber", "emerald", "indigo", "orange"];
  return (
    <div className="sl-customers">
      {rows.map((c, i) => {
        const left = c.total - c.received;
        const paid = pct(c.received, c.total);
        return (
          <article key={c.id} className="sl-customer" style={toneStyle(tones[i % tones.length]!)}>
            <header>
              <span className="pt-avatar">{initials(c.name) || "?"}</span>
              <div>
                <h4>{c.name}</h4>
                <small>
                  <Phone size={12} /> {c.phone || "No phone saved"}
                </small>
              </div>
              {c.first && (
                <button
                  type="button"
                  className="projects-secondary pt-small"
                  onClick={() => open(c.first!)}
                >
                  Open
                </button>
              )}
            </header>
            <div className="sl-customer-units">
              {c.units ? (
                c.units.split(", ").map((u) => (
                  <span key={u} className="pt-chip is-soft">
                    {u}
                  </span>
                ))
              ) : (
                <span className="sl-muted">No unit bought yet</span>
              )}
            </div>
            <div className="sl-customer-money">
              <div>
                <small>Paid</small>
                <strong title={full(c.received)}>{money(c.received)}</strong>
              </div>
              <div>
                <small>Remaining</small>
                <strong title={full(left)} className={left ? "" : "sl-ok"}>
                  {c.total ? (left ? money(left) : "Paid in full") : "—"}
                </strong>
              </div>
            </div>
            <span className="pt-meter" aria-hidden>
              <span style={{ width: `${paid}%` }} />
            </span>
            <small className="sl-muted">
              {c.total ? `${paid}% of ${formatPKR(c.total)} paid` : "Nothing sold to them yet"}
            </small>
          </article>
        );
      })}
    </div>
  );
}

/** Before any units exist: what to do, step by step. */
export function SalesEmpty({
  manage,
  onGenerate,
  onUnit,
}: {
  manage: boolean;
  onGenerate: () => void;
  onUnit: () => void;
}) {
  return (
    <div className="pt-empty">
      <span className="pt-icon pt-empty-icon">
        <KeyRound size={26} />
      </span>
      <h3>No flats or shops to sell yet</h3>
      <p>
        Your units come from the Building plan. Create them once, then sell each one to a customer
        and record the money as it comes in.
      </p>
      <ol className="pt-steps">
        <li>
          <b>1</b> Add flat and shop types in the Building tab
        </li>
        <li>
          <b>2</b> Create the units here with one click
        </li>
        <li>
          <b>3</b> Open a unit, sell it and receive payments
        </li>
      </ol>
      {manage && (
        <div className="sl-empty-actions">
          <button type="button" className="projects-primary" onClick={onGenerate}>
            <Building2 size={16} /> Create units from Building
          </button>
          <button type="button" className="projects-secondary" onClick={onUnit}>
            <PlusCircle size={16} /> Add one unit
          </button>
        </div>
      )}
    </div>
  );
}

/** Units the Building plan will create, drawn floor by floor. */
export function GeneratePreview({
  numbers,
  existing,
}: {
  numbers: {
    number: string;
    floor: string;
    sourceSerial: number;
    type: { id: string; category: string };
  }[];
  /** Units already made from the plan, keyed by "type id:serial", with their number. */
  existing: Map<string, string>;
}) {
  if (!numbers.length)
    return (
      <div className="sl-preview-empty">
        <Building2 size={22} />
        <p>
          The Building plan has no flat or shop types yet. Add them in the <b>Building</b> tab
          first.
        </p>
      </div>
    );
  const floors = [...new Set(numbers.map((n) => n.floor))].sort(
    (a, b) => floorRank(b) - floorRank(a),
  );
  const made = (n: (typeof numbers)[number]) => existing.get(`${n.type.id}:${n.sourceSerial}`);
  const fresh = numbers.filter((n) => !made(n)).length;
  const byType = [...new Set(numbers.map((n) => n.type.category))].map((c) => ({
    c,
    n: numbers.filter((n) => n.type.category === c).length,
  }));
  return (
    <div className="sl-preview">
      <div className="sl-preview-stats">
        <span>
          <b>{numbers.length}</b> units in the plan
        </span>
        {byType.map((t) => (
          <span key={t.c}>
            <b>{t.n}</b> {t.c.toLowerCase()}
            {t.n === 1 ? "" : "s"}
          </span>
        ))}
        <span className="is-new">
          <b>{fresh}</b> new
        </span>
        {numbers.length - fresh > 0 && (
          <span>
            <b>{numbers.length - fresh}</b> already there
          </span>
        )}
      </div>
      <ol className="sl-floors is-preview">
        {floors.map((f) => (
          <li key={f} className="sl-floor">
            <div className="sl-floor-label">
              <b>{f}</b>
            </div>
            <div className="sl-floor-units">
              {numbers
                .filter((n) => n.floor === f)
                .map((n) => {
                  const there = made(n);
                  return (
                    <span
                      key={`${n.type.id}:${n.sourceSerial}`}
                      className={there ? "is-there" : ""}
                      style={toneStyle(n.type.category === "Shop" ? "orange" : "teal")}
                      title={there ? `Already created as ${there}` : undefined}
                    >
                      <strong>{there ?? n.number}</strong>
                      <small>{there ? "Already there" : n.type.category}</small>
                    </span>
                  );
                })}
            </div>
          </li>
        ))}
      </ol>
      <div className="sl-ground" aria-hidden />
    </div>
  );
}
