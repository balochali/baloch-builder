import { formatDate } from "@/lib/dates";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import {
  depositCategories,
  entryKindLabels,
  personalCategories,
  udhaarActions,
  udhaarLabels,
  type Book,
  type EntryKind,
  type GeneralEntry,
} from "@baloch/shared";
import { api } from "@/data/api";
import { DataGrid, whole, type GridColumn } from "@/components/grid/DataGrid";
import { Footer, MoneyInput, SalesDialog, friendlyError } from "@/features/projects/Sales";
import { navigation } from "@/app/navigation";
import "@/features/projects/sales.css";
import "@/features/projects/projects.css";
import "./money.css";
import { PageHero, type HeroArt } from "@/components/PageHero";
import { Ban, ListChecks, Pencil, Plus } from "lucide-react";
import { toneStyle, type Tone } from "@/lib/tone";
import "@/features/projects/partners-look.css";
import "@/features/projects/sales-look.css";
import "./entry-look.css";

/** One colour per entry type, used by the Add Entry cards and the Type column. */
export const entryKindTones: Record<EntryKind, Tone> = {
  expense: "rose",
  bill: "orange",
  pay_party: "amber",
  receive: "emerald",
  transfer: "sky",
  opening: "violet",
  journal: "slate",
  personal_expense: "pink",
  personal_deposit: "teal",
  udhaar: "cyan",
};

export const today = () => new Date().toLocaleDateString("en-CA");
export const pkr = (n: number) =>
  (n < 0 ? "-" : "") + "PKR " + (n === 0 ? "0" : whole(Math.abs(n)));

export type Option = { id: string; name: string; type?: string; code?: string };
export type MoneyOption = { code: string; name: string; book: Book; kind: "cash" | "bank" };
export type EntryOptions = {
  accounts: { code: string; name: string; class: string }[];
  parties: Option[];
  projects: Option[];
  moneyAccounts: MoneyOption[];
};

/** Loads data from the API and reloads when `refresh()` is called. */
export function useApi<T>(url: string | null) {
  const [data, setData] = useState<T>(),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    api<T>(url)
      .then((d) => {
        if (live) {
          setData(d);
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(friendlyError(e));
      });
    return () => {
      live = false;
    };
  }, [url, revision]);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  return { data, error, refresh };
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
  art,
  icon,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
  art?: HeroArt;
  icon?: ReactNode;
}) {
  return (
    <PageHero
      eyebrow={eyebrow}
      icon={icon}
      title={title}
      description={description}
      actions={action}
      art={art}
    />
  );
}

/** The section tabs defined for a screen in the sidebar navigation. */
export function SectionTabs({ to }: { to: string }) {
  const item = navigation.flatMap((g) => [...g.items]).find((i) => i.to === to);
  if (!item || !item.tabs.length) return null;
  return (
    <nav aria-label={item.label + " sections"} className="money-tabs">
      {item.tabs.map((tab, index) => (
        <NavLink
          key={tab.slug}
          end
          to={index === 0 ? item.to : item.to + "/" + tab.slug}
          className={({ isActive }) => (isActive ? "active" : "")}
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className={"money-stat" + (tone ? " " + tone : "")}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function Select({
  label,
  value,
  onChange,
  children,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label>
      {label}
      <select value={value} required={required} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </label>
  );
}
export function Text({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label>
      {label}
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function MoneyAccountOptions({ accounts, book }: { accounts: MoneyOption[]; book?: Book }) {
  const list = accounts.filter((a) => !book || a.book === book);
  const groups = (["company", "personal"] as const).filter((b) => list.some((a) => a.book === b));
  return (
    <>
      <option value="">Select account</option>
      {groups.map((b) => (
        <optgroup key={b} label={b === "company" ? "Business" : "Personal"}>
          {list
            .filter((a) => a.book === b)
            .map((a) => (
              <option key={a.code} value={a.code}>
                {a.name} ({a.kind === "cash" ? "cash" : "bank"})
              </option>
            ))}
        </optgroup>
      ))}
    </>
  );
}

export function PartyOptions({ parties, types }: { parties: Option[]; types?: string[] }) {
  return (
    <>
      <option value="">Select a contact</option>
      {parties
        .filter((p) => !types || types.includes(p.type ?? ""))
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.type ? ` · ${p.type}` : ""}
          </option>
        ))}
    </>
  );
}

type JournalLine = {
  accountCode: string;
  debit: number;
  credit: number;
  projectId: string;
  partyId: string;
  memo: string;
};
type Draft = { [key: string]: string | number | JournalLine[] | undefined; lines?: JournalLine[] };
const blankLine = (): JournalLine => ({
  accountCode: "",
  debit: 0,
  credit: 0,
  projectId: "",
  partyId: "",
  memo: "",
});

function payload(kind: EntryKind, d: Draft) {
  const base: Record<string, unknown> = { kind, date: d.date, memo: d.memo ?? "" };
  const keep = (...keys: string[]) => keys.forEach((k) => (base[k] = d[k] === "" ? null : d[k]));
  const optional = (...keys: string[]) =>
    keys.forEach((k) => {
      if (d[k]) base[k] = d[k];
    });
  if (kind !== "journal") base.amount = Number(d.amount) || 0;
  if (!["opening", "udhaar"].includes(kind)) base.reference = d.reference ?? "";
  switch (kind) {
    case "expense":
      keep("expenseAccount", "paidFrom", "projectId", "partyId");
      break;
    case "bill":
      keep("expenseAccount", "partyId", "projectId");
      break;
    case "pay_party":
      keep("partyId", "paidFrom", "projectId");
      break;
    case "receive":
      keep("depositTo", "against", "partyId", "projectId");
      break;
    case "transfer":
      keep("from", "to", "projectId");
      break;
    case "opening":
      base.target = d.target;
      optional(d.target === "money" ? "account" : "partyId");
      break;
    case "journal":
      base.reference = d.reference ?? "";
      base.lines = (d.lines ?? []).map((l) => ({
        ...l,
        projectId: l.projectId || null,
        partyId: l.partyId || null,
      }));
      break;
    case "personal_expense":
      keep("category", "paidFrom");
      break;
    case "personal_deposit":
      keep("source", "category", "depositTo");
      break;
    case "udhaar":
      keep("action", "partyId", "account");
      break;
  }
  return base;
}

const defaults: Draft = {
  date: today(),
  amount: 0,
  memo: "",
  reference: "",
  expenseAccount: "",
  paidFrom: "",
  depositTo: "",
  partyId: "",
  projectId: "",
  against: "receivable",
  from: "",
  to: "",
  target: "money",
  account: "",
  category: "",
  source: "income",
  action: "given",
};

/** Title and help line for step 2 of the grouped form, by entry type. */
const stepTitles: Partial<Record<EntryKind, [string, string]>> = {
  expense: [
    "What it was for and who got paid",
    "Pick the type of spending and the cash or bank account it came from.",
  ],
  bill: [
    "What the bill is for and who sent it",
    "Nothing leaves your bank now. It is added to what you owe them.",
  ],
  pay_party: [
    "Who you paid and from where",
    "Pick the supplier or thekedar and the account the money left.",
  ],
  receive: ["Where the money came from", "Say who paid you and which account the money went into."],
  transfer: ["Which accounts", "Money leaves the first account and arrives in the second."],
  opening: [
    "Whose starting balance",
    "A cash or bank account, or a person who owes you or whom you owe.",
  ],
  personal_expense: [
    "What it was for and where it came from",
    "Pick the type of spending and the account you paid from. A business account counts as money you took out of the company.",
  ],
  personal_deposit: [
    "What kind of money and where it went",
    "Pick where the money came from and the personal cash or bank account it went into.",
  ],
  udhaar: [
    "Who and which account",
    "Pick the person and your personal cash or bank account the money left or came into.",
  ],
};

/** One form for every general entry. Posting is balanced and journal-backed on the server. */
export function EntryForm({
  kind,
  options,
  initial,
  editId,
  onSaved,
  onCancel,
  grouped = false,
  hide = [],
}: {
  kind: EntryKind;
  options: EntryOptions;
  initial?: Record<string, unknown>;
  editId?: string;
  onSaved: (message: string) => void;
  onCancel?: () => void;
  /** Show the boxes in numbered steps with a summary next to the save button. */
  grouped?: boolean;
  /** Boxes the page already asks with its own buttons, such as the Udhaar action. */
  hide?: string[];
}) {
  const [d, setD] = useState<Draft>(() => ({
    ...defaults,
    category:
      kind === "personal_expense"
        ? personalCategories[0]
        : kind === "personal_deposit"
          ? depositCategories[0]
          : "",
    lines: [blankLine(), blankLine()],
    ...(initial as Draft),
  }));
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const set = (key: string) => (value: string | number) => setD((v) => ({ ...v, [key]: value }));
  const s = (key: string) => String(d[key] ?? "");
  const expenseAccounts = options.accounts.filter((a) =>
    ["Expense", "Cost of Sales"].includes(a.class),
  );
  const lines = d.lines ?? [];
  const debit = lines.reduce((t, l) => t + l.debit, 0),
    credit = lines.reduce((t, l) => t + l.credit, 0);
  const setLine = (i: number, patch: Partial<JournalLine>) =>
    setD((v) => ({ ...v, lines: lines.map((l, n) => (n === i ? { ...l, ...patch } : l)) }));
  const projectSelect = (
    <Select label="Project (optional)" value={s("projectId")} onChange={set("projectId")}>
      <option value="">General / no project</option>
      {options.projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </Select>
  );
  const amount = (
    <MoneyInput label="Amount (PKR)" value={Number(d.amount) || 0} onChange={set("amount")} />
  );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const body = payload(kind, d);
      if (editId) await api(`entries/${editId}`, "PUT", { entry: body });
      else await api("entries", "POST", body);
      onSaved(editId ? "Entry changed. The old version is kept in the history." : "Entry saved.");
      if (!editId)
        setD((v) => ({
          ...v,
          amount: 0,
          memo: "",
          reference: "",
          lines: [blankLine(), blankLine()],
        }));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }
  const basics = (
    <>
      <Text label="Date" type="date" value={s("date")} onChange={set("date")} />
      {kind !== "journal" && amount}
    </>
  );
  const specific = (
    <>
      {kind === "expense" && (
        <>
          <Select
            label="What was it for?"
            value={s("expenseAccount")}
            onChange={set("expenseAccount")}
          >
            <option value="">Choose what it was for</option>
            {expenseAccounts.map((a) => (
              <option key={a.code} value={a.code}>
                {a.code} {a.name}
              </option>
            ))}
          </Select>
          <Select label="Paid from" value={s("paidFrom")} onChange={set("paidFrom")}>
            <MoneyAccountOptions accounts={options.moneyAccounts} book="company" />
          </Select>
          <Select label="Paid to (optional)" value={s("partyId")} onChange={set("partyId")}>
            <PartyOptions parties={options.parties} />
          </Select>
          {projectSelect}
        </>
      )}
      {kind === "bill" && (
        <>
          <Select
            label="What was it for?"
            value={s("expenseAccount")}
            onChange={set("expenseAccount")}
          >
            <option value="">Choose what it was for</option>
            {expenseAccounts.map((a) => (
              <option key={a.code} value={a.code}>
                {a.code} {a.name}
              </option>
            ))}
          </Select>
          <Select label="Supplier or thekedar" value={s("partyId")} onChange={set("partyId")}>
            <PartyOptions parties={options.parties} types={["supplier", "contractor", "other"]} />
          </Select>
          {projectSelect}
        </>
      )}
      {kind === "pay_party" && (
        <>
          <Select label="Pay to" value={s("partyId")} onChange={set("partyId")}>
            <PartyOptions parties={options.parties} />
          </Select>
          <Select label="Paid from" value={s("paidFrom")} onChange={set("paidFrom")}>
            <MoneyAccountOptions accounts={options.moneyAccounts} book="company" />
          </Select>
          {projectSelect}
        </>
      )}
      {kind === "receive" && (
        <>
          <Select label="What is this money for?" value={s("against")} onChange={set("against")}>
            <option value="receivable">Amount a party owes us</option>
            <option value="other_income">Other income</option>
          </Select>
          <Select
            label={s("against") === "receivable" ? "Received from" : "Received from (optional)"}
            value={s("partyId")}
            onChange={set("partyId")}
          >
            <PartyOptions parties={options.parties} />
          </Select>
          <Select label="Deposited to" value={s("depositTo")} onChange={set("depositTo")}>
            <MoneyAccountOptions accounts={options.moneyAccounts} book="company" />
          </Select>
          {projectSelect}
        </>
      )}
      {kind === "transfer" && (
        <>
          <Select label="From account" value={s("from")} onChange={set("from")}>
            <MoneyAccountOptions accounts={options.moneyAccounts} />
          </Select>
          <Select label="To account" value={s("to")} onChange={set("to")}>
            <MoneyAccountOptions accounts={options.moneyAccounts} />
          </Select>
          {projectSelect}
        </>
      )}
      {kind === "opening" && (
        <>
          <Select label="Starting balance for" value={s("target")} onChange={set("target")}>
            <option value="money">Cash or bank account</option>
            <option value="receivable">A party that owes us</option>
            <option value="payable">A party we owe</option>
          </Select>
          {s("target") === "money" ? (
            <Select label="Account" value={s("account")} onChange={set("account")}>
              <MoneyAccountOptions accounts={options.moneyAccounts} />
            </Select>
          ) : (
            <Select label="Contact" value={s("partyId")} onChange={set("partyId")}>
              <PartyOptions parties={options.parties} />
            </Select>
          )}
        </>
      )}
      {kind === "personal_expense" && (
        <>
          <Select label="Category" value={s("category")} onChange={set("category")}>
            {personalCategories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Select label="Paid from" value={s("paidFrom")} onChange={set("paidFrom")}>
            <MoneyAccountOptions accounts={options.moneyAccounts} />
          </Select>
        </>
      )}
      {kind === "personal_deposit" && (
        <>
          {!hide.includes("source") && (
            <Select label="Type" value={s("source")} onChange={set("source")}>
              <option value="income">Income</option>
              <option value="opening">Opening balance / own savings</option>
            </Select>
          )}
          {s("source") === "income" && (
            <Select label="Category" value={s("category")} onChange={set("category")}>
              {depositCategories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          )}
          <Select label="Deposited to" value={s("depositTo")} onChange={set("depositTo")}>
            <MoneyAccountOptions accounts={options.moneyAccounts} book="personal" />
          </Select>
        </>
      )}
      {kind === "udhaar" && (
        <>
          {!hide.includes("action") && (
            <Select label="What happened" value={s("action")} onChange={set("action")}>
              {udhaarActions.map((a) => (
                <option key={a} value={a}>
                  {udhaarLabels[a]}
                </option>
              ))}
            </Select>
          )}
          <Select label="Person" value={s("partyId")} onChange={set("partyId")}>
            <PartyOptions parties={options.parties} />
          </Select>
          <Select
            label={["given", "repaid"].includes(s("action")) ? "Paid from" : "Received into"}
            value={s("account")}
            onChange={set("account")}
          >
            <MoneyAccountOptions accounts={options.moneyAccounts} book="personal" />
          </Select>
        </>
      )}
    </>
  );
  const extras = (
    <>
      {kind !== "opening" && kind !== "udhaar" && (
        <Text label="Reference (optional)" value={s("reference")} onChange={set("reference")} />
      )}
      <Text
        label={kind === "journal" ? "Description" : "Note (optional)"}
        value={s("memo")}
        onChange={set("memo")}
      />
    </>
  );
  const total = kind === "journal" ? debit : Number(d.amount) || 0;
  const step = (n: number, title: string, hint: string, children: ReactNode) => (
    <fieldset className="ae-group">
      <legend>
        <span className="ae-step">{n}</span>
        <span>
          <b>{title}</b>
          <small>{hint}</small>
        </span>
      </legend>
      <div className="sales-fields">{children}</div>
    </fieldset>
  );
  return (
    <form className={"money-form" + (grouped ? " ae-form" : "")} onSubmit={submit}>
      {grouped ? (
        <>
          {step(
            1,
            kind === "journal" ? "When" : "When and how much",
            kind === "journal"
              ? "The date of the entry. Amounts go in the lines below."
              : "The day it happened and the amount in rupees.",
            basics,
          )}
          {kind !== "journal" &&
            step(2, stepTitles[kind]?.[0] ?? "Details", stepTitles[kind]?.[1] ?? "", specific)}
          {step(
            kind === "journal" ? 2 : 3,
            kind === "journal" ? "Description" : "Extra details",
            kind === "journal"
              ? "Say what this entry is for, and add a reference if you have one."
              : "Optional. A bill or receipt number and a short note help you find it later.",
            extras,
          )}
        </>
      ) : (
        <div className="sales-fields">
          {basics}
          {specific}
          {extras}
        </div>
      )}
      {kind === "journal" && (
        <div className="money-journal">
          {grouped && (
            <p className="ae-journal-help">
              <span className="ae-step">3</span>
              <span>
                <b>Lines</b>
                <small>
                  Each line is one account. Put the amount in Debit or Credit. The two totals must
                  be equal before you can save.
                </small>
              </span>
            </p>
          )}
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th>Project</th>
                <th>Contact</th>
                <th className="num">Debit</th>
                <th className="num">Credit</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    <select
                      aria-label={`Line ${i + 1} account`}
                      value={l.accountCode}
                      onChange={(e) => setLine(i, { accountCode: e.target.value })}
                    >
                      <option value="">Select account</option>
                      {options.accounts.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} {a.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      aria-label={`Line ${i + 1} project`}
                      value={l.projectId}
                      onChange={(e) => setLine(i, { projectId: e.target.value })}
                    >
                      <option value="">—</option>
                      {options.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      aria-label={`Line ${i + 1} party`}
                      value={l.partyId}
                      onChange={(e) => setLine(i, { partyId: e.target.value })}
                    >
                      <option value="">—</option>
                      {options.parties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  {(["debit", "credit"] as const).map((side) => (
                    <td key={side}>
                      <input
                        aria-label={`Line ${i + 1} ${side}`}
                        inputMode="numeric"
                        value={l[side] ? whole(l[side]) : ""}
                        onChange={(e) => {
                          const v = e.target.value.replace(/,/g, "");
                          if (/^\d*$/.test(v))
                            setLine(i, {
                              [side]: Number(v),
                              [side === "debit" ? "credit" : "debit"]: 0,
                            });
                        }}
                      />
                    </td>
                  ))}
                  <td>
                    {lines.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setD((v) => ({ ...v, lines: lines.filter((_, n) => n !== i) }))
                        }
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>
                  <button
                    type="button"
                    onClick={() => setD((v) => ({ ...v, lines: [...lines, blankLine()] }))}
                  >
                    <Plus size={14} /> Add line
                  </button>
                </td>
                <td className="num">{whole(debit)}</td>
                <td className="num">{whole(credit)}</td>
                <td className={debit === credit && debit > 0 ? "money-ok" : "money-warn"}>
                  {debit === credit && debit > 0
                    ? "Balanced"
                    : `Difference ${whole(Math.abs(debit - credit))}`}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {error && (
        <p role="alert" className="money-error">
          {error}
        </p>
      )}
      <div className={"sales-actions" + (grouped ? " ae-savebar" : "")}>
        {grouped && (
          <p className="ae-save-summary">
            <span>You are saving</span>
            <b>
              {entryKindLabels[kind]} · {pkr(total)}
            </b>
            <small>{d.date ? formatDate(String(d.date)) : "No date yet"}</small>
          </p>
        )}
        <button className="projects-primary" disabled={busy}>
          {busy
            ? "Saving…"
            : editId
              ? "Save changes"
              : `Save: ${entryKindLabels[kind].toLowerCase()}`}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/** Entries list with edit and void. */
export function EntryList({
  book,
  kinds,
  options,
  revision,
  title = "Recent entries",
  canWrite,
}: {
  book: Book;
  kinds?: EntryKind[];
  options?: EntryOptions;
  revision?: number;
  title?: string;
  canWrite: boolean;
}) {
  const { data, error, refresh } = useApi<GeneralEntry[]>(
    `entries?book=${book}&r=${revision ?? 0}`,
  );
  const [showVoid, setShowVoid] = useState(false),
    [editing, setEditing] = useState<GeneralEntry>(),
    [voiding, setVoiding] = useState<GeneralEntry>(),
    [reason, setReason] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [actionError, setActionError] = useState("");
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading entries…"}</p>;
  const rows = data.filter(
    (e) => (!kinds || kinds.includes(e.kind)) && (showVoid || e.status === "posted"),
  );
  const columns: GridColumn<GeneralEntry>[] = [
    { key: "date", label: "Date", width: 115, value: (e) => e.date },
    {
      key: "kind",
      label: "Type",
      width: 150,
      value: (e) => entryKindLabels[e.kind],
      render: (e) => (
        <span className="ae-kind" style={toneStyle(entryKindTones[e.kind])}>
          {entryKindLabels[e.kind]}
        </span>
      ),
    },
    {
      key: "description",
      label: "Details",
      width: 240,
      value: (e) => e.description,
      render: (e) => (
        <span className={e.status === "void" ? "sales-void" : ""}>
          {e.description}
          {e.data.memo && e.kind !== "journal" ? <small> · {e.data.memo}</small> : null}
        </span>
      ),
    },
    // Personal money never belongs to a project.
    ...(book === "personal"
      ? []
      : [
          {
            key: "project",
            label: "Project",
            width: 130,
            value: (e: GeneralEntry) => e.projectName ?? "",
          },
        ]),
    {
      key: "amount",
      label: "Amount",
      width: 120,
      value: (e) => e.amount,
      numeric: true,
      total: true,
    },
    { key: "voucher", label: "Entry no.", width: 100, value: (e) => e.voucherId },
    ...(canWrite
      ? [
          {
            key: "actions",
            label: "Actions",
            width: 180,
            value: () => "",
            render: (e: GeneralEntry) =>
              e.status === "posted" ? (
                <span className="money-row-actions">
                  {options && <button onClick={() => setEditing(e)}>Edit</button>}
                  <button onClick={() => setVoiding(e)}>Cancel entry</button>
                </span>
              ) : (
                <small>Cancelled</small>
              ),
          },
        ]
      : []),
  ];
  return (
    <section className="money-section">
      <div className="money-section-head">
        <h2>
          <span className="pt-icon" aria-hidden>
            <ListChecks size={17} />
          </span>
          {title}
          <span className="ae-count">{rows.length}</span>
        </h2>
        <label className="sl-toggle">
          <input
            type="checkbox"
            role="switch"
            checked={showVoid}
            onChange={(e) => setShowVoid(e.target.checked)}
          />
          <span aria-hidden />
          Show cancelled
        </label>
      </div>
      {notice && <p role="status">{notice}</p>}
      <DataGrid name={`Entries ${book} ${title}`} columns={columns} rows={rows} />
      {editing && options && (
        <SalesDialog
          title={`Edit ${entryKindLabels[editing.kind].toLowerCase()}`}
          subtitle="Change what is wrong and save. The old version is kept in the history."
          icon={<Pencil size={18} />}
          tone={entryKindTones[editing.kind]}
          close={() => setEditing(undefined)}
          money
        >
          <EntryForm
            grouped
            kind={editing.kind}
            options={options}
            editId={editing.id}
            initial={{
              ...Object.fromEntries(
                Object.entries(editing.data).map(([k, v]) => [k, v === null ? "" : v]),
              ),
              ...(editing.data.kind === "journal"
                ? {
                    lines: editing.data.lines.map((l) => ({
                      ...l,
                      projectId: l.projectId ?? "",
                      partyId: l.partyId ?? "",
                    })),
                  }
                : {}),
            }}
            onSaved={(m) => {
              setEditing(undefined);
              setNotice(m);
              refresh();
            }}
            onCancel={() => setEditing(undefined)}
          />
        </SalesDialog>
      )}
      {voiding && (
        <SalesDialog
          title="Cancel this entry"
          subtitle="The money is put back as if it never happened. The entry stays in the history, crossed out."
          icon={<Ban size={18} />}
          tone="rose"
          size="small"
          close={() => setVoiding(undefined)}
        >
          <div className="ae-void">
            <div className="ae-void-what" style={toneStyle(entryKindTones[voiding.kind])}>
              <span>{entryKindLabels[voiding.kind]}</span>
              <b>{pkr(voiding.amount)}</b>
              <small>
                {formatDate(voiding.date)} · {voiding.description}
              </small>
            </div>
            <Text label="Why are you cancelling it?" value={reason} onChange={setReason} />
            {actionError && <p role="alert">{actionError}</p>}
            <Footer reason={!reason.trim() && "Write a short reason to cancel."}>
              <button
                type="button"
                className="projects-secondary"
                onClick={() => setVoiding(undefined)}
              >
                Keep it
              </button>
              <button
                className="projects-primary"
                disabled={!reason.trim() || busy}
                onClick={async () => {
                  setBusy(true);
                  setActionError("");
                  try {
                    await api(`entries/${voiding.id}/void`, "POST", { reason });
                    setVoiding(undefined);
                    setReason("");
                    setNotice("Entry cancelled. It stays in the history, crossed out.");
                    refresh();
                  } catch (e) {
                    setActionError(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Cancelling…" : "Cancel entry"}
              </button>
            </Footer>
          </div>
        </SalesDialog>
      )}
    </section>
  );
}

export function StatementTable({
  lines,
  showAccount = false,
  labels = { debit: "Debit", credit: "Credit" },
}: {
  /** Column names for the two sides, e.g. "Money in" / "Money out" for a cash or bank account. */
  labels?: { debit: string; credit: string };
  lines: {
    id: string;
    voucherId: string;
    date: string;
    narration: string;
    memo?: string;
    accountName?: string;
    debit: number;
    credit: number;
    balance?: number;
  }[];
  showAccount?: boolean;
}) {
  const rows = lines.reduce<((typeof lines)[number] & { running: number })[]>((list, l) => {
    const previous = list.length ? list[list.length - 1].running : 0;
    return [...list, { ...l, running: l.balance ?? previous + l.debit - l.credit }];
  }, []);
  return (
    <div className="money-table-scroll">
      <table className="money-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Entry no.</th>
            <th>Details</th>
            {showAccount && <th>Account</th>}
            <th className="num">{labels.debit}</th>
            <th className="num">{labels.credit}</th>
            <th className="num">Balance</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={showAccount ? 7 : 6}>No transactions yet.</td>
            </tr>
          )}
          {rows.map((l) => (
            <tr key={l.id}>
              <td>{formatDate(l.date)}</td>
              <td>{l.voucherId}</td>
              <td>
                {l.narration}
                {l.memo && l.memo !== l.narration ? <small> · {l.memo}</small> : null}
              </td>
              {showAccount && <td>{l.accountName}</td>}
              <td className="num">{whole(l.debit)}</td>
              <td className="num">{whole(l.credit)}</td>
              <td className="num">{whole(l.running)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
