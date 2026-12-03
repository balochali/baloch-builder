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
const typeLabels: Record<string, string> = {
  client: "Client",
  other: "Other",
  supplier: "Supplier",
  contractor: "Contractor",
  lender: "Lender",
  seller: "Land seller",
  person: "Person",
};

/** Everyone this project has dealt with, with what is owed each way. */
export function ProjectParties({ code }: { code: string }) {
  const { data, error } = useApi<PartyRow[]>(`projects/${code}/parties`);
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading parties…"}</p>;
  const columns: GridColumn<PartyRow>[] = [
    { key: "name", label: "Name", value: (r) => r.name },
    { key: "type", label: "Type", value: (r) => typeLabels[r.type] ?? r.type },
    { key: "phone", label: "Phone", value: (r) => r.phone ?? "" },
    { key: "receivable", label: "Owes us", value: (r) => r.receivable, numeric: true, total: true },
    { key: "payable", label: "We owe", value: (r) => r.payable, numeric: true, total: true },
    {
      key: "advances",
      label: "Advances held",
      value: (r) => r.advances,
      numeric: true,
      total: true,
    },
    { key: "loans", label: "Loan balance", value: (r) => r.loans, numeric: true, total: true },
    { key: "spent", label: "Costs booked", value: (r) => r.spent, numeric: true, total: true },
    { key: "entries", label: "Entries", value: (r) => r.entries, numeric: true },
  ];
  return (
    <section className="money-section money-page">
      <p className="money-hint">
        Clients, suppliers, contractors and lenders with entries in this project. Balances count
        every entry that touches the project. Open <Link to="/parties">Parties</Link> for full
        statements.
      </p>
      <DataGrid name="Project parties" columns={columns} rows={data} />
    </section>
  );
}
