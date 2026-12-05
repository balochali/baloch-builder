import {
  ArrowRight,
  Building2,
  Calculator,
  Check,
  Handshake,
  KeyRound,
  MapPin,
  Sparkles,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { toneOf, toneStyle } from "./projectSections";
import { formatSummaryPKR } from "./feasibilityFormat";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { feasibilitySchema, type Project, type LandSheet, type SalesSheet } from "@baloch/shared";
import { api } from "@/data/api";
import { whole } from "@/components/grid/DataGrid";
import { calculateFeasibility } from "./feasibilityCalc";
import { balance, partnerTotals, validLines } from "./fundingView";
import type { FundingData } from "./MoneyEntryForm";
import { totalLandSqft, type SiteData } from "./projectSite";
import { formatLand } from "@baloch/shared";
import { useAreaSettings } from "@/stores/areaStore";
import { friendlyError } from "./Sales";
import { BuildingIcon, BuildingPanel, categoryLook } from "./BuildingCards";
export function ProjectOverview({
  project,
  site,
  ledger,
}: {
  project: Project;
  site?: SiteData;
  ledger: boolean;
}) {
  const areaSettings = useAreaSettings();
  const [data, setData] = useState<{ land: LandSheet; sales: SalesSheet; funding: FundingData }>(),
    [error, setError] = useState("");
  useEffect(() => {
    if (!ledger) return;
    let live = true;
    Promise.all([
      api<LandSheet>(`projects/${project.id}/land`),
      api<SalesSheet>(`projects/${project.id}/sales`),
      api<FundingData>(`projects/${project.id}/funding`),
    ])
      .then(([land, sales, funding]) => {
        if (live) setData({ land, sales, funding });
      })
      .catch((e) => {
        if (live) setError(friendlyError(e));
      });
    return () => {
      live = false;
    };
  }, [project.id, ledger]);
  const base = `/projects/${project.id}`;
  if (!ledger)
    return (
      <section>
        <h2>{project.name}</h2>
        <p>
          {project.status} · {site?.building?.buildingType}
        </p>
        <Link to={base + "/building"}>Open Building</Link>
      </section>
    );
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading project overview…"}</p>;
  const parsed = feasibilitySchema.safeParse(data.funding.plan);
  const plan = parsed.success ? parsed.data : null;
  const forecast = plan ? calculateFeasibility(plan) : null;
  const lines = validLines(data.funding.lines);
  const contributed = partnerTotals(lines).contributed;
  const committed = plan?.partners.reduce((s, p) => s + p.capital, 0) ?? 0;
  const units = site?.building.units.reduce((s, u) => s + u.count, 0) ?? 0;
  const soldUnits = data.sales.totals.total - data.sales.totals.available;
  // Each step: what it means when done, whether it is done, where to do it, and
  // the plain instruction shown when it is the next thing to do.
  const steps: { label: string; done: boolean; tab: string; todo: string }[] = [
    {
      label: "Feasibility plan locked",
      done: plan?.status === "approved",
      tab: "feasibility",
      todo: "Finish and lock the feasibility plan",
    },
    {
      label: "Land recorded",
      done: !!site?.parcels.length,
      tab: "land",
      todo: "Add the plots of land for this project",
    },
    {
      label: "Land payments complete",
      done: data.land.totals.agreedPrice > 0 && data.land.totals.remaining === 0,
      tab: "land",
      todo: "Pay the rest of the land price to the seller",
    },
    {
      label: "Partners added and their money received",
      done: data.funding.links.length > 0 && committed > 0 && contributed >= committed,
      tab: "partners",
      todo: "Collect the money partners promised",
    },
    {
      label: "Building details filled",
      done: units > 0,
      tab: "building",
      todo: "Fill in the floors, flats and shops of the building",
    },
    {
      label: "Flats and shops added for sale",
      done: data.sales.totals.total > 0 && data.sales.totals.total >= units,
      tab: "sales",
      todo: "Put the flats and shops up for sale",
    },
    {
      label: "All flats and shops sold",
      done: data.sales.totals.total > 0 && data.sales.totals.available === 0,
      tab: "sales",
      todo: "Sell the flats and shops still available",
    },
    {
      label: "Buyers have paid in full",
      done: data.sales.totals.total > 0 && data.sales.totals.fullyPaid === data.sales.totals.total,
      tab: "sales",
      todo: "Collect the remaining instalments from buyers",
    },
  ];
  const done = steps.filter((c) => c.done).length;
  const next = steps.find((c) => !c.done);
  const percent = Math.round((done / steps.length) * 100);
  const money = (value: number) => <span title={whole(value)}>{formatSummaryPKR(value)}</span>;
  const cards: OverviewCardData[] = [
    {
      name: "Land",
      tab: "land",
      icon: MapPin,
      valueLabel: "Total land price",
      value: money(data.land.totals.agreedPrice),
      rows: [
        ["Plots", String(site?.parcels.length ?? 0)],
        ["Total size", formatLand(site ? totalLandSqft(site.parcels) : 0, areaSettings)],
        ["Paid to seller", money(data.land.totals.totalPaid)],
        ["Still to pay", money(data.land.totals.remaining)],
      ],
      meter: {
        part: data.land.totals.totalPaid,
        whole: data.land.totals.agreedPrice,
        label: "of land price paid",
      },
    },
    {
      name: "Building",
      tab: "building",
      icon: Building2,
      valueLabel: "Flats and shops planned",
      value: String(units),
      rows: [
        ["Type", site?.building.buildingType || "Not entered"],
        ["Floors", String(site?.building.floors.length ?? 0)],
        ...(site?.building.units ?? [])
          .slice(0, 3)
          .map((u) => [u.name || u.category, String(u.count)] as [string, string]),
      ],
    },
    {
      name: "Partners' money",
      tab: "partners",
      icon: Handshake,
      valueLabel: "Put in so far",
      value: money(contributed),
      rows: [
        ["Partners", String(data.funding.links.length)],
        ["Promised", money(committed)],
        ["Still to come", money(Math.max(0, committed - contributed))],
      ],
      meter: { part: contributed, whole: committed, label: "of promised money received" },
    },
    {
      name: "Sales",
      tab: "sales",
      icon: KeyRound,
      valueLabel: "Value of flats and shops sold",
      value: money(data.sales.totals.saleValue),
      rows: [
        ["Sold", `${soldUnits} of ${data.sales.totals.total}`],
        ["Received from buyers", money(data.sales.totals.received)],
        ["Still to receive", money(data.sales.totals.remaining)],
        ["Late payments", money(data.sales.totals.overdue), data.sales.totals.overdue > 0],
      ],
      meter: {
        part: data.sales.totals.received,
        whole: data.sales.totals.saleValue,
        label: "of sold value received",
      },
    },
    {
      name: "Cash & loans",
      tab: "transactions",
      icon: Wallet,
      valueLabel: "Cash and bank now",
      value: money(balance(lines, "1000") + balance(lines, "1010")),
      rows: [
        ["In the bank", money(balance(lines, "1010"))],
        ["Cash in hand", money(balance(lines, "1000"))],
        ["Loans to repay", money(-balance(lines, "2300"))],
        ["Advance money from buyers", money(-balance(lines, "2200"))],
      ],
    },
    {
      name: "Feasibility",
      tab: "feasibility",
      icon: Calculator,
      valueLabel: "Plan",
      value: plan?.status === "approved" ? "Locked" : "Not locked yet",
      rows: [
        [
          "Expected cost",
          forecast ? (
            <>
              {money(forecast.cost.min)} to {money(forecast.cost.max)}
            </>
          ) : (
            "Not planned"
          ),
        ],
        [
          "Expected sales",
          forecast ? (
            <>
              {money(forecast.expected.min)} to {money(forecast.expected.max)}
            </>
          ) : (
            "Not planned"
          ),
        ],
        ["Lowest expected profit", money(forecast?.profit.worst ?? 0)],
        ["Highest expected profit", money(forecast?.profit.best ?? 0)],
      ],
    },
  ];
  return (
    <>
      <section className="pd-journey" aria-labelledby="pd-journey-title">
        <header className="pd-journey-head">
          <div>
            <h2 id="pd-journey-title">Project steps</h2>
            <p>
              {done} of {steps.length} steps done. Click any step to open it.
            </p>
          </div>
          <div className="pd-journey-score" aria-hidden="true">
            <strong>{percent}%</strong>
            <span>complete</span>
          </div>
        </header>
        <div
          className="pd-journey-bar"
          role="progressbar"
          aria-label="Project progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={done}
        >
          {steps.map((step) => (
            <span
              key={step.label}
              className={step.done ? "is-done" : ""}
              style={toneStyle(toneOf(step.tab))}
            />
          ))}
        </div>
        <ol className="pd-steps">
          {steps.map((step, i) => (
            <li
              key={step.label}
              className={(step.done ? "is-done" : "") + (step === next ? " is-next" : "")}
              style={toneStyle(toneOf(step.tab))}
            >
              <Link to={base + "/" + step.tab}>
                <span className="pd-step-dot">
                  {step.done ? <Check size={18} aria-label="Done" /> : i + 1}
                </span>
                <span className="pd-step-label">{step.label}</span>
                <span className="pd-step-state">
                  {step.done ? "Done" : step === next ? "Next" : "To do"}
                </span>
              </Link>
            </li>
          ))}
        </ol>
        {next ? (
          <Link className="pd-next" to={base + "/" + next.tab} style={toneStyle(toneOf(next.tab))}>
            <Sparkles size={18} aria-hidden="true" />
            <span>
              <small>Next step</small>
              {next.todo}
            </span>
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        ) : (
          <p className="pd-next is-finished">
            <Check size={18} aria-hidden="true" /> Every step is done. Well done!
          </p>
        )}
      </section>
      <div className="pd-cards">
        {cards.map((card) => (
          <OverviewCard key={card.name} card={card} href={base + "/" + card.tab} />
        ))}
      </div>
    </>
  );
}

type OverviewCardData = {
  name: string;
  tab: string;
  icon: LucideIcon;
  valueLabel: string;
  value: ReactNode;
  rows: ([string, ReactNode] | [string, ReactNode, boolean])[];
  meter?: { part: number; whole: number; label: string };
};

function OverviewCard({ card, href }: { card: OverviewCardData; href: string }) {
  const share =
    card.meter && card.meter.whole > 0
      ? Math.min(100, Math.round((card.meter.part / card.meter.whole) * 100))
      : 0;
  return (
    <Link className="pd-card" to={href} style={toneStyle(toneOf(card.tab))}>
      <span className="pd-card-head">
        <span className="pd-card-icon" aria-hidden="true">
          <card.icon size={20} />
        </span>
        <span className="pd-card-name">{card.name}</span>
        <span className="pd-card-open">
          Open <ArrowRight size={14} aria-hidden="true" />
        </span>
      </span>
      <span className="pd-card-value-label">{card.valueLabel}</span>
      <strong className="pd-card-value">{card.value}</strong>
      {card.meter && (
        <span className="pd-card-meter">
          <span className="pd-card-meter-track">
            <span style={{ width: share + "%" }} />
          </span>
          <small>
            {share}% {card.meter.label}
          </small>
        </span>
      )}
      <dl className="pd-card-rows">
        {card.rows.map(([label, value, warn]) => (
          <div key={label} className={warn ? "is-warn" : ""}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Link>
  );
}
export function BuildingSalesSummary({
  id,
  building,
}: {
  id: string;
  building: SiteData["building"];
}) {
  const [sheet, setSheet] = useState<SalesSheet>();
  useEffect(() => {
    let live = true;
    api<SalesSheet>(`projects/${id}/sales`)
      .then((s) => {
        if (live) setSheet(s);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id, building]);
  if (!sheet) return null;
  const changed = sheet.units.some(
    (u) =>
      u.source_unit_type_id &&
      JSON.stringify(u.source_snapshot) !==
        JSON.stringify(building.units.find((t) => t.id === u.source_unit_type_id)),
  );
  const total = building.units.reduce((sum, t) => sum + t.count, 0);
  const made = building.units.reduce(
    (sum, t) =>
      sum + Math.min(t.count, sheet.units.filter((u) => u.source_unit_type_id === t.id).length),
    0,
  );
  return (
    <BuildingPanel
      tone="teal"
      icon={<KeyRound size={18} />}
      title="Sellable units"
      hint={
        total
          ? `${made} of ${total} units are set up in Sales, ready to book for buyers.`
          : "Add unit types below, then set them up in Sales to book buyers."
      }
      action={
        <Link className="projects-primary bd-small" to={`/projects/${id}/sales`}>
          Open Sales <ArrowRight size={15} />
        </Link>
      }
    >
      {changed && (
        <p className="bd-note is-warn">
          The building has changed since these units were set up.{" "}
          <Link to={`/projects/${id}/sales`}>Review in Sales</Link>
        </p>
      )}
      {building.units.length > 0 && (
        <ul className="bd-sellable">
          {building.units.map((t) => {
            const look = categoryLook[t.category];
            const Icon = look.icon;
            const done = sheet.units.filter((u) => u.source_unit_type_id === t.id).length;
            const share = t.count ? Math.min(100, (done / t.count) * 100) : 0;
            return (
              <li key={t.id} style={toneStyle(look.tone)}>
                <BuildingIcon>
                  <Icon size={16} />
                </BuildingIcon>
                <div>
                  <strong>{t.name || t.category}</strong>
                  <span className="bd-meter" aria-hidden>
                    <span style={{ width: `${share}%` }} />
                  </span>
                  <small>
                    {done} of {t.count} set up in Sales
                    {done >= t.count && t.count > 0 ? " · all ready" : ""}
                  </small>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </BuildingPanel>
  );
}
