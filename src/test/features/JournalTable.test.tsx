import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { JournalRow } from "@baloch/shared";
import { JournalTable } from "@/features/projects/FundingUI";

it("shows an entry as one row and one card, and groups its lines in the table and shows its narration only once", () => {
  const base = {
    voucherId: "JV-0001",
    date: "2026-11-08",
    narration: "Partner contribution",
    status: "posted",
    type: "regular",
  } as const;
  const lines: JournalRow[] = [
    { ...base, id: "one", accountCode: "1010", accountName: "Bank", debit: 10000, credit: 0 },
    { ...base, id: "two", accountCode: "3000", accountName: "Capital", debit: 0, credit: 10000 },
  ];
  render(
    <MemoryRouter>
      <JournalTable lines={lines} />
    </MemoryRouter>,
  );
  // Plain table: one row per entry, with where the money came from and went to.
  expect(screen.getAllByText(/Partner contribution/)).toHaveLength(1);
  expect(screen.getByRole("columnheader", { name: /Came from/ })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: /Went to/ })).toBeInTheDocument();
  // Cards view: one card for the whole entry, with both sides.
  fireEvent.click(screen.getByRole("button", { name: /Cards/ }));
  expect(screen.getAllByText(/Partner contribution/)).toHaveLength(1);
  expect(document.querySelectorAll(".mf-side-title")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: /Accountant/ }));
  const group = screen.getByRole("switch", { name: "Group lines by entry" });
  expect(group).toBeChecked();
  expect(screen.getAllByText(/Partner contribution/)).toHaveLength(1);
  expect(screen.getAllByText(/Balanced/)).toHaveLength(1);
  fireEvent.click(group);
  expect(screen.getAllByText(/Partner contribution/)).toHaveLength(1);
});
