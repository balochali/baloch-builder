import { createPortal } from "react-dom";
import { formatPKR } from "./feasibilityFormat";
import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Building2,
  CalendarDays,
  Check,
  CircleDollarSign,
  ClipboardList,
  FileText,
  HandCoins,
  KeyRound,
  Layers,
  LayoutGrid,
  ListOrdered,
  Pencil,
  Printer,
  ReceiptText,
  Ruler,
  Table2,
  Undo2,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  agreementStatus,
  receiptNumber,
  saleUnitNumbers,
  generateInstallments,
  amountInWords,
  type Installment,
  type SaleAgreement,
  type SalePayment,
  type SaleUnit,
  type SalesSheet,
} from "@baloch/shared";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { api } from "@/data/api";
import { DataGrid, whole, type GridColumn } from "@/components/grid/DataGrid";
import { toneStyle, type Tone } from "@/lib/tone";
import { formatDate } from "@/lib/dates";
import "./sales.css";
import {
  CustomerCards,
  FloorGrid,
  GeneratePreview,
  OverdueList,
  SalesEmpty,
  SalesShortcuts,
  SalesSummary,
  StatusFilter,
  UnitCards,
  statusTones,
  type CustomerRow,
} from "./SalesCards";
const today = () => new Date().toLocaleDateString("en-CA");
export const friendlyError = (error: unknown) => {
  const s = error instanceof Error ? error.message : String(error);
  return /constraint|duplicate key|invalid input|Expected |Required|^\[/.test(s)
    ? "Some details are missing, invalid, or have changed. Check the form and refresh before trying again."
    : s.replace(/^Error: /, "");
};
export function MoneyInput({
  value,
  onChange,
  label,
  hint,
  big = false,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  hint?: ReactNode;
  big?: boolean;
}) {
  return (
    <label className={big ? "sl-big-money" : undefined}>
      {label}
      <input
        inputMode="numeric"
        value={value ? whole(value) : ""}
        onChange={(e) => {
          const s = e.target.value.replace(/,/g, "");
          if (/^\d*$/.test(s) && Number.isSafeInteger(Number(s))) onChange(Number(s));
        }}
      />
      {hint && <small className="sl-field-hint">{hint}</small>}
    </label>
  );
}
export function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
type CompanyAccount = { code: string; name: string; kind: "bank" | "cash"; isActive: boolean };
/** Main Bank and Cash, plus any other business cash or bank account. */
export function DepositSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [accounts, setAccounts] = useState<CompanyAccount[]>([]);
  useEffect(() => {
    let live = true;
    api<CompanyAccount[]>("money-accounts?book=company")
      .then((rows) => {
        if (live) setAccounts(rows.filter((a) => a.isActive && !["1000", "1010"].includes(a.code)));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="bank">Bank</option>
        <option value="cash">Cash</option>
        {accounts.map((a) => (
          <option key={a.code} value={a.code}>
            {a.name} ({a.kind})
          </option>
        ))}
      </select>
    </label>
  );
}
/** Turns a DepositSelect value into the API fields. */
export const depositFields = (value: string, field: "deposit" | "refund") =>
  /^\d{4}$/.test(value)
    ? field === "deposit"
      ? { deposited_to: "bank", deposit_account: value }
      : { refund_paid_from: "bank", refund_account: value }
    : field === "deposit"
      ? { deposited_to: value }
      : { refund_paid_from: value };
const pct = (part: number, total: number) =>
  total > 0 ? Math.max(0, Math.min(100, Math.round((part / total) * 100))) : 0;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

export function SalesDialog({
  title,
  close,
  children,
  money = false,
  icon,
  subtitle,
  tone = "indigo",
  size,
  className,
}: {
  /** Extra class names for the dialog box. */
  className?: string;
  money?: boolean;
  title: string;
  close: () => void;
  children: ReactNode;
  /** Optional icon shown in a coloured box beside the title. */
  icon?: ReactNode;
  /** Optional one-line explanation under the title. */
  subtitle?: string;
  tone?: Tone;
  size?: "small" | "medium";
}) {
  const description =
    subtitle ??
    (money ? "Amounts are in whole Pakistani rupees. Your saved history stays recorded." : "");
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) close();
      }}
    >
      <DialogContent
        className={`sales-dialog sl-dialog ${size ? "is-" + size : ""} ${className ?? ""}`}
        style={toneStyle(tone)}
      >
        <header className="sl-dialog-head">
          {icon && <span className="pt-icon">{icon}</span>}
          <div>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className={description ? undefined : "sr-only"}>
              {description || title}
            </DialogDescription>
          </div>
        </header>
        {children}
      </DialogContent>
    </Dialog>
  );
}
/** A titled group of fields inside a dialog. */
export function Section({
  n,
  title,
  hint,
  children,
}: {
  n?: number;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="sl-section">
      <h4>
        {n !== undefined && <b>{n}</b>}
        {title}
      </h4>
      {hint && <p className="sl-section-hint">{hint}</p>}
      {children}
    </section>
  );
}
/** Buttons pinned to the bottom of a dialog, with the reason a save is blocked. */
export function Footer({ reason, children }: { reason?: ReactNode; children: ReactNode }) {
  return (
    <footer className="sl-dialog-foot">
      <span className="sl-foot-reason">{reason}</span>
      <div>{children}</div>
    </footer>
  );
}
export function AddCustomer({
  close,
  done,
}: {
  close: () => void;
  done: (c: { id: string; name: string; phone: string }) => void;
}) {
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [cnic, setCnic] = useState(""),
    [address, setAddress] = useState(""),
    [second, setSecond] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <SalesDialog
      title="Add customer"
      subtitle="A buyer you can sell flats, shops or land to."
      icon={<UserPlus size={18} />}
      tone="sky"
      size="medium"
      close={close}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            done(
              await api("parties", "POST", {
                name,
                phone,
                cnic,
                address,
                second_contact: second,
                type: "client",
                notes: "",
              }),
            );
            close();
          } catch (e) {
            setError(friendlyError(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Section title="Who is buying">
          <div className="sales-fields">
            <Field label="Customer name" value={name} onChange={setName} placeholder="Full name" />
            <Field label="Phone" value={phone} onChange={setPhone} placeholder="03xx-xxxxxxx" />
          </div>
        </Section>
        <Section title="More details" hint="Optional. Useful on agreements and receipts.">
          <div className="sales-fields">
            <Field
              label="CNIC (optional)"
              value={cnic}
              onChange={setCnic}
              placeholder="xxxxx-xxxxxxx-x"
            />
            <Field label="Second contact (optional)" value={second} onChange={setSecond} />
            <div className="sl-span">
              <Field label="Address (optional)" value={address} onChange={setAddress} />
            </div>
          </div>
        </Section>
        {error && <p role="alert">{error}</p>}
        <Footer reason={!name.trim() && "Enter the customer's name to save."}>
          <button type="button" className="projects-secondary" onClick={close}>
            Cancel
          </button>
          <button className="projects-primary" disabled={!name.trim() || busy}>
            Save customer
          </button>
        </Footer>
      </form>
    </SalesDialog>
  );
}
export function ScheduleEditor({
  rows,
  onChange,
}: {
  rows: Installment[];
  onChange: (r: Installment[]) => void;
}) {
  const values = rows.map((r, i) => ({ ...r, id: r.id ?? `new-${i}` }));
  return (
    <div className="sl-schedule">
      <DataGrid
        name="Payment plan"
        rows={values}
        columns={[
          {
            key: "label",
            label: "Payment",
            value: (r) => r.label,
            editable: () => true,
            validate: (v) => v.length <= 1000,
          },
          {
            key: "due_date",
            label: "Due date (YYYY-MM-DD)",
            value: (r) => r.due_date,
            editable: () => true,
            validate: (v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))),
          },
          {
            key: "amount",
            label: "Amount",
            value: (r) => r.amount,
            numeric: true,
            total: true,
            editable: () => true,
            validate: (v) =>
              Number.isSafeInteger(Number(v.replace(/,/g, ""))) && Number(v.replace(/,/g, "")) >= 0,
          },
        ]}
        onChange={(changes) => {
          const next = rows.map((r) => ({ ...r }));
          for (const change of changes) {
            const i = values.findIndex((r) => r.id === change.id);
            if (change.key === "amount") next[i].amount = Number(change.value.replace(/,/g, ""));
            else if (change.key === "label") next[i].label = change.value;
            else next[i].due_date = change.value;
          }
          onChange(next);
        }}
      />
      <div className="sl-row-actions">
        <button
          type="button"
          className="projects-secondary"
          onClick={() =>
            onChange([
              ...rows,
              {
                seq: Math.max(0, ...rows.map((r) => r.seq)) + 1,
                label: `Instalment ${rows.length + 1}`,
                due_date: today(),
                amount: 1,
              },
            ])
          }
        >
          Add payment row
        </button>
        <button
          type="button"
          className="projects-secondary"
          disabled={!rows.length}
          onClick={() => onChange(rows.slice(0, -1))}
        >
          Remove last unpaid row
        </button>
        <span className="sl-muted">Double-click a cell, or press F2, to change it.</span>
      </div>
    </div>
  );
}
const planInfo = {
  full: {
    title: "Full payment",
    hint: "The whole price in one go",
    icon: <CircleDollarSign size={20} />,
  },
  installments: {
    title: "Instalments",
    hint: "Down payment, then equal parts on set dates",
    icon: <CalendarDays size={20} />,
  },
  custom: {
    title: "Custom plan",
    hint: "Type each payment and date yourself",
    icon: <ListOrdered size={20} />,
  },
} as const;
export function SellUnit({
  unit,
  customers,
  endpoint,
  close,
  done,
  existing,
}: {
  unit: SaleUnit;
  customers: SalesSheet["customers"];
  endpoint: string;
  close: () => void;
  done: () => void;
  existing?: SaleAgreement;
}) {
  const [step, setStep] = useState(1),
    [customer, setCustomer] = useState(existing?.customer_party_id ?? ""),
    [price, setPrice] = useState(existing?.total_price ?? unit.list_price),
    [plan, setPlan] = useState<"full" | "installments" | "custom">(existing?.plan_type ?? "full"),
    [date, setDate] = useState(existing?.agreement_date ?? today()),
    [rows, setRows] = useState<Installment[]>(
      existing?.schedule ?? [
        { seq: 1, label: "Full payment", due_date: today(), amount: unit.list_price },
      ],
    ),
    [down, setDown] = useState(20),
    [percent, setPercent] = useState(true),
    [count, setCount] = useState(10),
    [interval, setInterval] = useState(1),
    [days, setDays] = useState(false),
    [first, setFirst] = useState(today()),
    [possession, setPossession] = useState(0),
    [quick, setQuick] = useState(false),
    [people, setPeople] = useState(customers),
    [notes, setNotes] = useState(existing?.notes ?? ""),
    [second, setSecond] = useState(existing?.second_buyer_name ?? ""),
    [reference, setReference] = useState(existing?.reference ?? ""),
    [initial, setInitial] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const difference = price - rows.reduce((s, r) => s + r.amount, 0);
  const reason =
    step === 1 && !customer
      ? "Select or add a customer."
      : step === 2 && price <= 0
        ? "Enter a price greater than zero."
        : step >= 3 &&
            (difference !== 0 || rows.some((r) => r.amount <= 0 || !r.label.trim() || !r.due_date))
          ? `Total must equal price (difference: ${whole(difference)}).`
          : "";
  function generate() {
    try {
      setRows(
        generateInstallments({
          price,
          downPayment: percent ? Math.round((price * down) / 100) : down,
          count,
          firstDueDate: first,
          intervalMonths: days ? undefined : interval,
          intervalDays: days ? interval : undefined,
          possession,
        }),
      );
      setError("");
    } catch (e) {
      setError(friendlyError(e));
    }
  }
  async function save() {
    if (reason || busy) return;
    setBusy(true);
    try {
      await api<{ id: string }>(
        endpoint + "/agreements" + (existing ? "/" + existing.id : ""),
        existing ? "PUT" : "POST",
        {
          unit_id: unit.id,
          customer_party_id: customer,
          agreement_date: date,
          total_price: price,
          discount: Math.max(0, unit.list_price - price),
          plan_type: plan,
          notes,
          second_buyer_name: second,
          reference,
          schedule: rows,
          version: existing?.version,
          firstPayment:
            initial && !existing
              ? {
                  received_on: date,
                  amount: rows[0].amount,
                  method: "bank_transfer",
                  deposited_to: "bank",
                  notes: "First payment",
                }
              : undefined,
        },
      );
      done();
      close();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  const discount = Math.max(0, unit.list_price - price);
  const buyer = people.find((c) => c.id === customer);
  return (
    <SalesDialog
      money
      title={`${existing ? "Edit payment plan" : "Sell this unit"} · ${unit.unit_no}`}
      icon={existing ? <ClipboardList size={18} /> : <KeyRound size={18} />}
      tone="teal"
      close={close}
    >
      <ol className="sales-steps sl-steps">
        {["Customer", "Price", "Payment plan", "Review"].map((s, i) => (
          <li
            key={s}
            aria-current={step === i + 1 ? "step" : undefined}
            className={step > i + 1 ? "is-done" : ""}
          >
            <b>{step > i + 1 ? <Check size={13} /> : i + 1}</b>
            <span>{s}</span>
          </li>
        ))}
      </ol>
      {step === 1 && (
        <Section title="Who is buying?" hint="Pick a saved customer or add a new one.">
          <div className="sl-customer-pick">
            <label>
              Customer
              <select
                disabled={!!existing}
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
              >
                <option value="">Choose customer</option>
                {people.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {!existing && (
              <button type="button" className="projects-secondary" onClick={() => setQuick(true)}>
                <UserPlus size={15} /> Add new customer
              </button>
            )}
          </div>
          <Field
            label="Second buyer (optional)"
            value={second}
            onChange={setSecond}
            placeholder="If two people buy together"
          />
        </Section>
      )}
      {step === 2 && (
        <Section title="Agree the price">
          <div className="sl-price-row">
            <MoneyInput
              big
              label="Agreed price"
              value={price}
              onChange={(n) => {
                setPrice(n);
                if (plan === "full")
                  setRows([{ seq: 1, label: "Full payment", due_date: date, amount: n }]);
              }}
            />
            <dl className="sl-compare">
              <div>
                <dt>List price</dt>
                <dd>{whole(unit.list_price)}</dd>
              </div>
              <div className={discount ? "is-off" : ""}>
                <dt>Discount from list price</dt>
                <dd>{discount ? whole(discount) : "None"}</dd>
              </div>
            </dl>
          </div>
          <div className="sales-fields">
            <Field label="Agreement date" type="date" value={date} onChange={setDate} />
            <Field
              label="Reference (optional)"
              value={reference}
              onChange={setReference}
              placeholder="File or booking number"
            />
          </div>
        </Section>
      )}
      {step === 3 && (
        <>
          <Section title="How will they pay?">
            <div className="sales-plan-cards sl-plan-cards">
              {(["full", "installments", "custom"] as const).map((p) => (
                <label key={p} className={plan === p ? "is-on" : ""}>
                  <input
                    type="radio"
                    checked={plan === p}
                    onChange={() => {
                      setPlan(p);
                      if (p === "full")
                        setRows([{ seq: 1, label: "Full payment", due_date: date, amount: price }]);
                    }}
                  />
                  <span className="pt-icon">{planInfo[p].icon}</span>
                  <span>
                    <b>{planInfo[p].title}</b>
                    <small>{planInfo[p].hint}</small>
                  </span>
                </label>
              ))}
            </div>
          </Section>
          {plan === "installments" && (
            <Section
              title="Instalment settings"
              hint="Split the price into smaller payments on agreed dates. Press Preview schedule to fill the table."
            >
              <div className="sales-fields sl-fields-3">
                <div className="sl-with-toggle">
                  <MoneyInput
                    label={percent ? "Down payment percent" : "Down payment amount"}
                    value={down}
                    onChange={setDown}
                  />
                  <label className="sl-check">
                    <input
                      type="checkbox"
                      checked={percent}
                      onChange={(e) => setPercent(e.target.checked)}
                    />
                    Use percent
                  </label>
                </div>
                <MoneyInput label="Number of instalments" value={count} onChange={setCount} />
                <div className="sl-with-toggle">
                  <MoneyInput
                    label={days ? "Days between payments" : "Months between payments"}
                    value={interval}
                    onChange={setInterval}
                  />
                  <label className="sl-check">
                    <input
                      type="checkbox"
                      checked={days}
                      onChange={(e) => setDays(e.target.checked)}
                    />
                    Use days
                  </label>
                </div>
                <Field label="First due date" type="date" value={first} onChange={setFirst} />
                <MoneyInput
                  label="On possession (optional)"
                  value={possession}
                  onChange={setPossession}
                />
                <div className="sl-align-end">
                  <button type="button" className="projects-primary" onClick={generate}>
                    Preview schedule
                  </button>
                </div>
              </div>
            </Section>
          )}
          <Section title="Payment schedule">
            <ScheduleEditor rows={rows} onChange={setRows} />
            <p role="status" className={`sl-balance ${difference ? "is-bad" : "is-good"}`}>
              {difference ? <AlertTriangle size={15} /> : <BadgeCheck size={15} />}
              Total must equal price (difference: {whole(difference)})
            </p>
          </Section>
        </>
      )}
      {step === 4 && (
        <Section title="Check and confirm">
          <dl className="sl-review">
            <div>
              <dt>Customer</dt>
              <dd>
                <strong>{buyer?.name}</strong>
                {second && <small> with {second}</small>}
              </dd>
            </div>
            <div>
              <dt>Unit</dt>
              <dd>{unit.unit_no}</dd>
            </div>
            <div>
              <dt>Price</dt>
              <dd>PKR {whole(price)}</dd>
            </div>
            <div>
              <dt>Plan</dt>
              <dd>
                {planInfo[plan].title} · {rows.length} planned payments
              </dd>
            </div>
            <div>
              <dt>Agreement date</dt>
              <dd>{date}</dd>
            </div>
            {reference && (
              <div>
                <dt>Reference</dt>
                <dd>{reference}</dd>
              </div>
            )}
          </dl>
          <Field label="Notes (optional)" value={notes} onChange={setNotes} />
          {!existing && (
            <label className="sl-check sl-check-card">
              <input
                type="checkbox"
                checked={initial}
                onChange={(e) => setInitial(e.target.checked)}
              />
              Record the first payment now ({whole(rows[0]?.amount ?? 0)} into Bank)
            </label>
          )}
        </Section>
      )}
      {error && <p role="alert">{error}</p>}
      <Footer reason={reason}>
        {step > 1 && (
          <button className="projects-secondary" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        <button
          className="projects-primary"
          disabled={!!reason || busy}
          onClick={() => (step < 4 ? setStep(step + 1) : void save())}
        >
          {busy ? "Saving…" : step < 4 ? "Continue" : "Confirm sale"}
        </button>
      </Footer>
      {quick && (
        <AddCustomer
          close={() => setQuick(false)}
          done={(c) => {
            setPeople([...people, c]);
            setCustomer(c.id);
          }}
        />
      )}
    </SalesDialog>
  );
}
export function ReceivePayment({
  agreement,
  endpoint,
  close,
  done,
  payment,
}: {
  agreement: SaleAgreement;
  endpoint: string;
  close: () => void;
  done: (id: string, amount: number) => void;
  payment?: SalePayment;
}) {
  const state = agreementStatus(agreement);
  const remaining = state.remaining + (payment?.amount ?? 0);
  const next = state.schedule.find((s) => s.remaining > 0);
  const [amount, setAmount] = useState(payment?.amount ?? next?.remaining ?? remaining),
    [date, setDate] = useState(payment?.received_on ?? today()),
    [method, setMethod] = useState(() => {
      try {
        return payment?.method ?? localStorage.getItem("sales:last-method") ?? "bank_transfer";
      } catch {
        return "bank_transfer";
      }
    }),
    [bank, setBank] = useState<string>(
      (payment as { deposit_account?: string | null } | undefined)?.deposit_account ??
        payment?.deposited_to ??
        "bank",
    ),
    [reference, setReference] = useState(payment?.reference ?? ""),
    [notes, setNotes] = useState(payment?.notes ?? ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const reason =
    amount <= 0
      ? "Enter an amount greater than zero."
      : amount > remaining
        ? `You cannot receive more than the PKR ${whole(remaining)} still owed.`
        : "";
  const total = agreement.total_price || 1;
  return (
    <SalesDialog
      money
      title={payment ? "Edit payment" : "Receive payment"}
      icon={<HandCoins size={18} />}
      tone="emerald"
      size="medium"
      close={close}
    >
      <div className="sl-payer">
        <span className="pt-avatar">{initials(agreement.customer_name) || "?"}</span>
        <div>
          <strong>{agreement.customer_name}</strong>
          <p>
            Still to receive: <b>{whole(remaining)}</b> · Paid {whole(agreement.received)} of{" "}
            {whole(agreement.total_price)}
          </p>
          <span className="pt-meter" aria-hidden>
            <span style={{ width: `${pct(agreement.received, total)}%` }} />
          </span>
        </div>
      </div>
      <Section title="How much came in?">
        <MoneyInput big label="Amount received" value={amount} onChange={setAmount} />
        <div className="sl-quick">
          {next && next.remaining !== remaining && (
            <button type="button" onClick={() => setAmount(next.remaining)}>
              {next.label}: {whole(next.remaining)}
            </button>
          )}
          {remaining > 0 && (
            <button type="button" onClick={() => setAmount(remaining)}>
              Everything left: {whole(remaining)}
            </button>
          )}
        </div>
        <p role="status" className="sl-after">
          Remaining after this payment: <b>{whole(remaining - amount)}</b>
        </p>
      </Section>
      <Section title="Payment details">
        <div className="sales-fields">
          <Field label="Date" type="date" value={date} onChange={setDate} />
          <label>
            Payment method
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              {["cash", "bank_transfer", "cheque", "online", "other"].map((m) => (
                <option key={m} value={m}>
                  {m.replace("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <DepositSelect label="Deposited to" value={bank} onChange={setBank} />
          <Field
            label="Reference"
            value={reference}
            onChange={setReference}
            placeholder="Cheque or transfer number"
          />
          <div className="sl-span">
            <Field label="Notes" value={notes} onChange={setNotes} />
          </div>
        </div>
      </Section>
      {error && <p role="alert">{error}</p>}
      <Footer reason={reason && <p>{reason}</p>}>
        <button type="button" className="projects-secondary" onClick={close}>
          Cancel
        </button>
        <button
          className="projects-primary"
          disabled={!!reason || busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await api<{ id: string }>(
                endpoint + "/payments" + (payment ? "/" + payment.id : ""),
                payment ? "PUT" : "POST",
                {
                  agreement_id: agreement.id,
                  received_on: date,
                  amount,
                  method,
                  ...depositFields(bank, "deposit"),
                  reference,
                  notes,
                  expectedVoucherId: payment?.voucher_id,
                },
              );
              try {
                localStorage.setItem("sales:last-method", method);
              } catch {
                /* optional */
              }
              done(r.id, amount);
              close();
            } catch (e) {
              setError(friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Save payment
        </button>
      </Footer>
    </SalesDialog>
  );
}
export function Receipt({
  endpoint,
  id,
  close,
}: {
  endpoint: string;
  id: string;
  close: () => void;
}) {
  const [data, setData] = useState<{
      company: string;
      payment: SalePayment;
      agreement: SaleAgreement;
      unit: SaleUnit;
      remaining: number;
    }>(),
    [error, setError] = useState("");
  useEffect(() => {
    api<typeof data>(`${endpoint}/payments/${id}/receipt`)
      .then(setData)
      .catch((e) => setError(friendlyError(e)));
  }, [endpoint, id]);
  const receipt = data ? (
    <article className="sales-receipt">
      <h2>{data.company}</h2>
      <h3>
        {receiptNumber(data.payment.receipt_no)}{" "}
        {data.payment.status === "void" ? "— Cancelled" : ""}
      </h3>
      <p>Date: {data.payment.received_on}</p>
      <p>Received from: {data.agreement.customer_name}</p>
      <p>Unit: {data.unit.unit_no}</p>
      <h2>PKR {whole(data.payment.amount)}</h2>
      <p>{amountInWords(data.payment.amount)}</p>
      <p>
        Method: {data.payment.method.replace("_", " ")} · Reference: {data.payment.reference || "—"}
      </p>
      <p>Current remaining amount: PKR {whole(data.remaining)}</p>
      <hr />
      <p>Received by __________________</p>
    </article>
  ) : null;
  return (
    <SalesDialog
      title="Payment receipt"
      subtitle="Print it and give it to the customer."
      icon={<ReceiptText size={18} />}
      tone="emerald"
      size="medium"
      close={close}
    >
      {error && <p role="alert">{error}</p>}
      {data ? (
        <>
          {receipt}
          {createPortal(<div className="sales-print-root">{receipt}</div>, document.body)}
          <Footer>
            <button className="projects-primary" onClick={() => window.print()}>
              <Printer size={15} /> Print receipt
            </button>
          </Footer>
        </>
      ) : (
        <p>Loading receipt…</p>
      )}
    </SalesDialog>
  );
}
function UnitEditor({
  unit,
  endpoint,
  close,
  done,
}: {
  unit?: SaleUnit;
  endpoint: string;
  close: () => void;
  done: () => void;
}) {
  const [d, setD] = useState({
      unit_no: "",
      category: "Flat",
      floor_label: "",
      size_sqft: 0,
      bedrooms: 0,
      bathrooms: 0,
      facing: "",
      list_price: 0,
      notes: "",
      is_active: true,
      ...unit,
    }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const rate = d.size_sqft > 0 && d.list_price > 0 ? Math.round(d.list_price / d.size_sqft) : 0;
  return (
    <SalesDialog
      money
      title={unit ? `Edit unit · ${unit.unit_no}` : "Add unit"}
      icon={unit ? <Pencil size={18} /> : <Building2 size={18} />}
      tone="orange"
      size="medium"
      close={close}
    >
      <Section n={1} title="What is it?">
        <div className="sales-fields">
          <Field
            label="Unit number"
            value={d.unit_no}
            onChange={(v) => setD({ ...d, unit_no: v })}
            placeholder="e.g. A-101"
          />
          <Field
            label="Floor"
            value={d.floor_label}
            onChange={(v) => setD({ ...d, floor_label: v })}
            placeholder="e.g. Ground, 1st"
          />
        </div>
        <div className="sl-type-pick" role="group" aria-label="Type">
          {["Flat", "Shop", "Office", "Other"].map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={d.category === c}
              onClick={() => setD({ ...d, category: c })}
            >
              {c}
            </button>
          ))}
        </div>
      </Section>
      <Section n={2} title="Size and price">
        <div className="sales-fields">
          <MoneyInput
            label="Size (sq ft)"
            value={d.size_sqft}
            onChange={(v) => setD({ ...d, size_sqft: v })}
          />
          <MoneyInput
            label="List price"
            value={d.list_price}
            onChange={(v) => setD({ ...d, list_price: v })}
            hint={rate ? `That is ${whole(rate)} per sq ft` : "Price asked before any discount"}
          />
        </div>
      </Section>
      <Section n={3} title="Rooms and notes" hint="Optional details shown on the unit card.">
        <div className="sales-fields sl-fields-3">
          <MoneyInput
            label="Bedrooms"
            value={d.bedrooms}
            onChange={(v) => setD({ ...d, bedrooms: v })}
          />
          <MoneyInput
            label="Bathrooms"
            value={d.bathrooms}
            onChange={(v) => setD({ ...d, bathrooms: v })}
          />
          <Field
            label="Facing"
            value={d.facing}
            onChange={(v) => setD({ ...d, facing: v })}
            placeholder="e.g. Park, Main road"
          />
          <div className="sl-span">
            <Field label="Notes" value={d.notes} onChange={(v) => setD({ ...d, notes: v })} />
          </div>
        </div>
      </Section>
      {error && <p role="alert">{error}</p>}
      <Footer reason={!d.unit_no.trim() && "Enter a unit number to save."}>
        <button type="button" className="projects-secondary" onClick={close}>
          Cancel
        </button>
        <button
          className="projects-primary"
          disabled={!d.unit_no.trim() || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api(
                endpoint + "/units" + (unit ? "/" + unit.id : ""),
                unit ? "PUT" : "POST",
                d,
              );
              done();
              close();
            } catch (e) {
              setError(friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Save unit
        </button>
      </Footer>
    </SalesDialog>
  );
}
function ViewTabs<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon: ReactNode }[];
  label: string;
}) {
  return (
    <div className="sl-switch" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.icon} {o.label}
        </button>
      ))}
    </div>
  );
}
const scheduleLabels: Record<string, string> = {
  paid: "Paid",
  partial: "Partly paid",
  pending: "Pending",
  overdue: "Overdue",
};
export function Sales({ id, manage }: { id: string; manage: boolean }) {
  const endpoint = `projects/${id}/sales`;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [sheet, setSheet] = useState<SalesSheet>(),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0),
    [view, setView] = useState<"cards" | "floor" | "table">("cards"),
    [customerView, setCustomerView] = useState<"cards" | "table">("cards"),
    [filter, setFilter] = useState(""),
    [category, setCategory] = useState(""),
    [floor, setFloor] = useState(""),
    [showVoided, setShowVoided] = useState(false),
    [modal, setModal] = useState(""),
    [receipt, setReceipt] = useState(""),
    [editingPayment, setEditingPayment] = useState<SalePayment>(),
    [prefix, setPrefix] = useState(""),
    [start, setStart] = useState(1),
    [bulkPrice, setBulkPrice] = useState(0),
    [perSqft, setPerSqft] = useState(false),
    [actionDate, setActionDate] = useState(today()),
    [refund, setRefund] = useState(0),
    [forfeit, setForfeit] = useState(0),
    [paidFrom, setPaidFrom] = useState("bank"),
    [reason, setReason] = useState(""),
    [confirmZero, setConfirmZero] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const refresh = () => setRevision((n) => n + 1);
  useEffect(() => {
    let live = true;
    api<SalesSheet>(endpoint)
      .then((s) => {
        if (live) {
          setSheet(s);
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(friendlyError(e));
      });
    return () => {
      live = false;
    };
  }, [endpoint, revision]);
  async function action(path: string, body: unknown) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api(endpoint + path, "POST", body);
      refresh();
      setModal("");
      setNotice("Saved. Your previous records remain in history.");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  const unit = sheet?.units.find((u) => u.id === params.get("unit"));
  const agreement = sheet?.agreements.find((a) => a.unit_id === unit?.id && a.status === "active");
  const open = (uid: string) => setParams({ ...Object.fromEntries(params), unit: uid });
  if (!sheet) return <p role={error ? "alert" : "status"}>{error || "Loading sales…"}</p>;
  const allRows = sheet.units.map((u) => {
    const a = sheet.agreements.find((a) => a.unit_id === u.id && a.status === "active");
    const status = a ? agreementStatus(a) : undefined;
    return {
      ...u,
      agreement: a,
      state: status,
      status: status?.unitStatus ?? "Available",
      customer: a?.customer_name ?? "",
      total: a?.total_price ?? 0,
      received: a?.received ?? 0,
      remaining: status?.remaining ?? 0,
    };
  });
  const rows = allRows.filter(
    (u) =>
      (showVoided || u.is_active) &&
      (!filter || u.status === filter) &&
      (!category || u.category === category) &&
      (!floor || u.floor_label === floor),
  );
  const columns: GridColumn<(typeof rows)[number]>[] = [
    {
      key: "unit_no",
      label: "Unit no",
      value: (u) => u.unit_no,
      render: (u) => <button onClick={() => open(u.id)}>{u.unit_no}</button>,
    },
    { key: "category", label: "Type", value: (u) => u.category },
    { key: "size", label: "Size (sq ft)", value: (u) => u.size_sqft, numeric: true, total: true },
    { key: "floor", label: "Floor", value: (u) => u.floor_label },
    {
      key: "status",
      label: "Status",
      value: (u) => u.status,
      render: (u) => (
        <span
          className="sl-chip"
          style={toneStyle(statusTones[u.is_active ? u.status : "Inactive"] ?? "slate")}
        >
          <i />
          {u.is_active ? u.status : "Inactive"}
        </span>
      ),
    },
    { key: "customer", label: "Customer", value: (u) => u.customer },
    { key: "total", label: "Total price", value: (u) => u.total, numeric: true, total: true },
    { key: "received", label: "Received", value: (u) => u.received, numeric: true, total: true },
    { key: "remaining", label: "Remaining", value: (u) => u.remaining, numeric: true, total: true },
    {
      key: "list_price",
      label: "List price",
      value: (u) => u.list_price,
      numeric: true,
      total: true,
      editable: (u) => manage && !u.agreement,
      validate: (v) =>
        Number.isSafeInteger(Number(v.replace(/,/g, ""))) && Number(v.replace(/,/g, "")) >= 0,
    },
    {
      key: "progress",
      label: "Paid %",
      value: (u) => Math.round(u.state?.percentPaid ?? 0),
      render: (u) => (
        <span className="sl-cell-meter">
          <progress
            className="pt-progress"
            max={100}
            value={u.state?.percentPaid ?? 0}
            aria-label={`${u.unit_no} percent paid`}
          />
          <small>{Math.round(u.state?.percentPaid ?? 0)}%</small>
        </span>
      ),
    },
    {
      key: "open",
      label: "Details",
      value: () => "",
      render: (u) => (
        <button className="sl-open" onClick={() => open(u.id)}>
          Open <ArrowRight size={13} />
        </button>
      ),
    },
  ];
  const overdue = sheet.agreements
    .filter((a) => a.status === "active")
    .flatMap((a) =>
      agreementStatus(a)
        .schedule.filter((s) => s.status === "overdue")
        .map((s) => ({ ...s, agreement: a })),
    );
  const customerRows: CustomerRow[] = sheet.customers.map((c) => {
    const aa = sheet.agreements.filter(
      (a) => a.customer_party_id === c.id && a.status === "active",
    );
    return {
      ...c,
      units: aa.map((a) => sheet.units.find((u) => u.id === a.unit_id)?.unit_no).join(", "),
      total: aa.reduce((s, a) => s + a.total_price, 0),
      received: aa.reduce((s, a) => s + a.received, 0),
      first: aa[0]?.unit_id,
    };
  });
  const floors = [...new Set(sheet.units.map((u) => u.floor_label))];
  const numbers = saleUnitNumbers(sheet.building, prefix, start);
  const existingNumbers = new Map(
    sheet.units
      .filter((u) => u.source_unit_type_id)
      .map((u) => [
        `${u.source_unit_type_id}:${(u as { source_serial?: number }).source_serial}`,
        u.unit_no,
      ]),
  );
  const newCount = numbers.filter(
    (n) => !existingNumbers.has(`${n.type.id}:${n.sourceSerial}`),
  ).length;
  const detail = agreement ? agreementStatus(agreement) : undefined;
  const unitStatus = detail ? detail.unitStatus : "Available";
  return (
    <div className="sales-page sl-page">
      <header className="pt-head">
        <div>
          <h2>Sales</h2>
          <p>Flats and shops for sale, who bought them, and the money coming in.</p>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      {notice && (
        <p role="status" className="sl-notice">
          <BadgeCheck size={16} />
          <span>{notice}</span>
          <Link to={`/projects/${id}/transactions`}>View in ledger</Link>
          {receipt && (
            <button className="projects-secondary pt-small" onClick={() => setModal("receipt")}>
              <Printer size={14} /> Print receipt
            </button>
          )}
          <button className="sl-notice-close" aria-label="Dismiss" onClick={() => setNotice("")}>
            <XCircle size={16} />
          </button>
        </p>
      )}
      <SalesSummary sheet={sheet} code={id} />
      {manage && (
        <SalesShortcuts
          onGenerate={() => setModal("generate")}
          onUnit={() => setModal("unit")}
          onCustomer={() => setModal("customer")}
          onReceive={() => setParams({ ...Object.fromEntries(params), action: "receive" })}
        />
      )}
      <OverdueList
        total={sheet.totals.overdue}
        open={open}
        items={overdue.map((s) => ({
          key: s.agreement.id + ":" + s.seq,
          customer: s.agreement.customer_name,
          label: s.label,
          amount: s.remaining,
          unitId: s.agreement.unit_id,
          due: s.due_date,
        }))}
      />
      <section className="pt-panel sp-panel sl-panel" style={toneStyle("teal")}>
        <div className="pt-panel-head">
          <span className="pt-icon">
            <KeyRound size={18} />
          </span>
          <div>
            <h3>Flats &amp; shops</h3>
            <p>Every unit in this project. Click one to sell it, take a payment or see its plan.</p>
          </div>
          {sheet.units.length > 0 && (
            <ViewTabs
              label="Show units as"
              value={view}
              onChange={setView}
              options={[
                { value: "cards", label: "Cards", icon: <LayoutGrid size={14} /> },
                { value: "floor", label: "Floors", icon: <Layers size={14} /> },
                { value: "table", label: "Table", icon: <Table2 size={14} /> },
              ]}
            />
          )}
        </div>
        {!sheet.units.length ? (
          <SalesEmpty
            manage={manage}
            onGenerate={() => setModal("generate")}
            onUnit={() => setModal("unit")}
          />
        ) : (
          <>
            <StatusFilter rows={allRows} value={filter} onChange={setFilter} />
            <div className="sl-filterbar">
              <label>
                <span>Type</span>
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">All types</option>
                  {["Flat", "Shop", "Office", "Other"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>Floor</span>
                <select value={floor} onChange={(e) => setFloor(e.target.value)}>
                  <option value="">All floors</option>
                  {floors.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="sl-toggle">
                <input
                  type="checkbox"
                  role="switch"
                  checked={showVoided}
                  onChange={(e) => setShowVoided(e.target.checked)}
                />
                <span aria-hidden />
                Show cancelled / inactive
              </label>
              <span className="sl-filter-count">
                Showing <b>{rows.length}</b> of {allRows.filter((u) => u.is_active).length}
              </span>
              {(filter || category || floor) && (
                <button
                  type="button"
                  className="sl-clear"
                  onClick={() => {
                    setFilter("");
                    setCategory("");
                    setFloor("");
                  }}
                >
                  <Undo2 size={14} /> Clear filters
                </button>
              )}
            </div>
            {!rows.length && view !== "table" ? (
              <p className="pt-empty-line">No units match these filters.</p>
            ) : view === "cards" ? (
              <UnitCards rows={rows} open={open} />
            ) : view === "floor" ? (
              <FloorGrid rows={rows} open={open} />
            ) : (
              <DataGrid
                name="Units"
                rows={rows}
                columns={columns}
                onTotal={() => {
                  navigate(`/projects/${id}/transactions`);
                }}
                onChange={async (changes) => {
                  await api(endpoint + "/units/bulk-price", "POST", {
                    rows: changes.map((c) => ({
                      id: c.id,
                      version: sheet.units.find((u) => u.id === c.id)!.version,
                      price: Number(c.value.replace(/,/g, "")),
                    })),
                  });
                  setSheet(await api<SalesSheet>(endpoint));
                }}
                bulk={
                  manage
                    ? (ids, clear) => (
                        <>
                          <MoneyInput
                            label="Set list price"
                            value={bulkPrice}
                            onChange={setBulkPrice}
                          />
                          <label>
                            <input
                              type="checkbox"
                              checked={perSqft}
                              onChange={(e) => setPerSqft(e.target.checked)}
                            />
                            Per sq ft
                          </label>
                          <button
                            onClick={() =>
                              void action("/units/bulk-price", {
                                rows: ids.map((uid) => ({
                                  id: uid,
                                  version: sheet.units.find((u) => u.id === uid)!.version,
                                  price: bulkPrice,
                                })),
                                perSqft,
                              }).then(clear)
                            }
                          >
                            Set price
                          </button>
                          <button
                            onClick={() => {
                              setReason(ids.join(","));
                              setModal("deactivate");
                            }}
                          >
                            Deactivate
                          </button>
                        </>
                      )
                    : undefined
                }
              />
            )}
            {view === "table" && (
              <p className="pt-tip">
                Tip: double-click a list price to change it, or tick rows to set many prices at
                once.
              </p>
            )}
          </>
        )}
      </section>
      <section className="pt-panel sp-panel sl-panel" style={toneStyle("sky")}>
        <div className="pt-panel-head">
          <span className="pt-icon">
            <Users size={18} />
          </span>
          <div>
            <h3>Customers</h3>
            <p>Everyone buying in this project, what they paid and what is left.</p>
          </div>
          {customerRows.length > 0 && (
            <ViewTabs
              label="Show customers as"
              value={customerView}
              onChange={setCustomerView}
              options={[
                { value: "cards", label: "Cards", icon: <LayoutGrid size={14} /> },
                { value: "table", label: "Table", icon: <Table2 size={14} /> },
              ]}
            />
          )}
          {manage && (
            <button className="projects-primary pt-small" onClick={() => setModal("customer")}>
              <UserPlus size={14} /> Add customer
            </button>
          )}
        </div>
        {!customerRows.length ? (
          <p className="pt-empty-line">
            No customers yet. Add one, then open a unit and press Sell this unit.
          </p>
        ) : customerView === "cards" ? (
          <CustomerCards rows={customerRows} open={open} />
        ) : (
          <DataGrid
            name="Customers"
            rows={customerRows}
            columns={[
              {
                key: "name",
                label: "Customer",
                value: (c) => c.name,
                render: (c) => <button onClick={() => c.first && open(c.first)}>{c.name}</button>,
              },
              { key: "units", label: "Units", value: (c) => c.units },
              {
                key: "total",
                label: "Total price",
                value: (c) => c.total,
                numeric: true,
                total: true,
              },
              {
                key: "received",
                label: "Received",
                value: (c) => c.received,
                numeric: true,
                total: true,
              },
              {
                key: "remaining",
                label: "Remaining",
                value: (c) => c.total - c.received,
                numeric: true,
                total: true,
              },
            ]}
            emptyAction={
              manage && <button onClick={() => setModal("customer")}>Add customer</button>
            }
          />
        )}
      </section>
      {unit && (
        <SalesDialog
          title={unit.unit_no}
          subtitle={`${unit.category} · Floor ${unit.floor_label || "—"} · ${whole(unit.size_sqft)} sq ft`}
          icon={<KeyRound size={18} />}
          tone={statusTones[unitStatus] ?? "teal"}
          close={() => {
            const p = new URLSearchParams(params);
            p.delete("unit");
            setParams(p);
          }}
        >
          <div className="sales-detail sl-detail">
            <div className="sl-detail-status">
              <span className="sl-chip" style={toneStyle(statusTones[unitStatus] ?? "slate")}>
                <i />
                {unitStatus}
              </span>
              <strong>
                {agreement && detail
                  ? detail.remaining === 0
                    ? "Fully paid"
                    : `Remaining: ${whole(detail.remaining)}`
                  : `List price: ${whole(unit.list_price)}`}
              </strong>
            </div>
            <dl className="pt-facts sl-facts">
              <div>
                <dt>
                  <Building2 size={14} /> Type
                </dt>
                <dd>{unit.category}</dd>
              </div>
              <div>
                <dt>
                  <Layers size={14} /> Floor
                </dt>
                <dd>{unit.floor_label || "—"}</dd>
              </div>
              <div>
                <dt>
                  <Ruler size={14} /> Size
                </dt>
                <dd>{whole(unit.size_sqft)} sq ft</dd>
              </div>
              <div>
                <dt>
                  <KeyRound size={14} /> Rooms
                </dt>
                <dd>
                  {unit.bedrooms} bedrooms · {unit.bathrooms} bathrooms
                </dd>
              </div>
            </dl>
            {!agreement && (
              <div className="pt-empty sl-ready">
                <span className="pt-icon pt-empty-icon">
                  <KeyRound size={24} />
                </span>
                <h3>Ready to sell</h3>
                <p>Nobody has bought this unit yet. Selling it takes three short steps.</p>
                <ol className="pt-steps">
                  <li>
                    <b>1</b> Pick or add the customer
                  </li>
                  <li>
                    <b>2</b> Agree the price
                  </li>
                  <li>
                    <b>3</b> Choose full payment or instalments
                  </li>
                </ol>
              </div>
            )}
            {manage && !agreement && (
              <div className="sl-detail-actions">
                <button className="projects-primary" onClick={() => setModal("sell")}>
                  <KeyRound size={15} /> Sell this unit
                </button>
                <button className="projects-secondary" onClick={() => setModal("edit-unit")}>
                  <Pencil size={15} /> Edit unit
                </button>
              </div>
            )}
            {agreement && detail && (
              <>
                <div className="sl-payer">
                  <span className="pt-avatar">{initials(agreement.customer_name) || "?"}</span>
                  <div>
                    <h3>{agreement.customer_name}</h3>
                    <p>
                      Paid <b>{whole(agreement.received)}</b> of {whole(agreement.total_price)} ·{" "}
                      {pct(agreement.received, agreement.total_price)}%
                      {agreement.handover_date && <> · Handed over {agreement.handover_date}</>}
                    </p>
                    <span className="pt-meter" aria-hidden>
                      <span
                        style={{ width: `${pct(agreement.received, agreement.total_price)}%` }}
                      />
                    </span>
                  </div>
                </div>
                {manage && (
                  <div className="sl-detail-actions">
                    <button
                      className="projects-primary"
                      disabled={detail.remaining <= 0}
                      onClick={() => {
                        setEditingPayment(undefined);
                        setModal("payment");
                      }}
                    >
                      <HandCoins size={15} /> Receive payment
                    </button>
                    {!agreement.handover_date && (
                      <button className="projects-secondary" onClick={() => setModal("edit-plan")}>
                        <ClipboardList size={15} /> Edit payment plan
                      </button>
                    )}
                    <button
                      className="projects-secondary"
                      onClick={() =>
                        setModal(agreement.handover_date ? "undo-handover" : "handover")
                      }
                    >
                      <KeyRound size={15} />
                      {agreement.handover_date ? "Undo handover" : "Mark as handed over"}
                    </button>
                    {!agreement.handover_date && (
                      <button
                        className="projects-secondary sl-danger"
                        onClick={() => {
                          setRefund(agreement.received);
                          setForfeit(0);
                          setModal("cancel");
                        }}
                      >
                        <XCircle size={15} /> Cancel sale
                      </button>
                    )}
                  </div>
                )}
                <h4 className="sl-detail-title">
                  <CalendarDays size={16} /> Payment schedule
                </h4>
                <DataGrid
                  name="Payment schedule"
                  rows={detail.schedule.map((s) => ({
                    ...s,
                    id: s.id ?? String(s.seq),
                  }))}
                  columns={[
                    { key: "label", label: "Payment", value: (s) => s.label },
                    { key: "due", label: "Due date", value: (s) => s.due_date },
                    {
                      key: "amount",
                      label: "Amount",
                      value: (s) => s.amount,
                      numeric: true,
                      total: true,
                    },
                    {
                      key: "paid",
                      label: "Paid",
                      value: (s) => s.paid,
                      numeric: true,
                      total: true,
                    },
                    {
                      key: "remaining",
                      label: "Remaining",
                      value: (s) => s.remaining,
                      numeric: true,
                      total: true,
                    },
                    {
                      key: "status",
                      label: "Status",
                      value: (s) => s.status,
                      render: (s) => (
                        <span className={`sl-pay-status is-${s.status}`}>
                          {scheduleLabels[s.status]}
                        </span>
                      ),
                    },
                  ]}
                />
                <h4 className="sl-detail-title">
                  <ReceiptText size={16} /> Payments received
                </h4>
                <div className="sl-payments">
                  {sheet.payments
                    .filter(
                      (p) =>
                        p.agreement_id === agreement.id && (showVoided || p.status === "posted"),
                    )
                    .map((p) => (
                      <div
                        key={p.id}
                        className={`sales-payment sl-payment ${p.status === "void" ? "sales-void" : ""}`}
                      >
                        <span className="pt-icon">
                          <ReceiptText size={16} />
                        </span>
                        <span className="sl-payment-main">
                          <b>PKR {whole(p.amount)}</b>
                          <small>
                            {receiptNumber(p.receipt_no)} · {formatDate(p.received_on)} ·{" "}
                            {p.method.replace("_", " ")}
                            {p.status === "void" ? " · Cancelled" : ""}
                          </small>
                        </span>
                        <Link to={`/projects/${id}/transactions?voucher=${p.voucher_id}`}>
                          View in ledger
                        </Link>
                        <button
                          className="projects-secondary pt-small"
                          onClick={() => {
                            setReceipt(p.id);
                            setModal("receipt");
                          }}
                        >
                          <Printer size={13} /> Print receipt
                        </button>
                        {manage && p.status === "posted" && (
                          <>
                            <button
                              className="projects-secondary pt-small"
                              onClick={() => {
                                setEditingPayment(p);
                                setModal("payment");
                              }}
                            >
                              Edit
                            </button>
                            <button
                              className="projects-secondary pt-small sl-danger"
                              onClick={() => {
                                setEditingPayment(p);
                                setReason("");
                                setModal("void");
                              }}
                            >
                              Void
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                  {!sheet.payments.some(
                    (p) => p.agreement_id === agreement.id && p.status === "posted",
                  ) && <p className="pt-empty-line">No payments received yet.</p>}
                </div>
              </>
            )}
            {showVoided &&
              sheet.agreements
                .filter((a) => a.unit_id === unit.id && a.status === "cancelled")
                .map((a) => (
                  <p className="sales-void sl-cancelled" key={a.id}>
                    Cancelled sale · {a.customer_name} · {whole(a.total_price)} · Received{" "}
                    {whole(a.received)} (retained as history)
                  </p>
                ))}
          </div>
        </SalesDialog>
      )}
      {params.get("action") === "receive" && !unit && manage && (
        <SalesDialog
          title="Receive payment"
          subtitle="Choose a customer's unit."
          icon={<HandCoins size={18} />}
          tone="emerald"
          size="medium"
          close={() => setParams({})}
        >
          <div className="sl-pick-list">
            {sheet.agreements
              .filter((a) => a.status === "active" && a.received < a.total_price)
              .map((a) => (
                <button
                  key={a.id}
                  onClick={() => {
                    open(a.unit_id);
                    setEditingPayment(undefined);
                    setModal("payment");
                  }}
                >
                  <span className="sl-mini-avatar">{initials(a.customer_name)}</span>
                  <span>
                    <b>{a.customer_name}</b>
                    <small>
                      {sheet.units.find((u) => u.id === a.unit_id)?.unit_no} · Remaining{" "}
                      {whole(a.total_price - a.received)}
                    </small>
                  </span>
                  <ArrowRight size={16} />
                </button>
              ))}
          </div>
          {!sheet.agreements.some((a) => a.status === "active" && a.received < a.total_price) && (
            <p className="pt-empty-line">No unpaid sales. Sell a unit first.</p>
          )}
        </SalesDialog>
      )}
      {modal === "customer" && <AddCustomer close={() => setModal("")} done={() => refresh()} />}
      {(modal === "unit" || modal === "edit-unit") && (
        <UnitEditor
          unit={modal === "edit-unit" ? unit : undefined}
          endpoint={endpoint}
          close={() => setModal("")}
          done={refresh}
        />
      )}
      {(modal === "sell" || modal === "edit-plan") && unit && (
        <SellUnit
          unit={unit}
          customers={sheet.customers}
          endpoint={endpoint}
          existing={modal === "edit-plan" ? agreement : undefined}
          close={() => setModal("")}
          done={() => {
            refresh();
            setNotice("Sale saved.");
          }}
        />
      )}
      {modal === "payment" && agreement && (
        <ReceivePayment
          agreement={agreement}
          endpoint={endpoint}
          payment={editingPayment}
          close={() => setModal("")}
          done={(pid, amount) => {
            refresh();
            setReceipt(pid);
            setNotice(`Payment of ${formatPKR(amount)} received from ${agreement.customer_name}.`);
          }}
        />
      )}
      {modal === "receipt" && receipt && (
        <Receipt endpoint={endpoint} id={receipt} close={() => setModal("")} />
      )}
      {modal === "generate" && (
        <SalesDialog
          title="Create units from the Building plan"
          subtitle="Every flat and shop in the Building tab becomes a unit you can sell."
          icon={<Building2 size={18} />}
          tone="teal"
          close={() => setModal("")}
        >
          <Section n={1} title="How should unit numbers look?">
            <div className="sales-fields">
              <Field
                label="Number prefix (optional)"
                value={prefix}
                onChange={setPrefix}
                placeholder="e.g. A- or Block B-"
              />
              <MoneyInput label="Start number" value={start} onChange={setStart} />
            </div>
            <div className="sl-quick">
              <span className="sl-muted">Quick pick:</span>
              {["", "A-", "B-"].map((p) => (
                <button
                  key={p || "none"}
                  type="button"
                  aria-pressed={prefix === p}
                  onClick={() => setPrefix(p)}
                >
                  {p || "No prefix"}
                </button>
              ))}
            </div>
          </Section>
          <Section
            n={2}
            title="Preview"
            hint="Top floor first, like the real building. Existing units stay unchanged. Only missing units are added."
          >
            <GeneratePreview numbers={numbers} existing={existingNumbers} />
          </Section>
          {error && <p role="alert">{error}</p>}
          <Footer>
            <button type="button" className="projects-secondary" onClick={() => setModal("")}>
              Cancel
            </button>
            <button
              className="projects-primary"
              disabled={busy || start < 1 || !sheet.building.units.some((t) => t.count > 0)}
              onClick={() => void action("/generate-units", { prefix, start })}
            >
              <Building2 size={15} />
              {newCount
                ? `Generate ${newCount} new ${newCount === 1 ? "unit" : "units"}`
                : "Generate units"}
            </button>
          </Footer>
        </SalesDialog>
      )}
      {["handover", "undo-handover", "cancel", "void", "deactivate"].includes(modal) && (
        <SalesDialog
          title={
            modal === "cancel"
              ? "Cancel sale"
              : modal === "void"
                ? "Cancel payment"
                : modal === "deactivate"
                  ? "Deactivate units"
                  : modal === "handover"
                    ? "Handover"
                    : "Undo handover"
          }
          icon={
            modal === "handover" ? (
              <KeyRound size={18} />
            ) : modal === "undo-handover" ? (
              <Undo2 size={18} />
            ) : modal === "deactivate" ? (
              <FileText size={18} />
            ) : (
              <XCircle size={18} />
            )
          }
          tone={
            modal === "handover"
              ? "teal"
              : modal === "deactivate" || modal === "undo-handover"
                ? "slate"
                : "rose"
          }
          size="medium"
          close={() => setModal("")}
        >
          <p className="sl-callout">
            <AlertTriangle size={16} />
            <span>
              {modal === "cancel"
                ? "The unit becomes available. The sale, payments, refund and retained amount stay recorded."
                : modal === "void"
                  ? "This payment will stop counting as received. It stays in the history, crossed out."
                  : modal === "handover"
                    ? "The unit will count as revenue. Any unpaid amount stays owed by the customer."
                    : modal === "undo-handover"
                      ? "The unit will no longer count as handed over. The sale and its payments stay recorded."
                      : "Selected units will be hidden from available inventory. Units with any sale history cannot be deactivated."}
            </span>
          </p>
          {modal !== "deactivate" && (
            <div className="sales-fields">
              <Field label="Date" type="date" value={actionDate} onChange={setActionDate} />
              {(modal === "cancel" || modal === "void") && (
                <Field label="Reason" value={reason} onChange={setReason} />
              )}
            </div>
          )}
          {modal === "cancel" && (
            <Section
              title="Money already received"
              hint={`The buyer paid ${whole(agreement?.received ?? 0)}. Split it between refund and amount kept.`}
            >
              <div className="sales-fields sl-fields-3">
                <MoneyInput label="Refund amount" value={refund} onChange={setRefund} />
                <MoneyInput label="Amount retained" value={forfeit} onChange={setForfeit} />
                <DepositSelect label="Refund paid from" value={paidFrom} onChange={setPaidFrom} />
              </div>
              <p
                className={`sl-balance ${(agreement?.received ?? 0) - refund - forfeit ? "is-bad" : "is-good"}`}
              >
                Difference: {whole((agreement?.received ?? 0) - refund - forfeit)}
              </p>
            </Section>
          )}
          {modal === "handover" && agreement?.received === 0 && (
            <label className="sl-check sl-check-card">
              <input
                type="checkbox"
                checked={confirmZero}
                onChange={(e) => setConfirmZero(e.target.checked)}
              />
              I confirm handover with no money received
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <Footer
            reason={
              modal === "cancel" &&
              (refund + forfeit !== agreement?.received || !reason.trim()) &&
              "Enter a reason; refund plus retained amount must equal money received."
            }
          >
            <button type="button" className="projects-secondary" onClick={() => setModal("")}>
              Back
            </button>
            <button
              className={`projects-primary ${modal === "cancel" || modal === "void" ? "sl-danger-fill" : ""}`}
              disabled={
                busy ||
                (modal === "cancel" &&
                  (refund + forfeit !== agreement?.received || !reason.trim())) ||
                (modal === "void" && !reason.trim()) ||
                (modal === "handover" && agreement?.received === 0 && !confirmZero)
              }
              onClick={async () => {
                if (modal === "deactivate") {
                  setBusy(true);
                  try {
                    for (const uid of reason.split(",")) {
                      const u = sheet.units.find((u) => u.id === uid)!;
                      await api(endpoint + `/units/${uid}/deactivate`, "POST", {
                        version: u.version,
                      });
                    }
                    refresh();
                    setModal("");
                  } catch (e) {
                    setError(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                  return;
                }
                if (modal === "void" && editingPayment)
                  await action(`/payments/${editingPayment.id}/void`, {
                    reason,
                    expectedVoucherId: editingPayment.voucher_id,
                  });
                else if (agreement)
                  await action(
                    `/agreements/${agreement.id}/` +
                      (modal === "cancel"
                        ? "cancel"
                        : modal === "undo-handover"
                          ? "handover/void"
                          : "handover"),
                    modal === "cancel"
                      ? {
                          cancelled_on: actionDate,
                          reason,
                          refund_amount: refund,
                          forfeited_amount: forfeit,
                          ...depositFields(paidFrom, "refund"),
                          version: agreement.version,
                        }
                      : { date: actionDate, version: agreement.version, confirmZero },
                  );
              }}
            >
              Confirm
            </button>
          </Footer>
        </SalesDialog>
      )}
    </div>
  );
}
