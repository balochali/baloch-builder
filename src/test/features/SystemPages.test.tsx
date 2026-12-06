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
    /\/api\/dashboard$/,
    {
      finance: true,
      money: { bank: 750000, cash: 12000 },
      receivables: 40000,
      payables: 0,
      advances: 0,
      loans: 0,
      landHeld: 0,
      month: { from: "2026-12-01", revenue: 90000, costs: 30000 },
      units: { total: 10, sold: 4 },
      overdue: [
        {
          projectCode: "P-001",
          projectName: "Baloch Heights",
          customer: "Ahmed",
          label: "Instalment 2",
          dueDate: "2026-11-01",
          amount: 25000,
        },
      ],
      recent: [],
      projects: [
        {
          id: "j1",
          code: "P-001",
          name: "Baloch Heights",
          draft: false,
          status: "Construction",
          type: null,
          revenue: 90000,
          costs: 30000,
          cash: 5000,
        },
      ],
    },
  ],
  [
    /settings\/company/,
    {
      profile: {
        companyName: "Baloch Builders",
        administratorName: "Ali",
        address: "",
        phone: "",
        email: "",
        taxNumber: "",
      },
      lockDate: "2026-06-30",
    },
  ],
  [
    /\/api\/users$/,
    [
      {
        id: "u1",
        username: "ali",
        email: "ali@example.test",
        role: "admin",
        active: true,
        twoFactor: false,
        createdAt: "2026-01-01",
      },
    ],
  ],
  [
    /partners\/summary/,
    [
      {
        id: "x",
        projectCode: "P-001",
        projectName: "Baloch Heights",
        partnerId: "m1",
        partnerName: "Karim",
        committed: 1000000,
        contributed: 600000,
        returned: 0,
        netCapital: 600000,
        sharePercent: 40,
        shareBasis: "Agreed share",
        projectProfit: 100000,
        profitShare: 40000,
        distributed: 0,
        undistributed: 40000,
      },
    ],
  ],
  [/land\/purchases/, []],
  [/land\/overview/, { parcels: [], finance: true }],
  [/\/api\/documents/, []],
  [/\/api\/projects/, []],
];

it("opens the version 3 screens: dashboard, settings, partners and land documents", async () => {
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
  expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  expect(await screen.findByText("PKR 750,000")).toBeInTheDocument();
  expect(screen.getByText("4 of 10")).toBeInTheDocument();
  expect(screen.getByText(/Instalment 2/)).toBeInTheDocument();
  expect(screen.getByText("PKR 60,000")).toBeInTheDocument();
  const nav = () => within(screen.getByRole("navigation", { name: "Main navigation" }));
  fireEvent.click(nav().getByRole("link", { name: "Settings" }));
  expect(await screen.findByRole("heading", { name: "Company profile" })).toBeInTheDocument();
  expect(screen.getByDisplayValue("Baloch Builders")).toBeInTheDocument();
  const tabs = () => within(screen.getByRole("navigation", { name: "Settings sections" }));
  fireEvent.click(tabs().getByRole("link", { name: "Users" }));
  expect(await screen.findByText("ali@example.test")).toBeInTheDocument();
  fireEvent.click(tabs().getByRole("link", { name: "Closing" }));
  expect((await screen.findAllByText("30 Jun 2026")).length).toBeGreaterThan(0);
  fireEvent.click(tabs().getByRole("link", { name: "Password" }));
  expect(await screen.findByLabelText(/Current password/i)).toBeInTheDocument();
  fireEvent.click(nav().getByRole("link", { name: "Partners" }));
  fireEvent.click(
    within(await screen.findByRole("navigation", { name: "Partners sections" })).getByRole("link", {
      name: "Profit Share",
    }),
  );
  expect(await screen.findByText("Agreed share")).toBeInTheDocument();
  fireEvent.click(nav().getByRole("link", { name: "All Land" }));
  fireEvent.click(
    within(await screen.findByRole("navigation", { name: /All Land.*sections/ })).getByRole(
      "link",
      {
        name: "Documents",
      },
    ),
  );
  expect(await screen.findByText("No documents yet.")).toBeInTheDocument();
});
