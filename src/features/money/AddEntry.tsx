import { PlusCircle } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { can, entryKindLabels, type EntryKind, type Role } from "@baloch/shared";
import { EntryForm, EntryList, PageHeader, useApi, type EntryOptions } from "./MoneyUI";

const kinds: { kind: EntryKind; hint: string }[] = [
  { kind: "expense", hint: "Money spent now from a business cash or bank account." },
  {
    kind: "bill",
    hint: "A supplier or contractor bill to pay later. It adds to what we owe them.",
  },
  { kind: "pay_party", hint: "Paying a supplier, contractor or other party what we owe them." },
  { kind: "receive", hint: "Money received from a party who owes us, or other income." },
  { kind: "transfer", hint: "Moving money between cash and bank accounts." },
  {
    kind: "opening",
    hint: "Starting balances of accounts and parties when you begin using the app.",
  },
  { kind: "journal", hint: "A manual double-entry adjustment. Debits must equal credits." },
];

export function AddEntry({ role }: { role: Role }) {
  const [params, setParams] = useSearchParams();
  const kind = (kinds.find((k) => k.kind === params.get("type"))?.kind ?? "expense") as EntryKind;
  const options = useApi<EntryOptions>("entry-options");
  const [revision, setRevision] = useState(0),
    [notice, setNotice] = useState("");
  const write = can(role, "postEntries");
  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="MONEY"
        icon={<PlusCircle size={16} />}
        art="ledger"
        title="Add Entry"
        description="Record money paid, received or moved. Each entry is saved straight to the ledger."
      />
      {write && (
        <div className="money-card">
          <div className="money-kinds" role="group" aria-label="Entry type">
            {kinds.map((k) => (
              <button
                key={k.kind}
                type="button"
                aria-pressed={k.kind === kind}
                onClick={() => {
                  setNotice("");
                  setParams({ type: k.kind });
                }}
              >
                {entryKindLabels[k.kind]}
              </button>
            ))}
          </div>
          <p className="money-hint">{kinds.find((k) => k.kind === kind)?.hint}</p>
          {notice && <p role="status">{notice}</p>}
          {options.data ? (
            <EntryForm
              key={kind}
              kind={kind}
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
      )}
      <EntryList
        book="company"
        options={options.data}
        revision={revision}
        canWrite={write}
        title="Business entries"
      />
    </section>
  );
}
