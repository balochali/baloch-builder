import { describe, it, expect } from "vitest";
import { validatePosting } from "./journal";
import {
  balanceSheet,
  entryBook,
  entryLines,
  entrySchema,
  landSaleLines,
  profitAndLoss,
  trialBalance,
  validateBooks,
  type MoneyContext,
} from "./money";

const owner = "00000000-0000-4000-8000-000000000001";
const party = "00000000-0000-4000-8000-000000000002";
const ctx: MoneyContext = {
  ownerId: owner,
  books: { "1000": "company", "1010": "company", "8000": "personal", "8010": "personal" },
};
const book = (code: string) => (code.startsWith("8") ? "personal" : "company");
const check = (input: unknown) => {
  const e = entrySchema.parse(input);
  const lines = entryLines(e, ctx);
  validatePosting(lines);
  validateBooks(lines, book);
  return { e, lines };
};

describe("general entries", () => {
  it("posts an expense against the paying account", () => {
    const { lines } = check({
      kind: "expense",
      date: "2026-12-01",
      amount: 5000,
      expenseAccount: "5000",
      paidFrom: "1010",
    });
    expect(lines.map((l) => [l.accountCode, l.debit, l.credit])).toEqual([
      ["5000", 5000, 0],
      ["1010", 0, 5000],
    ]);
  });
  it("tags bills and payments with the supplier", () => {
    const bill = check({
      kind: "bill",
      date: "2026-12-01",
      amount: 900,
      expenseAccount: "5200",
      partyId: party,
    });
    expect(bill.lines[1]).toMatchObject({ accountCode: "2000", credit: 900, partyId: party });
    const pay = check({
      kind: "pay_party",
      date: "2026-12-02",
      amount: 900,
      partyId: party,
      paidFrom: "1000",
    });
    expect(pay.lines[0]).toMatchObject({ accountCode: "2000", debit: 900, partyId: party });
  });
  it("requires a party when collecting a receivable", () => {
    const e = entrySchema.parse({
      kind: "receive",
      date: "2026-12-01",
      amount: 10,
      depositTo: "1010",
      against: "receivable",
    });
    expect(() => entryLines(e, ctx)).toThrow(/who paid/);
  });
  it("bridges business-to-personal transfers through owner drawings", () => {
    const { e, lines } = check({
      kind: "transfer",
      date: "2026-12-01",
      amount: 700,
      from: "1010",
      to: "8010",
    });
    expect(entryBook(e, ctx)).toBe("personal");
    expect(lines.find((l) => l.accountCode === "3100")).toMatchObject({
      debit: 700,
      partnerId: owner,
    });
    expect(lines.find((l) => l.accountCode === "8300")).toMatchObject({ credit: 700 });
  });
  it("bridges personal-to-business transfers through owner capital", () => {
    const { lines } = check({
      kind: "transfer",
      date: "2026-12-01",
      amount: 300,
      from: "8000",
      to: "1000",
    });
    expect(lines.find((l) => l.accountCode === "3000")).toMatchObject({
      credit: 300,
      partnerId: owner,
    });
  });
  it("rejects a transfer to the same account", () => {
    const e = entrySchema.parse({
      kind: "transfer",
      date: "2026-12-01",
      amount: 1,
      from: "1010",
      to: "1010",
    });
    expect(() => entryLines(e, ctx)).toThrow(/different/);
  });
  it("posts opening balances to opening equity", () => {
    const money = check({
      kind: "opening",
      date: "2026-07-01",
      amount: 1000,
      target: "money",
      account: "1010",
    });
    expect(money.lines[1].accountCode).toBe("3900");
    const personal = check({
      kind: "opening",
      date: "2026-07-01",
      amount: 1000,
      target: "money",
      account: "8010",
    });
    expect(personal.lines[1].accountCode).toBe("8300");
    const payable = check({
      kind: "opening",
      date: "2026-07-01",
      amount: 50,
      target: "payable",
      partyId: party,
    });
    expect(payable.lines[1]).toMatchObject({ accountCode: "2000", partyId: party });
  });
});

describe("personal book", () => {
  it("keeps a personal expense paid from personal money inside the personal book", () => {
    const { e, lines } = check({
      kind: "personal_expense",
      date: "2026-12-01",
      amount: 250,
      category: "Medical",
      paidFrom: "8000",
    });
    expect(entryBook(e, ctx)).toBe("personal");
    expect(lines.every((l) => l.accountCode.startsWith("8"))).toBe(true);
  });
  it("records a personal expense paid by the business as an owner drawing", () => {
    const { lines } = check({
      kind: "personal_expense",
      date: "2026-12-01",
      amount: 400,
      category: "Household",
      paidFrom: "1010",
    });
    expect(lines.map((l) => l.accountCode).sort()).toEqual(["1010", "3100", "8300", "8500"]);
  });
  it("tracks Udhaar both ways", () => {
    const given = check({
      kind: "udhaar",
      date: "2026-12-01",
      amount: 100,
      action: "given",
      partyId: party,
      account: "8000",
    });
    expect(given.lines[0]).toMatchObject({ accountCode: "8100", debit: 100 });
    const repaid = check({
      kind: "udhaar",
      date: "2026-12-01",
      amount: 100,
      action: "repaid",
      partyId: party,
      account: "8010",
    });
    expect(repaid.lines[0]).toMatchObject({ accountCode: "8200", debit: 100 });
    const e = entrySchema.parse({
      kind: "udhaar",
      date: "2026-12-01",
      amount: 1,
      action: "given",
      partyId: party,
      account: "1010",
    });
    expect(() => entryLines(e, ctx)).toThrow(/personal/);
  });
  it("rejects a voucher that balances overall but not per book", () => {
    expect(() =>
      validateBooks(
        [
          { accountCode: "1010", debit: 10, credit: 0 },
          { accountCode: "8010", debit: 0, credit: 10 },
        ],
        book,
      ),
    ).toThrow(/each balance/);
  });
});

describe("land resale and reports", () => {
  it("recognises revenue and removes the land at cost", () => {
    const lines = landSaleLines(
      { salePrice: 1500, costBasis: 1000, buyerPartyId: party, projectId: owner },
      "Sale",
    );
    validatePosting(lines);
    expect(lines.map((l) => [l.accountCode, l.debit, l.credit])).toEqual([
      ["1100", 1500, 0],
      ["4200", 0, 1500],
      ["5400", 1000, 0],
      ["1400", 0, 1000],
    ]);
  });
  const rows = [
    { code: "1010", name: "Bank", class: "Asset", debit: 2000, credit: 500 },
    { code: "1400", name: "Land", class: "Asset", debit: 1000, credit: 1000 },
    { code: "2000", name: "Payables", class: "Liability", debit: 0, credit: 200 },
    { code: "3000", name: "Capital", class: "Equity", debit: 0, credit: 1000 },
    { code: "4200", name: "Land sale", class: "Revenue", debit: 0, credit: 1500 },
    { code: "5400", name: "Land cost", class: "Cost of Sales", debit: 1000, credit: 0 },
    { code: "6000", name: "Admin", class: "Expense", debit: 200, credit: 0 },
    { code: "1100", name: "Receivable", class: "Asset", debit: 1500, credit: 1500 },
  ];
  it("balances the trial balance", () => {
    const tb = trialBalance(rows);
    expect(tb.balanced).toBe(true);
    expect(tb.totalDebit).toBe(2700);
  });
  it("computes profit and the balance sheet equation", () => {
    const pl = profitAndLoss(rows);
    expect(pl.grossProfit).toBe(500);
    expect(pl.netProfit).toBe(300);
    const bs = balanceSheet(rows);
    expect(bs.assets.total).toBe(1500);
    expect(bs.equity.earnings).toBe(300);
    expect(bs.balanced).toBe(true);
  });
});
