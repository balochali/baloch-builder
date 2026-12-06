import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppRouter } from "@/app/router";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const responses: [RegExp, unknown][] = [
  [/\/api\/me$/, { id: "admin", email: "admin@example.test", role: "admin" }],
  [
    /entry-options/,
    {
      accounts: [{ code: "5000", name: "Materials Consumed", class: "Cost of Sales" }],
      parties: [{ id: "p1", name: "Cement Co", type: "supplier" }],
      projects: [{ id: "j1", code: "P-001", name: "Baloch Heights" }],
      moneyAccounts: [
        { code: "1010", name: "Bank", book: "company", kind: "bank" },
        { code: "8010", name: "Personal Bank", book: "personal", kind: "bank" },
      ],
    },
  ],
  [/\/api\/entries/, []],
  [/\/api\/dashboard$/, { finance: true, money: { bank: 0, cash: 0 }, projects: [] }],
  [
    /money-accounts/,
    [
      {
        code: "1010",
        name: "Bank",
        book: "company",
        kind: "bank",
        bankName: "",
        accountTitle: "",
        accountNumber: "",
        notes: "",
        isActive: true,
        isSystem: true,
        balance: 250000,
      },
    ],
  ],
  [/reports\/personal/, { spending: [], income: [], udhaar: [] }],
  [
    /reports\/totals/,
    [
      { code: "1010", name: "Bank", class: "Asset", debit: 1000, credit: 0 },
      { code: "3000", name: "Capital", class: "Equity", debit: 0, credit: 1000 },
    ],
  ],
  [/reports\/by-project/, []],
  [
    /parties\/balances/,
    [
      {
        id: "p1",
        name: "Cement Co",
        type: "client",
        phone: "",
        address: "",
        cnic: "",
        notes: "",
        receivable: 5000,
        payable: 0,
        advances: 0,
        landPayable: 0,
        loans: 0,
        udhaarGiven: 0,
        udhaarTaken: 0,
      },
    ],
  ],
  [/land\/overview/, { parcels: [], finance: true }],
];

it("opens every version 2 money screen from the sidebar", async () => {
  window.location.hash = "#/";
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false })),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const match = responses.find(([pattern]) => pattern.test(url));
      return new Response(JSON.stringify(match ? match[1] : {}));
    }),
  );
  render(<AppRouter />);
  await screen.findByRole("heading", { name: "Dashboard" });
  const open = (name: string) =>
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", {
        name,
      }),
    );
  open("Add Entry");
  expect(await screen.findByRole("heading", { name: "Add Entry" })).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Bill to pay later" })).toBeInTheDocument();
  expect(await screen.findByLabelText("What was it for?")).toBeInTheDocument();
  open("Bank & Cash");
  expect(await screen.findByRole("heading", { name: "Bank & Cash" })).toBeInTheDocument();
  expect((await screen.findAllByText("PKR 250,000")).length).toBeGreaterThan(0);
  open("Personal");
  expect(await screen.findByRole("heading", { name: "Personal" })).toBeInTheDocument();
  expect(
    await screen.findByRole("heading", { name: "Record personal spending" }),
  ).toBeInTheDocument();
  open("Buyers & Suppliers");
  expect(await screen.findByRole("heading", { name: "Buyers & Suppliers" })).toBeInTheDocument();
  expect((await screen.findAllByText(/PKR 5,000/)).length).toBeGreaterThan(0);
  open("Reports");
  expect(await screen.findByRole("heading", { name: "Reports" })).toBeInTheDocument();
  expect(await screen.findByText("Balanced")).toBeInTheDocument();
  open("All Land");
  expect(await screen.findByRole("heading", { name: "All Land" })).toBeInTheDocument();
  expect(await screen.findByText("Land parcels")).toBeInTheDocument();
});
