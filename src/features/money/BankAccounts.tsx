import { Landmark } from "lucide-react";
import { useState } from "react";
import { can, type Book, type MoneyAccount, type Role } from "@baloch/shared";
import { api } from "@/data/api";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { MoneyInput, SalesDialog, friendlyError } from "@/features/projects/Sales";
import {
  EntryForm,
  EntryList,
  PageHeader,
  SectionTabs,
  Select,
  Stat,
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
  return (
    <SalesDialog title={account ? `Edit ${account.name}` : "Add account"} close={close} money>
      <form
        className="money-form"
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
        <div className="sales-fields">
          {!account && (
            <Select label="Type" value={kind} onChange={(v) => setKind(v as "cash" | "bank")}>
              <option value="bank">Bank account</option>
              <option value="cash">Cash in hand</option>
            </Select>
          )}
          <Text label="Account name" value={name} onChange={setName} />
          {kind === "bank" && (
            <>
              <Text label="Bank" value={bankName} onChange={setBankName} />
              <Text label="Account title" value={accountTitle} onChange={setTitle} />
              <Text label="Account number / IBAN" value={accountNumber} onChange={setNumber} />
            </>
          )}
          <Text label="Notes" value={notes} onChange={setNotes} />
          {!account && (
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
            </>
          )}
          {account && !account.isSystem && (
            <label>
              <span>
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setActive(e.target.checked)}
                />{" "}
                Account is open
              </span>
              <small>Close an account only after its balance is zero.</small>
            </label>
          )}
        </div>
        {error && (
          <p role="alert" className="money-error">
            {error}
          </p>
        )}
        <button className="projects-primary" disabled={busy || !name.trim()}>
          {account ? "Save account" : "Add account"}
        </button>
      </form>
    </SalesDialog>
  );
}

function AccountsTab({ book, write }: { book: Book; write: boolean }) {
  const { data, error, refresh } = useApi<MoneyAccount[]>(`money-accounts?book=${book}`);
  const [adding, setAdding] = useState(false),
    [editing, setEditing] = useState<MoneyAccount>(),
    [statement, setStatement] = useState<string>();
  const detail = useApi<Statement>(statement ? `money-accounts/${statement}/statement` : null);
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading accounts…"}</p>;
  const open = data.filter((a) => a.isActive);
  const total = (kind: string) =>
    open.filter((a) => a.kind === kind).reduce((s, a) => s + a.balance, 0);
  const columns: GridColumn<MoneyAccount & { id: string }>[] = [
    {
      key: "name",
      label: "Account",
      value: (a) => a.name,
      render: (a) => <button onClick={() => setStatement(a.code)}>{a.name}</button>,
    },
    { key: "kind", label: "Type", value: (a) => (a.kind === "cash" ? "Cash" : "Bank") },
    { key: "bank", label: "Bank", value: (a) => a.bankName },
    { key: "number", label: "Account no", value: (a) => a.accountNumber },
    { key: "status", label: "Status", value: (a) => (a.isActive ? "Open" : "Closed") },
    { key: "balance", label: "Balance", value: (a) => a.balance, numeric: true, total: true },
    {
      key: "actions",
      label: "Actions",
      value: () => "",
      render: (a) => (
        <span className="money-row-actions">
          <button onClick={() => setStatement(a.code)}>Statement</button>
          {write && <button onClick={() => setEditing(a)}>Edit</button>}
        </span>
      ),
    },
  ];
  return (
    <>
      <div className="money-stats">
        <Stat label="Total in banks" value={pkr(total("bank"))} />
        <Stat label="Cash in hand" value={pkr(total("cash"))} />
        <Stat label="Total money" value={pkr(total("bank") + total("cash"))} />
        <Stat label="Open accounts" value={open.length} />
      </div>
      <div className="money-section-head">
        <h2>{book === "company" ? "Business accounts" : "Personal accounts"}</h2>
        {write && (
          <button className="projects-primary" onClick={() => setAdding(true)}>
            Add account
          </button>
        )}
      </div>
      <DataGrid
        name={`Money accounts ${book}`}
        columns={columns}
        rows={data.map((a) => ({ ...a, id: a.code }))}
      />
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
      {statement && (
        <SalesDialog
          title={detail.data ? `${detail.data.account.name} statement` : "Statement"}
          close={() => setStatement(undefined)}
        >
          {detail.data ? (
            <StatementTable lines={detail.data.lines} />
          ) : (
            <p role={detail.error ? "alert" : "status"}>{detail.error || "Loading…"}</p>
          )}
        </SalesDialog>
      )}
    </>
  );
}

function TransfersTab({ role }: { role: Role }) {
  const options = useApi<EntryOptions>("entry-options");
  const [revision, setRevision] = useState(0),
    [notice, setNotice] = useState("");
  const write = can(role, "postEntries");
  return (
    <>
      {write && (
        <div className="money-card">
          <h2>New transfer</h2>
          <p className="money-hint">
            Moving money from a business account to a personal one is recorded as the owner's
            drawing; the other way round it is recorded as owner capital.
          </p>
          {notice && <p role="status">{notice}</p>}
          {options.data && (
            <EntryForm
              kind="transfer"
              options={options.data}
              onSaved={(m) => {
                setNotice(m);
                setRevision((n) => n + 1);
              }}
            />
          )}
        </div>
      )}
      <EntryList
        book="company"
        kinds={["transfer"]}
        options={options.data}
        revision={revision}
        canWrite={write}
        title="Business transfers"
      />
      {can(role, "personal") && (
        <EntryList
          book="personal"
          kinds={["transfer"]}
          options={options.data}
          revision={revision}
          canWrite={write}
          title="Transfers involving personal accounts"
        />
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
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="MONEY"
        icon={<Landmark size={16} />}
        art="money"
        title="Bank Accounts"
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
