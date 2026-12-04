import { Link } from "react-router-dom";
import { DataGrid, type GridColumn } from "@/components/grid/DataGrid";
import { useApi } from "@/features/money/MoneyUI";

type PartyRow = {
  id: string;
  name: string;
  type: string;
  phone: string | null;
  receivable: number;
  payable: number;
  advances: number;
  loans: number;
  spent: number;
  entries: number;
};
type SpendingRow = {
  id: string;
  code: string;
  name: string;
  class: string;
  amount: number;
  entries: number;
};
const typeLabels: Record<string, string> = {
  client: "Buyer",
  other: "Other",
  supplier: "Supplier",
  contractor: "Thekedar",
  lender: "Lender",
  seller: "Land seller",
  person: "Person",
};

/** What this project's money was spent on: materials, labour, thekedars and running costs. */
function SpendingByType({ code }: { code: string }) {
  const spending = useApi<Omit<SpendingRow, "id">[]>(`projects/${code}/spending`);
  const data = spending.data?.map((r) => ({ ...r, id: r.code }));
  const error = spending.error;
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading spending…"}</p>;
  const total = data.reduce((sum, r) => sum + r.amount, 0);
  const columns: GridColumn<SpendingRow>[] = [
    { key: "name", label: "Spent on", value: (r) => r.name },
    {
      key: "class",
      label: "Kind",
      value: (r) => (r.class === "Cost of Sales" ? "Building cost" : "Running cost"),
    },
    { key: "amount", label: "Amount", value: (r) => r.amount, numeric: true, total: true },
    {
      key: "share",
      label: "Share of spending",
      value: (r) => (total ? `${Math.round((r.amount / total) * 100)}%` : ""),
    },
    { key: "entries", label: "Entries", value: (r) => r.entries, numeric: true },
  ];
  return (
    <div className="money-card">
      <h3>Spending by type</h3>
      <p className="money-hint">
        Everything spent on this project, grouped by what it was for. Add spending from{" "}
        <Link to="/add-entry">Add Entry</Link> and pick this project.
      </p>
      {data.length ? (
        <DataGrid name="Project spending" columns={columns} rows={data} />
      ) : (
        <p className="money-hint">No spending recorded for this project yet.</p>
      )}
    </div>
  );
}

/** Everyone this project has dealt with, with what is owed each way. */
export function ProjectParties({ code }: { code: string }) {
  const { data, error } = useApi<PartyRow[]>(`projects/${code}/parties`);
  const columns: GridColumn<PartyRow>[] = [
    { key: "name", label: "Name", value: (r) => r.name },
    { key: "type", label: "Type", value: (r) => typeLabels[r.type] ?? r.type },
    { key: "phone", label: "Phone", value: (r) => r.phone ?? "" },
    { key: "spent", label: "Spent with them", value: (r) => r.spent, numeric: true, total: true },
    { key: "payable", label: "We still owe", value: (r) => r.payable, numeric: true, total: true },
    { key: "receivable", label: "Owes us", value: (r) => r.receivable, numeric: true, total: true },
    {
      key: "advances",
      label: "Advance they paid",
      value: (r) => r.advances,
      numeric: true,
      total: true,
    },
    { key: "loans", label: "Loan balance", value: (r) => r.loans, numeric: true, total: true },
    { key: "entries", label: "Entries", value: (r) => r.entries, numeric: true },
  ];
  return (
    <section className="money-section money-page">
      <SpendingByType code={code} />
      <div className="money-card">
        <h3>People we dealt with</h3>
        <p className="money-hint">
          Thekedars, suppliers, buyers and lenders on this project, with what is owed each way. Open{" "}
          <Link to="/parties">Buyers &amp; Suppliers</Link> for full statements.
        </p>
        {data ? (
          <DataGrid name="Project parties" columns={columns} rows={data} />
        ) : (
          <p role={error ? "alert" : "status"}>{error || "Loading…"}</p>
        )}
      </div>
    </section>
  );
}
