import { Wallet } from "lucide-react";
import { useState } from "react";
import { type EntryKind, type MoneyAccount, type Role } from "@baloch/shared";
import { api } from "@/data/api";
import { SalesDialog, friendlyError } from "@/features/projects/Sales";
import {
  EntryForm,
  EntryList,
  PageHeader,
  SectionTabs,
  Stat,
  Text,
  pkr,
  useApi,
  type EntryOptions,
} from "./MoneyUI";

type Summary = {
  spending: { category: string; amount: number }[];
  income: { category: string; amount: number }[];
  udhaar: { id: string; name: string; given: number; taken: number }[];
};
const monthStart = () => new Date().toLocaleDateString("en-CA").slice(0, 8) + "01";

function AddPerson({ close, saved }: { close: () => void; saved: () => void }) {
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [notes, setNotes] = useState(""),
    [error, setError] = useState("");
  return (
    <SalesDialog title="Add person" close={close}>
      <form
        className="money-form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("parties", "POST", { name, phone, address: "", notes, type: "person" });
            saved();
            close();
          } catch (err) {
            setError(friendlyError(err));
          }
        }}
      >
        <Text label="Name" value={name} onChange={setName} />
        <Text label="Phone" value={phone} onChange={setPhone} />
        <Text label="Notes" value={notes} onChange={setNotes} />
        {error && <p role="alert">{error}</p>}
        <button className="projects-primary" disabled={!name.trim()}>
          Save person
        </button>
      </form>
    </SalesDialog>
  );
}

function EntryTab({
  kind,
  title,
  hint,
  options,
  onSaved,
  revision,
}: {
  kind: EntryKind;
  title: string;
  hint: string;
  options: EntryOptions;
  onSaved: () => void;
  revision: number;
}) {
  const [notice, setNotice] = useState("");
  return (
    <>
      <div className="money-card">
        <h2>{title}</h2>
        <p className="money-hint">{hint}</p>
        {notice && <p role="status">{notice}</p>}
        <EntryForm
          kind={kind}
          options={options}
          onSaved={(m) => {
            setNotice(m);
            onSaved();
          }}
        />
      </div>
      <EntryList
        book="personal"
        kinds={[kind]}
        options={options}
        revision={revision}
        canWrite
        title={`All ${title.toLowerCase()}`}
      />
    </>
  );
}

export function Personal({
  role,
  tab,
}: {
  role: Role;
  tab: "expenses" | "deposits" | "udhaar" | "summary";
}) {
  const [revision, setRevision] = useState(0),
    [addingPerson, setAddingPerson] = useState(false),
    [from, setFrom] = useState(monthStart()),
    [to, setTo] = useState("");
  const options = useApi<EntryOptions>(`entry-options?r=${revision}`);
  const accounts = useApi<MoneyAccount[]>(`money-accounts?book=personal&r=${revision}`);
  const summary = useApi<Summary>(
    `reports/personal?r=${revision}` +
      (tab === "summary" ? `${from ? "&from=" + from : ""}${to ? "&to=" + to : ""}` : ""),
  );
  const bump = () => setRevision((n) => n + 1);
  if (role !== "admin") return <p role="alert">Only the administrator can see personal records.</p>;
  const personalOptions = options.data && {
    ...options.data,
    parties:
      tab === "udhaar"
        ? options.data.parties.filter((p) => p.type === "person")
        : options.data.parties,
  };
  const money = (accounts.data ?? []).filter((a) => a.isActive);
  const owedToMe = (summary.data?.udhaar ?? []).reduce((s, p) => s + p.given, 0);
  const iOwe = (summary.data?.udhaar ?? []).reduce((s, p) => s + p.taken, 0);
  const spent = (summary.data?.spending ?? []).reduce((s, p) => s + p.amount, 0);
  const earned = (summary.data?.income ?? []).reduce((s, p) => s + p.amount, 0);
  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="PERSONAL BOOK"
        icon={<Wallet size={16} />}
        art="personal"
        title="Personal"
        description="The builder's own money, kept in a separate book. It never appears in company profit or the balance sheet."
      />
      <SectionTabs to="/personal" />
      <div className="money-stats">
        <Stat label="Personal cash & bank" value={pkr(money.reduce((s, a) => s + a.balance, 0))} />
        <Stat label="Udhaar to receive" value={pkr(owedToMe)} tone={owedToMe ? "good" : ""} />
        <Stat label="Udhaar to repay" value={pkr(iOwe)} tone={iOwe ? "bad" : ""} />
      </div>
      {!personalOptions ? (
        <p role={options.error ? "alert" : "status"}>{options.error || "Loading…"}</p>
      ) : tab === "expenses" ? (
        <EntryTab
          kind="personal_expense"
          title="Personal expenses"
          hint="Paid from a personal account, or from a business account (recorded as the owner's drawing)."
          options={personalOptions}
          onSaved={bump}
          revision={revision}
        />
      ) : tab === "deposits" ? (
        <EntryTab
          kind="personal_deposit"
          title="Personal deposits"
          hint="Income or savings put into a personal cash or bank account. To move money from the business, use Bank Accounts → Transfers."
          options={personalOptions}
          onSaved={bump}
          revision={revision}
        />
      ) : tab === "udhaar" ? (
        <>
          <section className="money-section">
            <div className="money-section-head">
              <h2>Udhaar by person</h2>
              <button onClick={() => setAddingPerson(true)}>Add person</button>
            </div>
            <div className="money-table-scroll">
              <table className="money-table">
                <thead>
                  <tr>
                    <th>Person</th>
                    <th className="num">They owe me</th>
                    <th className="num">I owe them</th>
                  </tr>
                </thead>
                <tbody>
                  {(summary.data?.udhaar ?? []).length === 0 && (
                    <tr>
                      <td colSpan={3}>No Udhaar recorded yet.</td>
                    </tr>
                  )}
                  {(summary.data?.udhaar ?? []).map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td className="num">{pkr(p.given)}</td>
                      <td className="num">{pkr(p.taken)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <EntryTab
            kind="udhaar"
            title="Udhaar"
            hint="Money lent to or borrowed from people, and its return. Add the person first if they are new."
            options={personalOptions}
            onSaved={bump}
            revision={revision}
          />
        </>
      ) : (
        <>
          <div className="money-filters">
            <Text label="From" type="date" value={from} onChange={setFrom} />
            <Text label="To" type="date" value={to} onChange={setTo} />
          </div>
          <div className="money-stats">
            <Stat label="Spent in period" value={pkr(spent)} />
            <Stat label="Income in period" value={pkr(earned)} />
            <Stat
              label="Net"
              value={pkr(earned - spent)}
              tone={earned - spent < 0 ? "bad" : "good"}
            />
          </div>
          <div className="money-report">
            {[
              ["Accounts", money.map((a) => ({ category: a.name, amount: a.balance }))],
              ["Spending by category", summary.data?.spending ?? []],
              ["Income by category", summary.data?.income ?? []],
            ].map(([title, rows]) => (
              <section key={title as string} className="money-section">
                <h3>{title as string}</h3>
                <div className="money-table-scroll">
                  <table className="money-table">
                    <tbody>
                      {(rows as { category: string; amount: number }[]).map((r) => (
                        <tr key={r.category}>
                          <td>{r.category}</td>
                          <td className="num">{pkr(r.amount)}</td>
                        </tr>
                      ))}
                      {(rows as unknown[]).length === 0 && (
                        <tr>
                          <td>Nothing recorded.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
          <EntryList
            book="personal"
            revision={revision}
            canWrite
            title="All personal entries"
            options={personalOptions}
          />
        </>
      )}
      {addingPerson && <AddPerson close={() => setAddingPerson(false)} saved={bump} />}
    </section>
  );
}
