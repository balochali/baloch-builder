import {
  BarChart3,
  Briefcase,
  Coins,
  Eye,
  EyeOff,
  HardHat,
  Landmark,
  ListTree,
  Scale,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { PageHero } from "@/components/PageHero";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { AccountRow } from "@baloch/shared";
import { api } from "@/data/api";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { toneStyle, type Tone } from "@/lib/tone";
import { Tile, Line } from "./PartnerCards";
import { SearchBox, StatusPills, ViewSwitch } from "@/features/money/Lands";
import { Bars, ChartPanel, Hint, StatementCard } from "@/features/money/Reports";
import { formatSummaryPKR } from "./feasibilityFormat";
import "./projects.css";
import "./partners-look.css";
import "./sales-look.css";
import "@/features/money/land-bank-look.css";
import "@/features/money/reports-look.css";
import "@/features/money/parties-look.css";
import "./accounts-look.css";

type Family = {
  key: string;
  label: string;
  short: string;
  pill: string;
  hint: string;
  tone: Tone;
  color: string;
  icon: LucideIcon;
  /** +1 when a positive balance is the normal side (money we own or spent), −1 otherwise. */
  sign: 1 | -1;
};
type Row = AccountRow & { id: string; group: boolean; total: number };

/**
 * The six account families, in the order the list shows them. Chart colours
 * reuse the colour-blind-checked set from Reports and All Entries; every bar
 * also has its name written beside it.
 */
const families: Family[] = [
  {
    key: "Asset",
    label: "What we own",
    pill: "What we own",
    short: "Own",
    hint: "Cash, bank, money owed to us, land and buildings.",
    tone: "teal",
    color: "#0d9488",
    icon: Wallet,
    sign: 1,
  },
  {
    key: "Liability",
    label: "What we owe",
    pill: "What we owe",
    short: "Owe",
    hint: "Bills, land money still to pay and advances from buyers.",
    tone: "rose",
    color: "#e11d48",
    icon: Landmark,
    sign: -1,
  },
  {
    key: "Equity",
    label: "Owner and partners' money",
    pill: "Owners' money",
    short: "Owners",
    hint: "Money the owner and partners put in or took out.",
    tone: "violet",
    color: "#7c3aed",
    icon: Users,
    sign: -1,
  },
  {
    key: "Revenue",
    label: "Income",
    pill: "Income",
    short: "Income",
    hint: "Sales of units and land, and other income.",
    tone: "amber",
    color: "#d97706",
    icon: TrendingUp,
    sign: -1,
  },
  {
    key: "Cost of Sales",
    label: "Direct project costs",
    pill: "Direct costs",
    short: "Direct costs",
    hint: "Costs of the land and units that were sold.",
    tone: "orange",
    color: "#c2410c",
    icon: HardHat,
    sign: 1,
  },
  {
    key: "Expense",
    label: "Running costs",
    pill: "Running costs",
    short: "Running costs",
    hint: "Office, salaries and other day-to-day costs.",
    tone: "pink",
    color: "#64748b",
    icon: Briefcase,
    sign: 1,
  },
];
const familyOf = (key: string) => families.find((f) => f.key === key) ?? families[0];
const sumOf = (list: AccountRow[], key: string) =>
  list.filter((a) => a.class === key).reduce((t, a) => t + a.balance, 0);
/** A family's total turned the plain way round: what we owe shows as a positive amount. */
const plainTotal = (list: AccountRow[], f: Family) => sumOf(list, f.key) * f.sign;
const count = (list: AccountRow[], key: string) =>
  list.filter((a) => a.class === key && a.balance !== 0).length;

export function ChartAccounts() {
  const [accounts, setAccounts] = useState<AccountRow[]>(),
    [error, setError] = useState(""),
    [closed, setClosed] = useState<string[]>([]),
    [family, setFamily] = useState(""),
    [hideEmpty, setHideEmpty] = useState(false),
    [text, setText] = useState(""),
    [view, setView] = useState<"cards" | "table">("table");
  const navigate = useNavigate();
  useEffect(() => {
    api<AccountRow[]>("accounts")
      .then(setAccounts)
      .catch((e) => setError(String(e)));
  }, []);

  const list = useMemo(() => accounts ?? [], [accounts]);
  const shown = families.filter((f) => !family || f.key === family);
  const matches = (a: AccountRow) =>
    (!hideEmpty || a.balance !== 0) &&
    (!text.trim() || `${a.code} ${a.name}`.toLowerCase().includes(text.trim().toLowerCase()));

  const rows: Row[] = shown.flatMap((f) => {
    const members = list.filter((a) => a.class === f.key && matches(a));
    if (!members.length && (hideEmpty || text.trim())) return [];
    return [
      {
        id: f.key,
        code: "",
        name: f.label,
        class: f.key,
        isSystem: true,
        isActive: true,
        balance: 0,
        total: sumOf(list, f.key),
        group: true,
      },
      ...(closed.includes(f.key)
        ? []
        : members.map((a) => ({ ...a, id: a.code, group: false, total: 0 }))),
    ];
  });
  const visible = rows.filter((r) => !r.group).length;

  const own = plainTotal(list, families[0]),
    owe = plainTotal(list, families[1]),
    owners = plainTotal(list, families[2]),
    income = plainTotal(list, families[3]),
    costs = sumOf(list, "Cost of Sales") + sumOf(list, "Expense"),
    profit = income - costs,
    withMoney = list.filter((a) => a.balance !== 0).length;

  const familyBars = families.map((f) => ({
    label: f.label,
    value: plainTotal(list, f),
    color: f.color,
  }));
  const biggest = [...list]
    .filter((a) => a.balance !== 0)
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
    .slice(0, 7)
    .map((a) => {
      const f = familyOf(a.class);
      return { label: a.name, value: a.balance * f.sign, color: f.color };
    });

  const toggle = (key: string) =>
    setClosed((v) => (v.includes(key) ? v.filter((g) => g !== key) : [...v, key]));

  const columns: GridColumn<Row>[] = [
    {
      key: "code",
      label: "Code",
      width: 250,
      value: (r) => r.code,
      render: (r) => {
        if (!r.group)
          return (
            <Link className="ac-code" to={`/ledger?account=${r.code}`}>
              {r.code}
            </Link>
          );
        const f = familyOf(r.class);
        const Icon = f.icon;
        return (
          <button
            type="button"
            className="ac-group-toggle"
            style={toneStyle(f.tone)}
            onClick={() => toggle(r.class)}
            aria-expanded={!closed.includes(r.class)}
          >
            <span aria-hidden>{closed.includes(r.class) ? "+" : "−"}</span>
            <Icon size={15} aria-hidden /> {r.name}
          </button>
        );
      },
    },
    {
      key: "name",
      label: "Name",
      width: 320,
      value: (r) => (r.group ? "" : r.name),
      render: (r) =>
        r.group ? (
          <span className="ac-group-hint">{familyOf(r.class).hint}</span>
        ) : (
          <Link className="ac-name" to={`/ledger?account=${r.code}`}>
            {r.name}
          </Link>
        ),
    },
    {
      key: "type",
      label: "Type",
      width: 200,
      value: (r) => (r.group ? "" : r.class),
      render: (r) => {
        if (r.group) return "";
        const f = familyOf(r.class);
        return (
          <span className="sl-chip" style={toneStyle(f.tone)}>
            <i /> {r.class}
          </span>
        );
      },
    },
    {
      key: "balance",
      label: "Balance",
      value: (r) => r.balance,
      numeric: true,
      total: true,
      render: (r) =>
        r.group ? (
          <span className="ac-group-total" title="Total of this group">
            {r.total ? r.total.toLocaleString("en-PK") : "—"}
          </span>
        ) : (
          <Link
            className={r.balance ? "ac-balance" : "ac-balance is-zero"}
            to={`/ledger?account=${r.code}`}
          >
            {r.balance ? r.balance.toLocaleString("en-PK") : "—"}
          </Link>
        ),
    },
  ];

  return (
    <section className="builder-projects">
      <PageHero
        art="accounts"
        icon={<ListTree size={16} />}
        eyebrow="Setup"
        title="Account List"
        description="Every account your money is sorted into, with today's balance. Open one to see its entries."
      />
      {error ? (
        <p role="alert">{error}</p>
      ) : !accounts ? (
        <p>Loading accounts...</p>
      ) : (
        <div className="lb-page rp-page ac-page" style={toneStyle("indigo")}>
          <div className="pt-summary">
            <Tile
              tone="teal"
              icon={<Wallet size={18} />}
              label="What we own"
              value={own}
              hint="Cash, bank, land, buildings and money owed to us."
            >
              <ul className="pt-lines">
                <Line label="Accounts with money" value={String(count(list, "Asset"))} />
              </ul>
            </Tile>
            <Tile
              tone="rose"
              icon={<Landmark size={18} />}
              label="What we owe"
              value={owe}
              hint="Bills, land money and buyer advances still to settle."
            >
              <ul className="pt-lines">
                <Line label="Accounts with money" value={String(count(list, "Liability"))} />
              </ul>
            </Tile>
            <Tile
              tone="violet"
              icon={<Users size={18} />}
              label="Owner and partners' money"
              value={owners}
              hint="What the owner and partners have put in, after money taken out."
            >
              <ul className="pt-lines">
                <Line label="Accounts with money" value={String(count(list, "Equity"))} />
              </ul>
            </Tile>
            <Tile
              tone={profit < 0 ? "orange" : "amber"}
              icon={<Coins size={18} />}
              label={profit < 0 ? "Loss so far" : "Profit so far"}
              value={Math.abs(profit)}
              hint="Income minus direct project costs and running costs."
            >
              <ul className="pt-lines">
                <Line label="Income" value={income} />
                <Line label="Costs" value={costs} />
              </ul>
            </Tile>
          </div>

          <Hint tone="indigo">
            The list follows one simple rule:{" "}
            <b>
              what we own ({formatSummaryPKR(own)}) = what we owe ({formatSummaryPKR(owe)}) + owner
              and partners' money ({formatSummaryPKR(owners)}) + profit so far (
              {formatSummaryPKR(profit)})
            </b>
            . In the table, amounts on the owe, owners and income side show with a minus sign, the
            way an accountant writes them.
          </Hint>

          <div className="bs-charts ac-charts">
            <ChartPanel
              title="The six groups"
              hint="Total of every group, written the plain way round."
              icon={Scale}
            >
              <Bars rows={familyBars} />
            </ChartPanel>
            <ChartPanel
              title="Biggest accounts"
              hint={
                biggest.length
                  ? `The ${biggest.length} accounts holding the most money, biggest first.`
                  : "No account has money in it yet."
              }
              icon={BarChart3}
              legend={families
                .filter((f) => biggest.some((b) => b.color === f.color))
                .map((f) => ({ label: f.short, color: f.color }))}
            >
              {biggest.length ? (
                <Bars rows={biggest} />
              ) : (
                <p className="ac-empty">Record an entry and its accounts show up here.</p>
              )}
            </ChartPanel>
          </div>

          <section className="pt-panel lb-panel ac-panel">
            <div className="pt-panel-head">
              <span className="pt-icon">
                <ListTree size={18} />
              </span>
              <div>
                <h3>All accounts</h3>
                <p>
                  {list.length} accounts, {withMoney} with money in them. Click a code, name or
                  balance to see its entries.
                </p>
              </div>
              <ViewSwitch view={view} setView={setView} label="Show accounts as" />
            </div>
            <StatusPills
              label="Show group"
              value={family}
              onChange={setFamily}
              options={[
                {
                  value: "",
                  label: "All groups",
                  count: list.length,
                  tone: "slate",
                  icon: <ListTree size={14} />,
                },
                ...families.map((f) => ({
                  value: f.key,
                  label: f.pill,
                  count: list.filter((a) => a.class === f.key).length,
                  tone: f.tone,
                  icon: <f.icon size={14} />,
                })),
              ]}
            />
            <div className="sl-filterbar ac-filterbar">
              <SearchBox value={text} onChange={setText} placeholder="Search code or name…" />
              <button
                type="button"
                className="ac-toggle"
                aria-pressed={hideEmpty}
                onClick={() => setHideEmpty((v) => !v)}
              >
                {hideEmpty ? <EyeOff size={14} /> : <Eye size={14} />}
                {hideEmpty ? "Showing accounts with money" : "Hide empty accounts"}
              </button>
              {view === "table" && (
                <span className="ac-expand">
                  <button type="button" onClick={() => setClosed([])}>
                    Open all groups
                  </button>
                  <button type="button" onClick={() => setClosed(families.map((f) => f.key))}>
                    Close all groups
                  </button>
                </span>
              )}
              <span className="sl-filter-count">
                Showing <b>{visible}</b> of {list.length}
              </span>
            </div>
            {!visible && !rows.length ? (
              <p className="pt-empty-line">No accounts match these filters.</p>
            ) : view === "table" ? (
              <DataGrid
                name="Chart of Accounts"
                rows={rows}
                columns={columns}
                rowClassName={(r) =>
                  r.group ? `ac-group-row ac-tone-${familyOf(r.class).tone}` : undefined
                }
                onTotal={() => navigate("/ledger")}
              />
            ) : (
              <div className="ac-cards">
                {shown.map((f) => {
                  const lines = list
                    .filter((a) => a.class === f.key && matches(a))
                    .map((a) => ({
                      code: a.code,
                      name: `${a.code} · ${a.name}`,
                      amount: a.balance * f.sign,
                    }));
                  if (!lines.length && (hideEmpty || text.trim())) return null;
                  return (
                    <StatementCard
                      key={f.key}
                      title={f.label}
                      hint={f.hint}
                      icon={f.icon}
                      tone={f.tone}
                      color={f.color}
                      lines={lines}
                      total={plainTotal(list, f)}
                      totalLabel={`Total ${f.label.toLowerCase()}`}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
