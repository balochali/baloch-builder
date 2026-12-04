import { ListTree } from "lucide-react";
import { PageHero } from "@/components/PageHero";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { AccountRow } from "@baloch/shared";
import { api } from "@/data/api";
import { DataGrid } from "@/components/grid/DataGrid";
import "./projects.css";
export function ChartAccounts() {
  const [accounts, setAccounts] = useState<AccountRow[]>(),
    [error, setError] = useState(""),
    [closed, setClosed] = useState<string[]>([]);
  const navigate = useNavigate();
  useEffect(() => {
    api<AccountRow[]>("accounts")
      .then(setAccounts)
      .catch((e) => setError(String(e)));
  }, []);
  const groups = ["Asset", "Liability", "Equity", "Revenue", "Cost of Sales", "Expense"];
  const labels: Record<string, string> = {
    Asset: "What we own",
    Liability: "What we owe",
    Equity: "Owner and partners' money",
    Revenue: "Income",
    Expense: "Running costs",
    "Cost of Sales": "Direct project costs",
  };
  const rows = groups.flatMap((group) => [
    { id: group, code: "", name: labels[group], class: group, balance: 0, group: true },
    ...(closed.includes(group)
      ? []
      : (accounts ?? [])
          .filter((a) => a.class === group)
          .map((a) => ({ ...a, id: a.code, group: false }))),
  ]);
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
        <DataGrid
          name="Chart of Accounts"
          rows={rows}
          columns={[
            {
              key: "code",
              label: "Code",
              value: (r) => r.code,
              render: (r) =>
                r.group ? (
                  <button
                    onClick={() =>
                      setClosed((v) =>
                        v.includes(r.class) ? v.filter((g) => g !== r.class) : [...v, r.class],
                      )
                    }
                    aria-expanded={!closed.includes(r.class)}
                  >
                    {closed.includes(r.class) ? "+" : "−"} {r.name}
                  </button>
                ) : (
                  <Link to={`/ledger?account=${r.code}`}>{r.code}</Link>
                ),
            },
            {
              key: "name",
              label: "Name",
              value: (r) => (r.group ? "" : r.name),
              render: (r) =>
                r.group ? "" : <Link to={`/ledger?account=${r.code}`}>{r.name}</Link>,
            },
            { key: "type", label: "Type", value: (r) => (r.group ? "" : r.class) },
            {
              key: "balance",
              label: "Balance",
              value: (r) => r.balance,
              numeric: true,
              total: true,
              render: (r) =>
                r.group ? (
                  ""
                ) : (
                  <Link to={`/ledger?account=${r.code}`}>
                    {r.balance ? r.balance.toLocaleString("en-PK") : "—"}
                  </Link>
                ),
            },
          ]}
          onTotal={() => navigate("/ledger")}
        />
      )}
    </section>
  );
}
