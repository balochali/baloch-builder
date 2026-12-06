import { ArrowDownLeft, ArrowUpRight, BarChart3, PieChart } from "lucide-react";
import { useState } from "react";
import type { JournalRow } from "@baloch/shared";
import { whole } from "@/components/grid/DataGrid";
import { formatSummaryPKR } from "./feasibilityFormat";

/** One saved entry, as the All Entries page sees it. */
export type ChartEntry = {
  date: string;
  kind: "in" | "out" | "other";
  amount: number;
  lines: JournalRow[];
};

const isCash = (code: string) => code.startsWith("10");
const monthLabel = (key: string, long = false) =>
  new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", {
    month: long ? "long" : "short",
    year: long ? "numeric" : "2-digit",
  });
const nextMonth = (key: string) => {
  const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** Money in vs money out for each month, as paired bars on one axis. */
export function MonthBars({ entries }: { entries: ChartEntry[] }) {
  const [hover, setHover] = useState<number>();
  const keys = [...new Set(entries.map((e) => e.date.slice(0, 7)))].sort();
  const months: string[] = [];
  if (keys.length) {
    for (let k = keys[0]; k <= keys[keys.length - 1]; k = nextMonth(k)) months.push(k);
  }
  const shown = months.slice(-12);
  const data = shown.map((key) => {
    const list = entries.filter((e) => e.date.startsWith(key));
    const sum = (kind: ChartEntry["kind"]) =>
      list.filter((e) => e.kind === kind).reduce((t, e) => t + e.amount, 0);
    return { key, in: sum("in"), out: sum("out"), count: list.length };
  });
  const max = Math.max(1, ...data.map((d) => Math.max(d.in, d.out)));
  const W = 640,
    H = 240,
    left = 64,
    bottom = 28,
    top = 12;
  const plotH = H - bottom - top,
    plotW = W - left - 8;
  const slot = plotW / Math.max(1, data.length);
  const bar = Math.min(28, Math.max(6, (slot - 14) / 2));
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const ticks = [0, 0.5, 1].map((t) => t * max);
  const active = hover !== undefined ? data[hover] : undefined;
  if (!data.length) return <p className="mf-chart-empty">No money recorded in this period.</p>;
  return (
    <div className="mf-chart-wrap">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mf-bars"
        role="img"
        aria-label="Money in and money out for each month"
        onMouseLeave={() => setHover(undefined)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - 8} y1={y(t)} y2={y(t)} className="mf-grid" />
            <text x={left - 8} y={y(t) + 4} textAnchor="end" className="mf-axis">
              {t ? formatSummaryPKR(t) : "0"}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = left + i * slot + slot / 2;
          const barPath = (x0: number, v: number) => {
            const h = Math.max(0, (v / max) * plotH);
            if (h < 1) return "";
            const r = Math.min(4, h, bar / 2);
            const yTop = top + plotH - h;
            return `M${x0},${top + plotH} V${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} H${x0 + bar - r} Q${x0 + bar},${yTop} ${x0 + bar},${yTop + r} V${top + plotH} Z`;
          };
          return (
            <g key={d.key} className={hover === i ? "is-active" : undefined}>
              <rect
                x={left + i * slot}
                y={top}
                width={slot}
                height={plotH}
                className="mf-hit"
                onMouseEnter={() => setHover(i)}
              />
              <path d={barPath(x - bar - 1, d.in)} className="mf-bar-in" />
              <path d={barPath(x + 1, d.out)} className="mf-bar-out" />
              <text x={x} y={H - 8} textAnchor="middle" className="mf-axis">
                {monthLabel(d.key)}
              </text>
            </g>
          );
        })}
        <line x1={left} x2={W - 8} y1={top + plotH} y2={top + plotH} className="mf-baseline" />
      </svg>
      {active && (
        <div
          className="mf-tip"
          style={{
            left: `${((left + (hover ?? 0) * slot + slot / 2) / W) * 100}%`,
          }}
          role="status"
        >
          <b>{monthLabel(active.key, true)}</b>
          <span>
            <i className="is-in" /> Money in <b>{whole(active.in)}</b>
          </span>
          <span>
            <i className="is-out" /> Money out <b>{whole(active.out)}</b>
          </span>
          <span>
            Difference <b>{whole(active.in - active.out)}</b>
          </span>
          <small>
            {active.count} {active.count === 1 ? "entry" : "entries"}
          </small>
        </div>
      )}
    </div>
  );
}

/** The accounts money went to (or came from), largest first. */
function AccountBars({ entries, side }: { entries: ChartEntry[]; side: "out" | "in" }) {
  const totals = new Map<string, number>();
  for (const e of entries.filter((x) => x.kind === side))
    for (const l of e.lines) {
      const v = side === "out" ? l.debit : l.credit;
      if (v > 0 && !isCash(l.accountCode))
        totals.set(l.accountName, (totals.get(l.accountName) ?? 0) + v);
    }
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 6);
  const rest = sorted.slice(6).reduce((t, [, v]) => t + v, 0);
  if (rest > 0) top.push(["Everything else", rest]);
  const sum = sorted.reduce((t, [, v]) => t + v, 0);
  const max = Math.max(1, ...top.map(([, v]) => v));
  if (!top.length)
    return (
      <p className="mf-chart-empty">
        {side === "out" ? "No money went out in this period." : "No money came in in this period."}
      </p>
    );
  return (
    <ul className={"mf-hbars " + (side === "out" ? "is-out" : "is-in")}>
      {top.map(([name, v]) => (
        <li key={name} title={`${name}: ${whole(v)} (${Math.round((v / sum) * 100)}%)`}>
          <span className="mf-hbar-name">{name}</span>
          <span className="mf-hbar-track" aria-hidden>
            <span style={{ width: `${Math.max(2, (v / max) * 100)}%` }} />
          </span>
          <b>{formatSummaryPKR(v)}</b>
          <small>{v / sum < 0.01 ? "<1" : Math.round((v / sum) * 100)}%</small>
        </li>
      ))}
    </ul>
  );
}

export function MoneyCharts({ entries }: { entries: ChartEntry[] }) {
  const [side, setSide] = useState<"out" | "in">("out");
  return (
    <div className="mf-charts">
      <section className="pt-panel mf-chart">
        <div className="pt-panel-head">
          <span className="pt-icon">
            <BarChart3 size={18} />
          </span>
          <div>
            <h3>Money in and out by month</h3>
            <p>Point at a month to see its totals.</p>
          </div>
          <ul className="mf-legend" aria-label="Legend">
            <li>
              <i className="is-in" /> Money in
            </li>
            <li>
              <i className="is-out" /> Money out
            </li>
          </ul>
        </div>
        <MonthBars entries={entries} />
      </section>
      <section className="pt-panel mf-chart">
        <div className="pt-panel-head">
          <span className="pt-icon">
            <PieChart size={18} />
          </span>
          <div>
            <h3>{side === "out" ? "Where the money went" : "Where the money came from"}</h3>
            <p>Biggest items, with their share.</p>
          </div>
          <div className="sl-switch" role="group" aria-label="Show">
            <button type="button" aria-pressed={side === "out"} onClick={() => setSide("out")}>
              <ArrowUpRight size={14} /> Went to
            </button>
            <button type="button" aria-pressed={side === "in"} onClick={() => setSide("in")}>
              <ArrowDownLeft size={14} /> Came from
            </button>
          </div>
        </div>
        <AccountBars entries={entries} side={side} />
      </section>
    </div>
  );
}
