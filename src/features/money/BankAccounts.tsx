import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  CircleSlash,
  FileText,
  Landmark,
  Layers,
  Pencil,
  Plus,
  Undo2,
  User,
  Wallet,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { can, type Book, type GeneralEntry, type MoneyAccount, type Role } from "@baloch/shared";
import { toneStyle } from "@/lib/tone";
import { Tile } from "@/features/projects/PartnerCards";
import { SearchBox, StatusPills, ViewSwitch } from "./Lands";
import "./bank-look.css";
import { api } from "@/data/api";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { MoneyInput, SalesDialog, friendlyError } from "@/features/projects/Sales";
import {
  EntryForm,
  EntryList,
  PageHeader,
  SectionTabs,
  StatementTable,
  Text,
  pkr,
  today,
  useApi,
  type EntryOptions,
} from "./MoneyUI";

type Statement = {
  account: { code: string; name: string };
  lines: {
    id: string;
    voucherId: string;
    date: string;
    narration: string;
    memo: string;
    debit: number;
    credit: number;
    balance: number;
  }[];
};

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

function AccountDialog({
  book,
  account,
  close,
  saved,
}: {
  book: Book;
  account?: MoneyAccount;
  close: () => void;
  saved: () => void;
}) {
  const [kind, setKind] = useState<"cash" | "bank">(account?.kind ?? "bank"),
    [name, setName] = useState(account?.name ?? ""),
    [bankName, setBankName] = useState(account?.bankName ?? ""),
    [accountTitle, setTitle] = useState(account?.accountTitle ?? ""),
    [accountNumber, setNumber] = useState(account?.accountNumber ?? ""),
    [notes, setNotes] = useState(account?.notes ?? ""),
    [isActive, setActive] = useState(account?.isActive ?? true),
    [openingBalance, setOpening] = useState(0),
    [openingDate, setOpeningDate] = useState(today()),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const tone = kind === "bank" ? "sky" : "emerald";
  return (
    <SalesDialog
      title={account ? `Edit ${account.name}` : "Add account"}
      close={close}
      icon={kind === "bank" ? <Landmark size={18} /> : <Wallet size={18} />}
      subtitle={
        account
          ? "Change the name or bank details. The balance comes from your entries."
          : `A new ${book === "company" ? "business" : "personal"} bank account or cash box.`
      }
      tone={tone}
      size="medium"
    >
      <form
        className="money-form ae-form bk-form"
        style={toneStyle(tone)}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const details = { name, bankName, accountTitle, accountNumber, notes };
            if (account)
              await api(`money-accounts/${account.code}`, "PUT", { ...details, isActive });
            else
              await api("money-accounts", "POST", {
                ...details,
                book,
                kind,
                openingBalance,
                openingDate,
              });
            saved();
            close();
          } catch (err) {
            setError(friendlyError(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        {!account && (
          <div className="bk-types" role="group" aria-label="Type">
            {(
              [
                ["bank", "Bank account", "Money kept in a bank", Landmark, "sky"],
                ["cash", "Cash in hand", "Notes kept in the office or safe", Wallet, "emerald"],
              ] as const
            ).map(([value, label, hint, Icon, t]) => (
              <button
                key={value}
                type="button"
                aria-pressed={kind === value}
                style={toneStyle(t)}
                onClick={() => setKind(value)}
              >
                <span className="ae-kind-icon" aria-hidden>
                  <Icon size={18} />
                </span>
                <span>
                  <b>{label}</b>
                  <small>{hint}</small>
                </span>
              </button>
            ))}
          </div>
        )}
        {step(
          1,
          "Name and details",
          kind === "bank"
            ? "Bank details help you match this account with your bank statement."
            : "Give the cash box a name you will recognise, like Office cash.",
          <>
            <Text label="Account name" value={name} onChange={setName} />
            {kind === "bank" && (
              <>
                <Text label="Bank" value={bankName} onChange={setBankName} />
                <Text label="Account title" value={accountTitle} onChange={setTitle} />
                <Text label="Account number / IBAN" value={accountNumber} onChange={setNumber} />
              </>
            )}
            <Text label="Notes" value={notes} onChange={setNotes} />
          </>,
        )}
        {!account &&
          step(
            2,
            "Money already in it (optional)",
            "If the account already has money today, enter it here. Leave 0 for a new account.",
            <>
              <MoneyInput
                label="Opening balance (optional)"
                value={openingBalance}
                onChange={setOpening}
              />
              {openingBalance > 0 && (
                <Text
                  label="Opening balance date"
                  type="date"
                  value={openingDate}
                  onChange={setOpeningDate}
                />
              )}
            </>,
          )}
        {account && !account.isSystem && (
          <label className="sl-toggle bk-open">
            <input
              type="checkbox"
              role="switch"
              checked={isActive}
              onChange={(e) => setActive(e.target.checked)}
            />
            <span aria-hidden />
            <span>
              <b>Account is open</b>
              <small>Close an account only after its balance is zero.</small>
            </span>
          </label>
        )}
        {error && (
          <p role="alert" className="money-error">
            {error}
          </p>
        )}
        <div className="sales-actions ae-savebar">
          <p className="ae-save-summary">
            <span>{account ? "Saving changes to" : "You are adding"}</span>
            <b>{name.trim() || (kind === "bank" ? "A bank account" : "A cash box")}</b>
            <small>{kind === "bank" ? bankName || "Bank account" : "Cash in hand"}</small>
          </p>
          <button className="projects-primary" disabled={busy || !name.trim()}>
            {account ? "Save account" : "Add account"}
          </button>
        </div>
      </form>
    </SalesDialog>
  );
}

function StatementDialog({ code, close }: { code: string; close: () => void }) {
  const detail = useApi<Statement>(`money-accounts/${code}/statement`);
  const lines = detail.data?.lines ?? [];
  const moneyIn = lines.reduce((t, l) => t + l.debit, 0),
    moneyOut = lines.reduce((t, l) => t + l.credit, 0);
  const balance = lines.length ? lines[lines.length - 1].balance : 0;
  return (
    <SalesDialog
      title={detail.data ? `${detail.data.account.name} statement` : "Statement"}
      close={close}
      icon={<FileText size={18} />}
      subtitle="Every amount that came into or went out of this account, oldest first."
      tone="sky"
    >
      {detail.data ? (
        <div className="bk-statement">
          <div className="bk-statement-boxes">
            <div style={toneStyle("emerald")}>
              <ArrowDownLeft size={16} aria-hidden />
              <span>Money in</span>
              <b>{pkr(moneyIn)}</b>
            </div>
            <div style={toneStyle("rose")}>
              <ArrowUpRight size={16} aria-hidden />
              <span>Money out</span>
              <b>{pkr(moneyOut)}</b>
            </div>
            <div style={toneStyle("indigo")}>
              <Wallet size={16} aria-hidden />
              <span>Balance now</span>
              <b>{pkr(balance)}</b>
            </div>
          </div>
          <StatementTable
            lines={detail.data.lines}
            labels={{ debit: "Money in", credit: "Money out" }}
          />
        </div>
      ) : (
        <p role={detail.error ? "alert" : "status"}>{detail.error || "Loading…"}</p>
      )}
    </SalesDialog>
  );
}

const share = (part: number, total: number) =>
  total > 0 ? Math.max(0, Math.min(100, Math.round((part / total) * 100))) : 0;

function AccountsTab({ book, write }: { book: Book; write: boolean }) {
  const { data, error, refresh } = useApi<MoneyAccount[]>(`money-accounts?book=${book}`);
  const [adding, setAdding] = useState(false),
    [editing, setEditing] = useState<MoneyAccount>(),
    [statement, setStatement] = useState<string>(),
    [filter, setFilter] = useState(""),
    [text, setText] = useState(""),
    [view, setViewState] = useState<"cards" | "table">(() =>
      localStorage.getItem("bb-bank-view") === "table" ? "table" : "cards",
    );
  const setView = (v: "cards" | "table") => {
    localStorage.setItem("bb-bank-view", v);
    setViewState(v);
  };
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading accounts…"}</p>;
  const open = data.filter((a) => a.isActive);
  const total = (kind: string) =>
    open.filter((a) => a.kind === kind).reduce((s, a) => s + a.balance, 0);
  const all = total("bank") + total("cash");
  const business = book === "company";
  const q = text.trim().toLowerCase();
  const rows = data.filter(
    (a) =>
      (!filter || (filter === "closed" ? !a.isActive : a.isActive && a.kind === filter)) &&
      (!q ||
        [a.name, a.bankName, a.accountTitle, a.accountNumber, a.notes]
          .join(" ")
          .toLowerCase()
          .includes(q)),
  );
  const columns: GridColumn<MoneyAccount & { id: string }>[] = [
    {
      key: "name",
      label: "Account",
      width: 200,
      value: (a) => a.name,
      render: (a) => <button onClick={() => setStatement(a.code)}>{a.name}</button>,
    },
    {
      key: "kind",
      label: "Type",
      width: 110,
      value: (a) => (a.kind === "cash" ? "Cash" : "Bank"),
      render: (a) => (
        <span className="ae-kind" style={toneStyle(a.kind === "cash" ? "emerald" : "sky")}>
          {a.kind === "cash" ? "Cash" : "Bank"}
        </span>
      ),
    },
    { key: "bank", label: "Bank", width: 150, value: (a) => a.bankName },
    { key: "number", label: "Account no", width: 170, value: (a) => a.accountNumber },
    {
      key: "status",
      label: "Status",
      width: 100,
      value: (a) => (a.isActive ? "Open" : "Closed"),
    },
    {
      key: "balance",
      label: "Balance",
      width: 150,
      value: (a) => a.balance,
      numeric: true,
      total: true,
    },
    {
      key: "actions",
      label: "Actions",
      width: 170,
      value: () => "",
      render: (a) => (
        <span className="money-row-actions">
          <button onClick={() => setStatement(a.code)}>Statement</button>
          {write && <button onClick={() => setEditing(a)}>Edit</button>}
        </span>
      ),
    },
  ];
  const count = (f: (a: MoneyAccount) => boolean) => data.filter(f).length;
  return (
    <>
      <div className="pt-summary">
        <Tile
          tone="sky"
          icon={<Landmark size={17} />}
          label="Total in banks"
          value={total("bank")}
          hint={`${count((a) => a.isActive && a.kind === "bank")} open bank accounts`}
        />
        <Tile
          tone="emerald"
          icon={<Wallet size={17} />}
          label="Cash in hand"
          value={total("cash")}
          hint="Notes kept in the office or safe"
        />
        <Tile
          tone="indigo"
          icon={<Layers size={17} />}
          label="Total money"
          value={all}
          hint="Banks and cash together, today"
        >
          {all > 0 && (
            <span className="bk-split" aria-hidden>
              <span style={{ width: `${share(total("bank"), all)}%` }} />
            </span>
          )}
        </Tile>
        <Tile
          tone="amber"
          icon={<CheckCircle2 size={17} />}
          label="Open accounts"
          value={String(open.length)}
          hint={`${count((a) => !a.isActive)} closed`}
        />
      </div>
      <section className="pt-panel lb-panel" style={toneStyle(business ? "cyan" : "pink")}>
        <div className="pt-panel-head">
          <span className="pt-icon">{business ? <Briefcase size={18} /> : <User size={18} />}</span>
          <div>
            <h3>{business ? "Business accounts" : "Personal accounts"}</h3>
            <p>
              {business
                ? "Where the business keeps its money. Open one to see every amount in and out."
                : "Your own money, kept apart from the business books."}
            </p>
          </div>
          <ViewSwitch view={view} setView={setView} label="Show accounts as" />
          {write && (
            <button className="projects-primary" onClick={() => setAdding(true)}>
              <Plus size={15} /> Add account
            </button>
          )}
        </div>
        <StatusPills
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            {
              value: "",
              label: "All accounts",
              count: data.length,
              tone: "slate",
              icon: <Layers size={14} />,
            },
            {
              value: "bank",
              label: "Banks",
              count: count((a) => a.isActive && a.kind === "bank"),
              tone: "sky",
              icon: <Landmark size={14} />,
            },
            {
              value: "cash",
              label: "Cash",
              count: count((a) => a.isActive && a.kind === "cash"),
              tone: "emerald",
              icon: <Wallet size={14} />,
            },
            {
              value: "closed",
              label: "Closed",
              count: count((a) => !a.isActive),
              tone: "rose",
              icon: <CircleSlash size={14} />,
            },
          ]}
        />
        <div className="sl-filterbar">
          <SearchBox value={text} onChange={setText} placeholder="Search name, bank or number…" />
          <span className="sl-filter-count">
            Showing <b>{rows.length}</b> of {data.length}
          </span>
          {(filter || text) && (
            <button
              type="button"
              className="sl-clear"
              onClick={() => {
                setFilter("");
                setText("");
              }}
            >
              <Undo2 size={14} /> Clear filters
            </button>
          )}
        </div>
        {!rows.length ? (
          <p className="pt-empty-line">
            {data.length ? "No accounts match these filters." : "No accounts yet."}
          </p>
        ) : view === "table" ? (
          <DataGrid
            name={`Money accounts ${book}`}
            columns={columns}
            rows={rows.map((a) => ({ ...a, id: a.code }))}
          />
        ) : (
          <div className="lb-cards">
            {rows.map((a) => {
              const bank = a.kind === "bank";
              return (
                <article
                  key={a.code}
                  className={"lb-card bk-card" + (a.isActive ? "" : " is-closed")}
                  style={toneStyle(!a.isActive ? "slate" : bank ? "sky" : "emerald")}
                >
                  <header>
                    <span className="pt-icon">
                      {bank ? <Landmark size={18} /> : <Wallet size={18} />}
                    </span>
                    <div className="lb-card-title">
                      <h4>{a.name}</h4>
                      <small>{bank ? a.bankName || "Bank account" : "Cash in hand"}</small>
                    </div>
                    <span className="sl-chip">
                      <i />
                      {a.isActive ? "Open" : "Closed"}
                    </span>
                  </header>
                  <div className="bk-balance">
                    <span>Balance today</span>
                    <strong className={a.balance < 0 ? "is-negative" : ""}>{pkr(a.balance)}</strong>
                    {a.isActive && all > 0 && (
                      <>
                        <span className="pt-meter" aria-hidden>
                          <span style={{ width: `${share(a.balance, all)}%` }} />
                        </span>
                        <small>{share(a.balance, all)}% of all your money</small>
                      </>
                    )}
                  </div>
                  {bank && (
                    <dl className="lb-facts">
                      <div>
                        <dt>Account title</dt>
                        <dd>{a.accountTitle || "—"}</dd>
                      </div>
                      <div>
                        <dt>Account no / IBAN</dt>
                        <dd title={a.accountNumber}>{a.accountNumber || "—"}</dd>
                      </div>
                    </dl>
                  )}
                  {a.notes && <p className="lb-seller">{a.notes}</p>}
                  <div className="lb-actions">
                    <button
                      type="button"
                      className="lb-btn is-main"
                      onClick={() => setStatement(a.code)}
                    >
                      <FileText size={14} /> Statement
                    </button>
                    {write && (
                      <button type="button" className="lb-btn" onClick={() => setEditing(a)}>
                        <Pencil size={14} /> Edit
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      {(adding || editing) && (
        <AccountDialog
          book={book}
          account={editing}
          close={() => {
            setAdding(false);
            setEditing(undefined);
          }}
          saved={refresh}
        />
      )}
      {statement && <StatementDialog code={statement} close={() => setStatement(undefined)} />}
    </>
  );
}

const thisMonth = () => today().slice(0, 7);

function TransfersTab({ role }: { role: Role }) {
  const options = useApi<EntryOptions>("entry-options");
  const [revision, setRevision] = useState(0),
    [notice, setNotice] = useState("");
  const write = can(role, "postEntries");
  const personal = can(role, "personal");
  const company = useApi<GeneralEntry[]>(`entries?book=company&r=${revision}`);
  const own = useApi<GeneralEntry[]>(personal ? `entries?book=personal&r=${revision}` : null);
  const month = thisMonth();
  const moves = (list?: GeneralEntry[]) =>
    (list ?? []).filter(
      (e) => e.kind === "transfer" && e.status === "posted" && e.date.startsWith(month),
    );
  const companyMoves = moves(company.data),
    personalMoves = moves(own.data);
  const sum = (list: GeneralEntry[]) => list.reduce((t, e) => t + e.amount, 0);
  return (
    <>
      <div className="pt-summary bk-summary-3">
        <Tile
          tone="sky"
          icon={<ArrowLeftRight size={17} />}
          label="Moves this month"
          value={String(companyMoves.length + personalMoves.length)}
          hint="Not counting cancelled ones"
        />
        <Tile
          tone="cyan"
          icon={<Briefcase size={17} />}
          label="Moved inside the business"
          value={sum(companyMoves)}
          hint="This month, between business accounts"
        />
        {personal && (
          <Tile
            tone="pink"
            icon={<User size={17} />}
            label="Moved with personal accounts"
            value={sum(personalMoves)}
            hint="This month, to or from your own money"
          />
        )}
      </div>
      {write && (
        <div className="ae-layout">
          <aside className="pt-panel ae-picker bk-rules">
            <div className="ae-picker-head">
              <b>How a move is counted</b>
              <small>It depends on which accounts you pick.</small>
            </div>
            {(
              [
                [
                  Briefcase,
                  "Business to business",
                  "Only moves. Your total business money stays the same.",
                  "cyan",
                ],
                [
                  ArrowUpRight,
                  "Business to personal",
                  "Counted as money you took out of the business for yourself.",
                  "rose",
                ],
                [
                  ArrowDownLeft,
                  "Personal to business",
                  "Counted as money you put into the business.",
                  "emerald",
                ],
              ] as const
            ).map(([Icon, title, hint, t]) => (
              <div key={title} className="bk-rule" style={toneStyle(t)}>
                <span className="ae-kind-icon" aria-hidden>
                  <Icon size={18} />
                </span>
                <span className="ae-kind-text">
                  <b>{title}</b>
                  <small>{hint}</small>
                </span>
              </div>
            ))}
          </aside>
          <div className="pt-panel ae-form-panel" style={toneStyle("sky")}>
            <div className="ae-form-head">
              <span className="ae-form-icon" aria-hidden>
                <ArrowLeftRight size={22} />
              </span>
              <div>
                <h2>New transfer</h2>
                <p className="money-hint">
                  Move money between your cash and bank accounts, for example cash deposited in the
                  bank.
                </p>
              </div>
            </div>
            <div className="ae-flow" aria-label="What this entry does">
              <span className="ae-flow-side">
                <Landmark size={15} aria-hidden /> From account
              </span>
              <ArrowRight size={16} className="ae-flow-arrow" aria-hidden />
              <span className="ae-flow-side">
                <Wallet size={15} aria-hidden /> To account
              </span>
              <small>The first account goes down and the second goes up by the same amount.</small>
            </div>
            {notice && (
              <p role="status" className="ae-notice">
                <CheckCircle2 size={16} aria-hidden /> {notice}
              </p>
            )}
            {options.data ? (
              <EntryForm
                kind="transfer"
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
      <div className="pt-panel ae-list" style={toneStyle("cyan")}>
        <EntryList
          book="company"
          kinds={["transfer"]}
          options={options.data}
          revision={revision}
          canWrite={write}
          title="Business transfers"
        />
      </div>
      {personal && (
        <div className="pt-panel ae-list" style={toneStyle("pink")}>
          <EntryList
            book="personal"
            kinds={["transfer"]}
            options={options.data}
            revision={revision}
            canWrite={write}
            title="Transfers involving personal accounts"
          />
        </div>
      )}
    </>
  );
}

export function BankAccounts({
  role,
  tab,
}: {
  role: Role;
  tab: "builder" | "personal" | "transfers";
}) {
  const write = can(role, "postEntries");
  return (
    <section className="builder-projects money-page lb-page ae-page bk-page">
      <PageHeader
        eyebrow="MONEY"
        icon={<Landmark size={16} />}
        art="money"
        title="Bank & Cash"
        description="Your business and personal bank and cash accounts, with today's balances."
      />
      <SectionTabs to="/bank" />
      {tab === "builder" && <AccountsTab key="company" book="company" write={write} />}
      {tab === "personal" &&
        (can(role, "personal") ? (
          <AccountsTab key="personal" book="personal" write={write} />
        ) : (
          <p role="alert">Only the administrator can see personal accounts.</p>
        ))}
      {tab === "transfers" && <TransfersTab role={role} />}
    </section>
  );
}
