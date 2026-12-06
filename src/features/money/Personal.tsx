import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Banknote,
  CalendarDays,
  CheckCircle2,
  CircleCheck,
  HandCoins,
  Handshake,
  Landmark,
  PiggyBank,
  Receipt,
  ShoppingBag,
  Trophy,
  Undo2,
  User,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { type EntryKind, type GeneralEntry, type MoneyAccount, type Role } from "@baloch/shared";
import { api } from "@/data/api";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { toneStyle, type Tone } from "@/lib/tone";
import { Field, Footer, SalesDialog, Section, friendlyError } from "@/features/projects/Sales";
import { Line, Tile } from "@/features/projects/PartnerCards";
import { MonthBars } from "@/features/projects/MoneyCharts";
import { StatusPills } from "./Lands";
import { Bars, ChartPanel, Hint, StatementCard, rangePresets } from "./Reports";
import {
  EntryForm,
  EntryList,
  PageHeader,
  SectionTabs,
  entryKindTones,
  pkr,
  today,
  useApi,
  type EntryOptions,
} from "./MoneyUI";
import "@/features/projects/partners-look.css";
import "@/features/projects/sales-look.css";
import "@/features/projects/money-look.css";
import "./land-bank-look.css";
import "./reports-look.css";
import "./parties-look.css";
import "./personal-look.css";

type Tab = "expenses" | "deposits" | "udhaar" | "summary";
type Summary = {
  spending: { category: string; amount: number }[];
  income: { category: string; amount: number }[];
  udhaar: { id: string; name: string; given: number; taken: number }[];
};
type Person = Summary["udhaar"][number];
type Side = { icon: LucideIcon; label: string };
type Choice = {
  value: string;
  label: string;
  short: string;
  icon: LucideIcon;
  tone: Tone;
  from: Side;
  to: Side;
  effect: string;
};

/** Chart colours, the same colour-blind-checked pair as All Entries and Reports. */
const color = { in: "#0d9488", out: "#e11d48" };
const yours: Side = { icon: Wallet, label: "Your personal cash or bank" };
const person: Side = { icon: User, label: "The person" };
const monthStart = () => today().slice(0, 8) + "01";
const thisMonth = () => today().slice(0, 7);

/** The two kinds of money coming in. */
const depositChoices: Choice[] = [
  {
    value: "income",
    label: "Income",
    short: "Salary, rent, profit or a gift",
    icon: Banknote,
    tone: "teal",
    from: { icon: Banknote, label: "Income" },
    to: yours,
    effect: "Counted as income in your personal summary.",
  },
  {
    value: "opening",
    label: "Own savings",
    short: "Money you already had",
    icon: PiggyBank,
    tone: "violet",
    from: { icon: PiggyBank, label: "Your savings" },
    to: yours,
    effect: "Adds to the account balance but is not counted as income.",
  },
];

/** The four things that can happen with Udhaar, in plain words. */
const udhaarChoices: Choice[] = [
  {
    value: "given",
    label: "I lent money",
    short: "They owe you more",
    icon: ArrowUpRight,
    tone: "teal",
    from: yours,
    to: person,
    effect: "Money leaves your account and the person owes you this amount.",
  },
  {
    value: "received_back",
    label: "They paid me back",
    short: "They owe you less",
    icon: Undo2,
    tone: "emerald",
    from: person,
    to: yours,
    effect: "Money comes into your account and what they owe you goes down.",
  },
  {
    value: "taken",
    label: "I borrowed money",
    short: "You owe them more",
    icon: ArrowDownLeft,
    tone: "rose",
    from: person,
    to: yours,
    effect: "Money comes into your account and you owe the person this amount.",
  },
  {
    value: "repaid",
    label: "I paid them back",
    short: "You owe them less",
    icon: HandCoins,
    tone: "orange",
    from: yours,
    to: person,
    effect: "Money leaves your account and what you owe them goes down.",
  },
];

const tabInfo: Record<Exclude<Tab, "summary">, { kind: EntryKind; title: string; hint: string }> = {
  expenses: {
    kind: "personal_expense",
    title: "Record personal spending",
    hint: "Money you spent on yourself or your family: house, food, school, doctor, travel.",
  },
  deposits: {
    kind: "personal_deposit",
    title: "Record money in",
    hint: "Money that came into your personal cash or bank. To move money from the company, use Bank & Cash → Moves between accounts.",
  },
  udhaar: {
    kind: "udhaar",
    title: "Record Udhaar",
    hint: "Money you lent to or borrowed from people, and when it comes back.",
  },
};

/** Totals by name, biggest first, as chart rows. */
function byName(list: { name: string; amount: number }[], barColor: string) {
  const map = new Map<string, number>();
  for (const r of list) map.set(r.name, (map.get(r.name) ?? 0) + r.amount);
  return [...map]
    .map(([label, value]) => ({ label, value, color: barColor }))
    .sort((a, b) => b.value - a.value);
}
const category = (e: GeneralEntry) =>
  "category" in e.data && e.data.category ? String(e.data.category) : "Other";
const isSavings = (e: GeneralEntry) => "source" in e.data && e.data.source === "opening";

function PersonDialog({ close, saved }: { close: () => void; saved: () => void }) {
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [notes, setNotes] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <SalesDialog
      title="Add person"
      subtitle="Someone you lend money to or borrow money from. Only the name is required."
      icon={<UserPlus size={18} />}
      tone="cyan"
      size="medium"
      close={close}
    >
      <form
        className="bs-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            await api("parties", "POST", { name, phone, address: "", notes, type: "person" });
            saved();
            close();
          } catch (err) {
            setError(friendlyError(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Section n={1} title="Who is it?" hint="The name shows in your Udhaar list.">
          <div className="sales-fields">
            <Field label="Name" value={name} onChange={setName} placeholder="Full name" />
            <Field label="Phone" value={phone} onChange={setPhone} placeholder="03xx-xxxxxxx" />
          </div>
        </Section>
        <Section n={2} title="Note" hint="Optional. For example how you know them.">
          <div className="sales-fields">
            <div className="sl-span">
              <Field
                label="Notes (optional)"
                value={notes}
                onChange={setNotes}
                placeholder="e.g. Cousin, neighbour"
              />
            </div>
          </div>
        </Section>
        {error && <p role="alert">{error}</p>}
        <Footer reason={!name.trim() && "Enter the person's name to save."}>
          <button type="button" className="projects-secondary" onClick={close}>
            Cancel
          </button>
          <button className="projects-primary" disabled={busy || !name.trim()}>
            {busy ? "Saving…" : "Save person"}
          </button>
        </Footer>
      </form>
    </SalesDialog>
  );
}

/** The form panel: title, what the entry does, optional choice cards, then the form. */
function FormPanel({
  kind,
  title,
  hint,
  choices,
  choice,
  setChoice,
  notice,
  children,
}: {
  kind: EntryKind;
  title: string;
  hint: string;
  choices?: Choice[];
  choice?: Choice;
  setChoice?: (value: string) => void;
  notice: string;
  children: ReactNode;
}) {
  const tone = choice?.tone ?? entryKindTones[kind];
  const From = choice?.from.icon ?? Wallet;
  const To = choice?.to.icon ?? Receipt;
  return (
    <div className="pt-panel ae-form-panel ps-form" style={toneStyle(tone)}>
      <div className="ae-form-head">
        <span className="ae-form-icon" aria-hidden>
          {kind === "udhaar" ? (
            <Handshake size={22} />
          ) : kind === "personal_deposit" ? (
            <ArrowDownLeft size={22} />
          ) : (
            <ShoppingBag size={22} />
          )}
        </span>
        <div>
          <h2>{title}</h2>
          <p className="money-hint">{hint}</p>
        </div>
      </div>
      {choices && setChoice && (
        <div className="ps-choices" role="group" aria-label="What happened?">
          {choices.map((c) => (
            <button
              key={c.value}
              type="button"
              className="ae-kind-card"
              style={toneStyle(c.tone)}
              aria-pressed={c.value === choice?.value}
              onClick={() => setChoice(c.value)}
            >
              <span className="ae-kind-icon" aria-hidden>
                <c.icon size={18} />
              </span>
              <span className="ae-kind-text">
                <b>{c.label}</b>
                <small>{c.short}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="ae-flow" aria-label="What this entry does">
        <span className="ae-flow-side">
          <From size={15} aria-hidden /> {choice?.from.label ?? "Your cash or bank"}
        </span>
        <ArrowRight size={16} className="ae-flow-arrow" aria-hidden />
        <span className="ae-flow-side">
          <To size={15} aria-hidden /> {choice?.to.label ?? "Your spending"}
        </span>
        <small>
          {choice?.effect ??
            "Your account goes down. Company profit and reports do not change, even if you pay from a business account."}
        </small>
      </div>
      {notice && (
        <p role="status" className="ae-notice">
          <CheckCircle2 size={16} aria-hidden /> {notice}
        </p>
      )}
      {children}
    </div>
  );
}

/** Chips that pick the period of a side chart. */
function PeriodChips({
  value,
  onChange,
}: {
  value: "month" | "all";
  onChange: (v: "month" | "all") => void;
}) {
  return (
    <div className="ps-chips" role="group" aria-label="Period">
      {(
        [
          ["month", "This month"],
          ["all", "All time"],
        ] as const
      ).map(([v, label]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="bs-chart-empty">
      <CircleCheck size={18} aria-hidden /> {children}
    </p>
  );
}

export function Personal({ role, tab }: { role: Role; tab: Tab }) {
  const [revision, setRevision] = useState(0),
    [addingPerson, setAddingPerson] = useState(false),
    [saved, setSaved] = useState({ tab: "", text: "" }),
    [period, setPeriod] = useState<"month" | "all">("month"),
    [source, setSource] = useState("income"),
    [action, setAction] = useState("given"),
    [udhaarFilter, setUdhaarFilter] = useState(""),
    [from, setFrom] = useState(monthStart()),
    [to, setTo] = useState(today());
  const options = useApi<EntryOptions>(`entry-options?r=${revision}`);
  const accounts = useApi<MoneyAccount[]>(`money-accounts?book=personal&r=${revision}`);
  const entries = useApi<GeneralEntry[]>(`entries?book=personal&r=${revision}`);
  const summary = useApi<Summary>(
    `reports/personal?r=${revision}` +
      (tab === "summary" ? `${from ? "&from=" + from : ""}${to ? "&to=" + to : ""}` : ""),
  );
  const bump = () => setRevision((n) => n + 1);
  // A saved message belongs to the tab it was saved on.
  const notice = saved.tab === tab ? saved.text : "";
  const setNotice = (text: string) => setSaved({ tab, text });
  if (role !== "admin") return <p role="alert">Only the administrator can see personal records.</p>;

  const personalOptions = options.data && {
    ...options.data,
    parties:
      tab === "udhaar"
        ? options.data.parties.filter((p) => p.type === "person")
        : options.data.parties,
  };
  const money = (accounts.data ?? []).filter((a) => a.isActive);
  const cash = money.reduce((s, a) => s + a.balance, 0);
  const people = summary.data?.udhaar ?? [];
  const owedToMe = people.reduce((s, p) => s + p.given, 0);
  const iOwe = people.reduce((s, p) => s + p.taken, 0);
  const posted = (entries.data ?? []).filter((e) => e.status === "posted");
  const month = thisMonth();
  const inMonth = posted.filter((e) => e.date.startsWith(month));
  const sum = (list: GeneralEntry[], kind: EntryKind) =>
    list.filter((e) => e.kind === kind).reduce((s, e) => s + e.amount, 0);
  const shownEntries = period === "month" ? inMonth : posted;
  const periodWords = period === "month" ? "this month" : "so far";

  const accountName = (code: unknown) =>
    options.data?.moneyAccounts.find((a) => a.code === code)?.name ?? "Other account";
  /** Second chart: which account the money left or went into. */
  const accountBars = (kind: EntryKind, field: "paidFrom" | "depositTo", barColor: string) =>
    byName(
      shownEntries
        .filter((e) => e.kind === kind)
        .map((e) => ({
          name: accountName((e.data as Record<string, unknown>)[field]),
          amount: e.amount,
        })),
      barColor,
    );
  const info = tab === "summary" ? undefined : tabInfo[tab];
  const choices =
    tab === "deposits" ? depositChoices : tab === "udhaar" ? udhaarChoices : undefined;
  const choice = choices?.find((c) => c.value === (tab === "deposits" ? source : action));

  const topTiles = (
    <div className="pt-summary">
      <Tile
        tone="indigo"
        icon={<Wallet size={18} />}
        label="Personal cash & bank"
        value={cash}
        hint="What your personal accounts hold now"
      >
        <ul className="pt-lines">
          {money.slice(0, 3).map((a) => (
            <Line key={a.code} label={a.name} value={a.balance} />
          ))}
        </ul>
      </Tile>
      <Tile
        tone="rose"
        icon={<ShoppingBag size={18} />}
        label="Spent this month"
        value={sum(inMonth, "personal_expense")}
        hint={`${inMonth.filter((e) => e.kind === "personal_expense").length} spending entries this month`}
      />
      <Tile
        tone="teal"
        icon={<ArrowDownLeft size={18} />}
        label="Money in this month"
        value={sum(inMonth, "personal_deposit")}
        hint="Income and savings put into your accounts"
      />
      <Tile
        tone="cyan"
        icon={<Handshake size={18} />}
        label="Udhaar people owe you"
        value={owedToMe}
        hint={`${people.filter((p) => p.given > 0).length} people to pay you back`}
      >
        <ul className="pt-lines">
          <Line label="You owe others" value={iOwe} />
        </ul>
      </Tile>
    </div>
  );

  const form =
    personalOptions && info ? (
      <FormPanel
        kind={info.kind}
        title={info.title}
        hint={info.hint}
        choices={choices}
        choice={choice}
        setChoice={(v) => {
          setNotice("");
          if (tab === "deposits") setSource(v);
          else setAction(v);
        }}
        notice={notice}
      >
        <EntryForm
          key={`${info.kind}-${choice?.value ?? ""}`}
          kind={info.kind}
          grouped
          options={personalOptions}
          initial={tab === "deposits" ? { source } : tab === "udhaar" ? { action } : undefined}
          hide={tab === "deposits" ? ["source"] : tab === "udhaar" ? ["action"] : []}
          onSaved={(m) => {
            setNotice(m);
            bump();
          }}
        />
      </FormPanel>
    ) : (
      <p role={options.error ? "alert" : "status"}>{options.error || "Loading…"}</p>
    );

  const list = (title: string, kinds?: EntryKind[]) => (
    <div className="pt-panel ae-list">
      <EntryList
        book="personal"
        kinds={kinds}
        options={personalOptions}
        revision={revision}
        canWrite
        title={title}
      />
    </div>
  );

  let body: ReactNode;
  if (tab === "expenses") {
    const bars = byName(
      shownEntries
        .filter((e) => e.kind === "personal_expense")
        .map((e) => ({ name: category(e), amount: e.amount })),
      color.out,
    );
    const total = bars.reduce((s, b) => s + b.value, 0);
    body = (
      <>
        <div className="ps-layout">
          {form}
          <div className="ps-side">
            <ChartPanel
              title="Where your money went"
              hint={
                total
                  ? `${pkr(total)} spent ${periodWords}, biggest first.`
                  : "By type of spending."
              }
              icon={BarChart3}
            >
              <PeriodChips value={period} onChange={setPeriod} />
              {bars.length ? <Bars rows={bars} /> : <Empty>Nothing spent {periodWords}.</Empty>}
            </ChartPanel>
            <ChartPanel
              title="Paid from which account"
              hint={`The accounts your spending came from ${periodWords}.`}
              icon={Landmark}
            >
              {accountBars("personal_expense", "paidFrom", color.out).length ? (
                <Bars rows={accountBars("personal_expense", "paidFrom", color.out)} />
              ) : (
                <Empty>Nothing spent {periodWords}.</Empty>
              )}
            </ChartPanel>
            <Hint tone="pink">
              Personal spending never changes company profit. Paying from a business account is
              saved as money you took out of the company.
            </Hint>
          </div>
        </div>
        {list("All personal spending", ["personal_expense"])}
      </>
    );
  } else if (tab === "deposits") {
    const bars = byName(
      shownEntries
        .filter((e) => e.kind === "personal_deposit")
        .map((e) => ({ name: isSavings(e) ? "Own savings" : category(e), amount: e.amount })),
      color.in,
    );
    const total = bars.reduce((s, b) => s + b.value, 0);
    body = (
      <>
        <div className="ps-layout">
          {form}
          <div className="ps-side">
            <ChartPanel
              title="Where your money came from"
              hint={
                total ? `${pkr(total)} came in ${periodWords}, biggest first.` : "By type of money."
              }
              icon={BarChart3}
            >
              <PeriodChips value={period} onChange={setPeriod} />
              {bars.length ? <Bars rows={bars} /> : <Empty>No money came in {periodWords}.</Empty>}
            </ChartPanel>
            <ChartPanel
              title="Went into which account"
              hint={`The personal accounts that received money ${periodWords}.`}
              icon={Landmark}
            >
              {accountBars("personal_deposit", "depositTo", color.in).length ? (
                <Bars rows={accountBars("personal_deposit", "depositTo", color.in)} />
              ) : (
                <Empty>No money came in {periodWords}.</Empty>
              )}
            </ChartPanel>
            <Hint tone="teal">
              Taking money out of the company for yourself? Use{" "}
              <Link to="/bank/transfers">Bank &amp; Cash → Moves between accounts</Link> so both
              books stay right.
            </Hint>
          </div>
        </div>
        {list("All money in", ["personal_deposit"])}
      </>
    );
  } else if (tab === "udhaar") {
    const owesMe = people.filter((p) => p.given > 0);
    const iOweThem = people.filter((p) => p.taken > 0);
    const rows = people.filter(
      (p) =>
        !udhaarFilter ||
        (udhaarFilter === "me" && p.given > 0) ||
        (udhaarFilter === "them" && p.taken > 0),
    );
    const chip = (p: Person) => (
      <span className="ps-chips-cell">
        {p.given > 0 && (
          <span className="sl-chip bs-chip" style={toneStyle("teal")}>
            <i />
            Owes you
          </span>
        )}
        {p.taken > 0 && (
          <span className="sl-chip bs-chip" style={toneStyle("rose")}>
            <i />
            You owe
          </span>
        )}
      </span>
    );
    const columns: GridColumn<Person>[] = [
      { key: "name", label: "Person", value: (p) => p.name, width: 220 },
      {
        key: "given",
        label: "They owe me",
        value: (p) => p.given,
        numeric: true,
        total: true,
        width: 150,
      },
      {
        key: "taken",
        label: "I owe them",
        value: (p) => p.taken,
        numeric: true,
        total: true,
        width: 150,
      },
      {
        key: "net",
        label: "Difference",
        value: (p) => p.given - p.taken,
        numeric: true,
        total: true,
        width: 150,
      },
      {
        key: "status",
        label: "Status",
        value: (p) =>
          [p.given > 0 && "Owes you", p.taken > 0 && "You owe"].filter(Boolean).join(", "),
        render: chip,
        width: 190,
      },
    ];
    const top = (list: Person[], key: "given" | "taken", c: string) =>
      [...list]
        .sort((a, b) => b[key] - a[key])
        .slice(0, 6)
        .map((p) => ({ label: p.name, value: p[key], color: c }));
    body = (
      <>
        <div className="ps-layout">
          {form}
          <div className="ps-side">
            <ChartPanel
              title="Who owes you the most"
              hint="People to pay you back, biggest first."
              icon={BarChart3}
              legend={[{ label: "They owe me", color: color.in }]}
            >
              {owesMe.length ? (
                <Bars rows={top(owesMe, "given", color.in)} />
              ) : (
                <Empty>Nobody owes you Udhaar.</Empty>
              )}
            </ChartPanel>
            <ChartPanel
              title="Whom you owe the most"
              hint="People you must pay back, biggest first."
              icon={BarChart3}
              legend={[{ label: "I owe them", color: color.out }]}
            >
              {iOweThem.length ? (
                <Bars rows={top(iOweThem, "taken", color.out)} />
              ) : (
                <Empty>You do not owe anyone Udhaar.</Empty>
              )}
            </ChartPanel>
          </div>
        </div>
        <section className="pt-panel lb-panel">
          <div className="pt-panel-head">
            <span className="pt-icon">
              <Users size={18} />
            </span>
            <div>
              <h3>Udhaar by person</h3>
              <p>
                What each person owes you, and what you owe them. Add a person before you record
                their Udhaar.
              </p>
            </div>
            <button
              type="button"
              className="projects-primary"
              onClick={() => setAddingPerson(true)}
            >
              <UserPlus size={16} /> Add person
            </button>
          </div>
          <StatusPills
            label="Show"
            value={udhaarFilter}
            onChange={setUdhaarFilter}
            options={[
              {
                value: "",
                label: "Everyone",
                count: people.length,
                tone: "slate",
                icon: <Users size={14} />,
              },
              {
                value: "me",
                label: "Owes you",
                count: owesMe.length,
                tone: "teal",
                icon: <ArrowUpRight size={14} />,
              },
              {
                value: "them",
                label: "You owe",
                count: iOweThem.length,
                tone: "rose",
                icon: <ArrowDownLeft size={14} />,
              },
            ]}
          />
          {!people.length ? (
            <p className="pt-empty-line">No Udhaar recorded yet. Everyone is settled.</p>
          ) : !rows.length ? (
            <p className="pt-empty-line">Nobody matches this filter.</p>
          ) : (
            <DataGrid name="Personal udhaar" columns={columns} rows={rows} />
          )}
        </section>
        {list("All Udhaar entries", ["udhaar"])}
      </>
    );
  } else {
    const inPeriod = posted.filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
    const spent = (summary.data?.spending ?? []).reduce((s, p) => s + p.amount, 0);
    const earned = (summary.data?.income ?? []).reduce((s, p) => s + p.amount, 0);
    const biggest = summary.data?.spending[0];
    const lines = (rows: { category: string; amount: number }[]) =>
      rows.map((r) => ({ code: "", name: r.category, amount: r.amount }));
    body = (
      <>
        <section className="pt-panel rp-filters">
          <div className="rp-filter-head">
            <span className="pt-icon" aria-hidden>
              <CalendarDays size={17} />
            </span>
            <div>
              <b>Which period?</b>
              <small>
                Your income and spending between these dates. Udhaar and balances are as of today.
              </small>
            </div>
          </div>
          <div className="rp-filter-row">
            <div className="rp-presets" role="group" aria-label="Quick dates">
              {rangePresets.map((p) => {
                const [f, t] = p.get();
                return (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={from === f && to === t}
                    onClick={() => {
                      setFrom(f);
                      setTo(t);
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <div className="rp-fields">
              <label>
                <span>From</span>
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label>
                <span>To</span>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
          </div>
        </section>
        <div className="pt-summary">
          <Tile
            tone="teal"
            icon={<ArrowDownLeft size={18} />}
            label="Income"
            value={earned}
            hint="Salary, rent, profit and gifts in this period"
          />
          <Tile
            tone="rose"
            icon={<ShoppingBag size={18} />}
            label="Spent"
            value={spent}
            hint="All personal spending in this period"
          />
          <Tile
            tone={earned - spent < 0 ? "orange" : "emerald"}
            icon={<PiggyBank size={18} />}
            label={earned - spent < 0 ? "Spent more than income" : "Saved"}
            value={Math.abs(earned - spent)}
            hint="Income minus spending"
          />
          <Tile
            tone="amber"
            icon={<Trophy size={18} />}
            label="Biggest spending"
            value={biggest ? biggest.category : "Nothing yet"}
            hint={biggest ? pkr(biggest.amount) : "No spending in this period"}
          />
        </div>
        <div className="ps-layout">
          <ChartPanel
            title="Income and spending by month"
            hint="Hover a month to see its numbers. Own savings and Udhaar are left out."
            icon={BarChart3}
            legend={[
              { label: "Income", color: color.in },
              { label: "Spent", color: color.out },
            ]}
          >
            <MonthBars
              entries={inPeriod
                .filter(
                  (e) =>
                    e.kind === "personal_expense" ||
                    (e.kind === "personal_deposit" && !isSavings(e)),
                )
                .map((e) => ({
                  date: e.date,
                  kind: e.kind === "personal_expense" ? "out" : "in",
                  amount: e.amount,
                  lines: [],
                }))}
            />
          </ChartPanel>
          <section className="pt-panel lb-panel ps-accounts-panel">
            <div className="pt-panel-head">
              <span className="pt-icon">
                <Landmark size={18} />
              </span>
              <div>
                <h3>Your personal accounts</h3>
                <p>What each personal cash or bank account holds today.</p>
              </div>
              <Link className="projects-secondary" to="/bank/personal">
                Manage accounts
              </Link>
            </div>
            <div className="ps-accounts">
              {money.map((a) => (
                <div
                  key={a.code}
                  className="ps-account"
                  style={toneStyle(a.kind === "bank" ? "sky" : "emerald")}
                >
                  <span className="pt-icon">
                    {a.kind === "bank" ? <Landmark size={17} /> : <Wallet size={17} />}
                  </span>
                  <div>
                    <b>{a.name}</b>
                    <small>
                      {a.kind === "bank" ? a.bankName || "Bank account" : "Cash in hand"}
                    </small>
                  </div>
                  <strong className={a.balance < 0 ? "is-negative" : ""}>{pkr(a.balance)}</strong>
                </div>
              ))}
              <div className="ps-account ps-account-total" style={toneStyle("indigo")}>
                <span className="pt-icon">
                  <Wallet size={17} />
                </span>
                <div>
                  <b>Total</b>
                  <small>All personal accounts</small>
                </div>
                <strong>{pkr(cash)}</strong>
              </div>
            </div>
          </section>
        </div>
        <div className="bs-charts">
          <StatementCard
            title="Spending by type"
            hint="Where your money went, with each type's share."
            icon={ShoppingBag}
            tone="rose"
            lines={lines(summary.data?.spending ?? [])}
            total={spent}
            totalLabel="Total spent"
            color={color.out}
          />
          <StatementCard
            title="Income by type"
            hint="Where your money came from, with each type's share."
            icon={ArrowDownLeft}
            tone="teal"
            lines={lines(summary.data?.income ?? [])}
            total={earned}
            totalLabel="Total income"
            color={color.in}
          />
        </div>
        {list("All personal entries")}
      </>
    );
  }

  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="PERSONAL BOOK"
        icon={<Wallet size={16} />}
        art="personal"
        title="Personal"
        description="Your own money, kept completely apart from the company. It never changes company profit or reports."
      />
      <SectionTabs to="/personal" />
      <div
        className="ae-page lb-page ps-page"
        style={toneStyle(info ? entryKindTones[info.kind] : "pink")}
      >
        {tab !== "summary" && topTiles}
        {body}
      </div>
      {addingPerson && <PersonDialog close={() => setAddingPerson(false)} saved={bump} />}
    </section>
  );
}
