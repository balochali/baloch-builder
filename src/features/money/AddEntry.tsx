import { PlusCircle } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { can, entryKindLabels, type EntryKind, type Role } from "@baloch/shared";
import { EntryForm, EntryList, PageHeader, useApi, type EntryOptions } from "./MoneyUI";

const kinds: { kind: EntryKind; hint: string }[] = [
  {
    kind: "expense",
    hint: "Money you paid today from a business cash or bank account, for example cement, labour or diesel.",
  },
  {
    kind: "bill",
    hint: "A bill from a supplier or thekedar that you will pay later. It adds to what you owe them.",
  },
  { kind: "pay_party", hint: "Paying a supplier or thekedar for a bill you recorded earlier." },
  { kind: "receive", hint: "Money that came in, from someone who owed you or as other income." },
  { kind: "transfer", hint: "Moving money between your cash and bank accounts." },
  {
    kind: "opening",
    hint: "What each account and contact had on the day you started using the app.",
  },
  { kind: "journal", hint: "For your accountant: a manual entry where both sides must be equal." },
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
        description="Record money you paid, received or moved. Pick what happened, fill the boxes, and save."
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
        title="Entries added on this page"
      />
      <p className="money-hint">
        Land payments, sales receipts and partner money added inside a project are listed in{" "}
        <Link to="/ledger">All Entries</Link>.
      </p>
    </section>
  );
}
