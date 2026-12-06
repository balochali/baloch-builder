import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  Flag,
  HandCoins,
  Landmark,
  ListChecks,
  PlusCircle,
  Receipt,
  Scale,
  User,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { can, entryKindLabels, type EntryKind, type GeneralEntry, type Role } from "@baloch/shared";
import { toneStyle } from "@/lib/tone";
import { Tile } from "@/features/projects/PartnerCards";
import {
  EntryForm,
  EntryList,
  PageHeader,
  entryKindTones,
  today,
  useApi,
  type EntryOptions,
} from "./MoneyUI";

type Side = { icon: LucideIcon; label: string };
type KindInfo = {
  kind: EntryKind;
  icon: LucideIcon;
  /** One line on the picker card. */
  short: string;
  /** Longer help shown above the form. */
  hint: string;
  /** Where the money comes from and where it goes, in plain words. */
  from: Side;
  to: Side;
  effect: string;
};

const money: Side = { icon: Wallet, label: "Your cash or bank" };

const kinds: KindInfo[] = [
  {
    kind: "expense",
    icon: ArrowUpRight,
    short: "Paid for something today",
    hint: "Money you paid today from a business cash or bank account, for example cement, labour or diesel.",
    from: money,
    to: { icon: Receipt, label: "Spending" },
    effect: "Your cash or bank goes down and the spending is counted straight away.",
  },
  {
    kind: "bill",
    icon: CalendarClock,
    short: "Got a bill, will pay later",
    hint: "A bill from a supplier or thekedar that you will pay later. It adds to what you owe them.",
    from: { icon: Receipt, label: "Spending" },
    to: { icon: User, label: "You owe the supplier" },
    effect: "Spending is counted now. No money leaves your bank until you record the payment.",
  },
  {
    kind: "pay_party",
    icon: HandCoins,
    short: "Paid a bill from before",
    hint: "Paying a supplier or thekedar for a bill you recorded earlier.",
    from: money,
    to: { icon: User, label: "Supplier or thekedar" },
    effect: "Your cash or bank goes down and what you owe them goes down by the same amount.",
  },
  {
    kind: "receive",
    icon: ArrowDownLeft,
    short: "Money came in",
    hint: "Money that came in, from someone who owed you or as other income.",
    from: { icon: User, label: "A buyer or other income" },
    to: money,
    effect: "Your cash or bank goes up. If someone owed you, what they owe goes down.",
  },
  {
    kind: "transfer",
    icon: ArrowLeftRight,
    short: "Cash to bank, bank to bank",
    hint: "Moving money between your cash and bank accounts.",
    from: { icon: Landmark, label: "One account" },
    to: { icon: Wallet, label: "Another account" },
    effect: "Your total money stays the same. It only moves from one place to another.",
  },
  {
    kind: "opening",
    icon: Flag,
    short: "Balances on your first day",
    hint: "What each account and contact had on the day you started using the app.",
    from: { icon: Flag, label: "Start of your books" },
    to: { icon: Wallet, label: "Account or contact" },
    effect: "Sets the amount an account or a person had before you started using the app.",
  },
  {
    kind: "journal",
    icon: BookOpenCheck,
    short: "For your accountant",
    hint: "For your accountant: a manual entry where both sides must be equal.",
    from: { icon: Scale, label: "Debit lines" },
    to: { icon: Scale, label: "Credit lines" },
    effect: "Any accounts you choose. The debit and credit totals must be equal to save.",
  },
];

const thisMonth = () => today().slice(0, 7);

/** Four boxes about what was recorded this month. */
function MonthSummary({ revision }: { revision: number }) {
  const { data } = useApi<GeneralEntry[]>(`entries?book=company&r=${revision}`);
  const month = thisMonth();
  const rows = (data ?? []).filter((e) => e.status === "posted" && e.date.startsWith(month));
  const sum = (...k: EntryKind[]) =>
    rows.filter((e) => k.includes(e.kind)).reduce((t, e) => t + e.amount, 0);
  const bills = rows.filter((e) => e.kind === "bill");
  return (
    <div className="pt-summary">
      <Tile
        tone="indigo"
        icon={<ListChecks size={17} />}
        label="Entries this month"
        value={data ? String(rows.length) : "…"}
        hint="Added on this page, not cancelled"
      />
      <Tile
        tone="rose"
        icon={<ArrowUpRight size={17} />}
        label="Money paid out"
        value={sum("expense", "pay_party")}
        hint="Spent money and paid bills this month"
      />
      <Tile
        tone="emerald"
        icon={<ArrowDownLeft size={17} />}
        label="Money received"
        value={sum("receive")}
        hint="Money that came in this month"
      />
      <Tile
        tone="orange"
        icon={<CalendarClock size={17} />}
        label="Bills to pay later"
        value={sum("bill")}
        hint={`${bills.length} bill${bills.length === 1 ? "" : "s"} added this month`}
      />
    </div>
  );
}

export function AddEntry({ role }: { role: Role }) {
  const [params, setParams] = useSearchParams();
  const info = kinds.find((k) => k.kind === params.get("type")) ?? kinds[0];
  const kind = info.kind;
  const options = useApi<EntryOptions>("entry-options");
  const [revision, setRevision] = useState(0),
    [notice, setNotice] = useState("");
  const write = can(role, "postEntries");
  const Icon = info.icon,
    From = info.from.icon,
    To = info.to.icon;
  return (
    <section className="builder-projects money-page ae-page">
      <PageHeader
        eyebrow="MONEY"
        icon={<PlusCircle size={16} />}
        art="ledger"
        title="Add Entry"
        description="Record money you paid, received or moved. Pick what happened, fill the boxes, and save."
      />
      <MonthSummary revision={revision} />
      {write && (
        <div className="ae-layout">
          <aside className="pt-panel ae-picker">
            <div className="ae-picker-head">
              <b>What happened?</b>
              <small>Pick one. The form changes to match.</small>
            </div>
            <div className="ae-kinds" role="group" aria-label="Entry type">
              {kinds.map((k) => {
                const KIcon = k.icon;
                return (
                  <button
                    key={k.kind}
                    type="button"
                    className="ae-kind-card"
                    style={toneStyle(entryKindTones[k.kind])}
                    aria-pressed={k.kind === kind}
                    aria-label={entryKindLabels[k.kind]}
                    title={k.hint}
                    onClick={() => {
                      setNotice("");
                      setParams({ type: k.kind });
                    }}
                  >
                    <span className="ae-kind-icon" aria-hidden>
                      <KIcon size={18} />
                    </span>
                    <span className="ae-kind-text" aria-hidden>
                      <b>{entryKindLabels[k.kind]}</b>
                      <small>{k.short}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
          <div className="pt-panel ae-form-panel" style={toneStyle(entryKindTones[kind])}>
            <div className="ae-form-head">
              <span className="ae-form-icon" aria-hidden>
                <Icon size={22} />
              </span>
              <div>
                <h2>{entryKindLabels[kind]}</h2>
                <p className="money-hint">{info.hint}</p>
              </div>
            </div>
            <div className="ae-flow" aria-label="What this entry does">
              <span className="ae-flow-side">
                <From size={15} aria-hidden /> {info.from.label}
              </span>
              <ArrowRight size={16} className="ae-flow-arrow" aria-hidden />
              <span className="ae-flow-side">
                <To size={15} aria-hidden /> {info.to.label}
              </span>
              <small>{info.effect}</small>
            </div>
            {notice && (
              <p role="status" className="ae-notice">
                <CheckCircle2 size={16} aria-hidden /> {notice}
              </p>
            )}
            {options.data ? (
              <EntryForm
                key={kind}
                kind={kind}
                grouped
                options={options.data}
                onSaved={(m) => {
                  setNotice(m);
                  setRevision((n) => n + 1);
                }}
              />
            ) : (
              <p role={options.error ? "alert" : "status"}>{options.error || "Loading…"}</p>
            )}
          </div>
        </div>
      )}
      <div className="pt-panel ae-list">
        <EntryList
          book="company"
          options={options.data}
          revision={revision}
          canWrite={write}
          title="Entries added on this page"
        />
        <p className="money-hint">
          Land payments, sales receipts and partner money added inside a project are listed in{" "}
          <Link to="/ledger">All Entries</Link>.
        </p>
      </div>
    </section>
  );
}
