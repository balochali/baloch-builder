import { z } from "zod";
import type { PostingLine } from "./journal";

export type Book = "company" | "personal";
const id = z.string().uuid();
const code = z.string().regex(/^\d{4}$/, "Select an account.");
const amount = z
  .number()
  .int("Use whole rupees.")
  .positive("Enter an amount above zero.")
  .max(1e12);
const date = z.string().date();
const memo = z.string().trim().max(500).default("");
const reference = z.string().trim().max(120).default("");
const project = id.nullable().default(null);

export const personalCategories = [
  "Household",
  "Food & groceries",
  "Children & education",
  "Medical",
  "Travel & fuel",
  "Utilities",
  "Family & gifts",
  "Charity",
  "Other",
] as const;
export const depositCategories = [
  "Salary / drawings",
  "Rent received",
  "Profit received",
  "Gift",
  "Other income",
] as const;
export const udhaarActions = ["given", "taken", "received_back", "repaid"] as const;
export const udhaarLabels: Record<(typeof udhaarActions)[number], string> = {
  given: "Udhaar given",
  taken: "Udhaar taken",
  received_back: "Udhaar received back",
  repaid: "Udhaar repaid",
};

export const journalLineInput = z.object({
  accountCode: code,
  debit: z.number().int().nonnegative().max(1e12),
  credit: z.number().int().nonnegative().max(1e12),
  projectId: project,
  partyId: id.nullable().default(null),
  memo,
});

export const entrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("expense"),
    date,
    amount,
    expenseAccount: code,
    paidFrom: code,
    projectId: project,
    partyId: id.nullable().default(null),
    memo,
    reference,
  }),
  z.object({
    kind: z.literal("bill"),
    date,
    amount,
    expenseAccount: code,
    partyId: id,
    projectId: project,
    memo,
    reference,
  }),
  z.object({
    kind: z.literal("pay_party"),
    date,
    amount,
    partyId: id,
    paidFrom: code,
    projectId: project,
    memo,
    reference,
  }),
  z.object({
    kind: z.literal("receive"),
    date,
    amount,
    depositTo: code,
    against: z.enum(["receivable", "other_income"]),
    partyId: id.nullable().default(null),
    projectId: project,
    memo,
    reference,
  }),
  z.object({
    kind: z.literal("transfer"),
    date,
    amount,
    from: code,
    to: code,
    projectId: project,
    memo,
    reference,
  }),
  z.object({
    kind: z.literal("opening"),
    date,
    amount,
    target: z.enum(["money", "receivable", "payable"]),
    account: code.optional(),
    partyId: id.optional(),
    memo,
  }),
  z.object({
    kind: z.literal("journal"),
    date,
    memo: z.string().trim().min(1, "Describe this journal entry.").max(500),
    reference,
    lines: z.array(journalLineInput).min(2).max(50),
  }),
  z.object({
    kind: z.literal("personal_expense"),
    date,
    amount,
    category: z.enum(personalCategories),
    paidFrom: code,
    memo,
    reference,
  }),
  z.object({
    kind: z.literal("personal_deposit"),
    date,
    amount,
    source: z.enum(["income", "opening"]),
    category: z.enum(depositCategories).default("Other income"),
    depositTo: code,
    memo,
    reference,
  }),
  z.object({
    kind: z.literal("udhaar"),
    date,
    amount,
    action: z.enum(udhaarActions),
    partyId: id,
    account: code,
    memo,
  }),
]);
export type EntryInput = z.infer<typeof entrySchema>;
export type EntryKind = EntryInput["kind"];
export const personalKinds: EntryKind[] = ["personal_expense", "personal_deposit", "udhaar"];
export const entryKindLabels: Record<EntryKind, string> = {
  expense: "Expense paid",
  bill: "Bill on credit",
  pay_party: "Payment to party",
  receive: "Money received",
  transfer: "Transfer",
  opening: "Opening balance",
  journal: "Journal entry",
  personal_expense: "Personal expense",
  personal_deposit: "Personal deposit",
  udhaar: "Udhaar",
};

/** Account codes the line builder uses. */
export const ACC = {
  receivable: "1100",
  land: "1400",
  payable: "2000",
  ownerCapital: "3000",
  drawings: "3100",
  opening: "3900",
  landRevenue: "4200",
  otherIncome: "4900",
  landCost: "5400",
  udhaarGiven: "8100",
  udhaarTaken: "8200",
  personalCapital: "8300",
  personalIncome: "8400",
  personalExpense: "8500",
} as const;

export type MoneyContext = {
  /** Book of each money (cash/bank) account involved. */
  books: Record<string, Book>;
  ownerId: string;
};

const dr = (accountCode: string, value: number, extra: Partial<PostingLine> = {}): PostingLine => ({
  accountCode,
  debit: value,
  credit: 0,
  ...extra,
});
const cr = (accountCode: string, value: number, extra: Partial<PostingLine> = {}): PostingLine => ({
  accountCode,
  debit: 0,
  credit: value,
  ...extra,
});

/** Lines that move money between two money accounts, bridging the books through owner equity. */
export function moveLines(
  from: string,
  to: string,
  value: number,
  ctx: MoneyContext,
  tag: Partial<PostingLine> = {},
): PostingLine[] {
  const a = ctx.books[from],
    b = ctx.books[to];
  if (!a || !b) throw new Error("Select valid cash or bank accounts.");
  if (from === to) throw new Error("Choose two different accounts.");
  const lines = [cr(from, value, tag), dr(to, value, tag)];
  if (a === b) return lines;
  const owner = { ...tag, partnerId: ctx.ownerId };
  // Business to personal is an owner drawing; personal to business is owner capital.
  return a === "company"
    ? [...lines, dr(ACC.drawings, value, owner), cr(ACC.personalCapital, value, tag)]
    : [...lines, dr(ACC.personalCapital, value, tag), cr(ACC.ownerCapital, value, owner)];
}

/** Lines for paying a personal cost from either book. */
function personalSpend(debit: PostingLine, from: string, value: number, ctx: MoneyContext) {
  const book = ctx.books[from];
  if (!book) throw new Error("Select a valid cash or bank account.");
  if (book === "personal") return [debit, cr(from, value, { memo: debit.memo })];
  return [
    debit,
    cr(ACC.personalCapital, value, { memo: debit.memo }),
    dr(ACC.drawings, value, { partnerId: ctx.ownerId, memo: debit.memo }),
    cr(from, value, { memo: debit.memo }),
  ];
}

export function entryBook(e: EntryInput, ctx: MoneyContext): Book {
  if (personalKinds.includes(e.kind)) return "personal";
  if (e.kind === "transfer" && (ctx.books[e.from] === "personal" || ctx.books[e.to] === "personal"))
    return "personal";
  return "company";
}

export function entryAmount(e: EntryInput) {
  return e.kind === "journal" ? e.lines.reduce((s, l) => s + l.debit, 0) : e.amount;
}

export function entryLines(e: EntryInput, ctx: MoneyContext): PostingLine[] {
  const tag = (extra: Partial<PostingLine> = {}) => ({
    memo: e.memo,
    ...("projectId" in e && e.projectId ? { projectId: e.projectId } : {}),
    ...extra,
  });
  switch (e.kind) {
    case "expense":
      return [
        dr(e.expenseAccount, e.amount, tag(e.partyId ? { partyId: e.partyId } : {})),
        cr(e.paidFrom, e.amount, tag()),
      ];
    case "bill":
      return [
        dr(e.expenseAccount, e.amount, tag()),
        cr(ACC.payable, e.amount, tag({ partyId: e.partyId })),
      ];
    case "pay_party":
      return [
        dr(ACC.payable, e.amount, tag({ partyId: e.partyId })),
        cr(e.paidFrom, e.amount, tag()),
      ];
    case "receive":
      if (e.against === "receivable" && !e.partyId) throw new Error("Select who paid this money.");
      return [
        dr(e.depositTo, e.amount, tag()),
        e.against === "receivable"
          ? cr(ACC.receivable, e.amount, tag({ partyId: e.partyId! }))
          : cr(ACC.otherIncome, e.amount, tag(e.partyId ? { partyId: e.partyId } : {})),
      ];
    case "transfer":
      return moveLines(e.from, e.to, e.amount, ctx, tag());
    case "opening": {
      if (e.target === "money") {
        if (!e.account) throw new Error("Select the cash or bank account.");
        const book = ctx.books[e.account];
        if (!book) throw new Error("Select a valid cash or bank account.");
        return [
          dr(e.account, e.amount, tag()),
          cr(book === "company" ? ACC.opening : ACC.personalCapital, e.amount, tag()),
        ];
      }
      if (!e.partyId) throw new Error("Select the party.");
      return e.target === "receivable"
        ? [
            dr(ACC.receivable, e.amount, tag({ partyId: e.partyId })),
            cr(ACC.opening, e.amount, tag()),
          ]
        : [
            dr(ACC.opening, e.amount, tag()),
            cr(ACC.payable, e.amount, tag({ partyId: e.partyId })),
          ];
    }
    case "journal":
      return e.lines.map((l) => ({
        accountCode: l.accountCode,
        debit: l.debit,
        credit: l.credit,
        memo: l.memo || e.memo,
        ...(l.projectId ? { projectId: l.projectId } : {}),
        ...(l.partyId ? { partyId: l.partyId } : {}),
      }));
    case "personal_expense":
      return personalSpend(
        dr(ACC.personalExpense, e.amount, { memo: e.memo || e.category }),
        e.paidFrom,
        e.amount,
        ctx,
      );
    case "personal_deposit":
      if (ctx.books[e.depositTo] !== "personal")
        throw new Error("Deposits go into a personal cash or bank account.");
      return [
        dr(e.depositTo, e.amount, { memo: e.memo }),
        cr(e.source === "income" ? ACC.personalIncome : ACC.personalCapital, e.amount, {
          memo: e.memo || e.category,
        }),
      ];
    case "udhaar": {
      if (ctx.books[e.account] !== "personal")
        throw new Error("Udhaar uses a personal cash or bank account.");
      const p = { partyId: e.partyId, memo: e.memo };
      return {
        given: [dr(ACC.udhaarGiven, e.amount, p), cr(e.account, e.amount, p)],
        taken: [dr(e.account, e.amount, p), cr(ACC.udhaarTaken, e.amount, p)],
        received_back: [dr(e.account, e.amount, p), cr(ACC.udhaarGiven, e.amount, p)],
        repaid: [dr(ACC.udhaarTaken, e.amount, p), cr(e.account, e.amount, p)],
      }[e.action];
    }
  }
}

/** Every book a voucher touches must balance on its own. */
export function validateBooks(lines: PostingLine[], bookOf: (code: string) => Book | undefined) {
  const totals = new Map<Book, bigint>();
  for (const l of lines) {
    const book = bookOf(l.accountCode);
    if (!book) throw new Error(`Account ${l.accountCode} does not exist.`);
    totals.set(book, (totals.get(book) ?? 0n) + BigInt(l.debit) - BigInt(l.credit));
  }
  if ([...totals.values()].some((v) => v !== 0n))
    throw new Error("Company and personal amounts must each balance.");
}

// ---------- Land resale ----------
export const landSaleSchema = z.object({
  parcelId: id,
  buyerPartyId: id,
  saleDate: date,
  salePrice: amount,
  notes: z.string().trim().max(2000).default(""),
  receivedNow: z.number().int().nonnegative().max(1e12).default(0),
  depositTo: code.optional(),
  reference,
});
export const landSaleReceiptSchema = z.object({
  receivedOn: date,
  amount,
  depositTo: code,
  reference,
  notes: z.string().trim().max(2000).default(""),
});
export type LandSaleInput = z.infer<typeof landSaleSchema>;

export function landSaleLines(
  d: { salePrice: number; costBasis: number; buyerPartyId: string; projectId: string },
  memo: string,
): PostingLine[] {
  const tag = { projectId: d.projectId, memo };
  return [
    dr(ACC.receivable, d.salePrice, { ...tag, partyId: d.buyerPartyId }),
    cr(ACC.landRevenue, d.salePrice, tag),
    ...(d.costBasis > 0
      ? [dr(ACC.landCost, d.costBasis, tag), cr(ACC.land, d.costBasis, tag)]
      : []),
  ];
}

// ---------- Reports ----------
export const reportClasses = [
  "Asset",
  "Liability",
  "Equity",
  "Revenue",
  "Cost of Sales",
  "Expense",
] as const;
export type ReportClass = (typeof reportClasses)[number];
export type AccountTotal = {
  code: string;
  name: string;
  class: string;
  debit: number;
  credit: number;
};
/** Positive when the account carries its normal balance. */
export const naturalBalance = (a: Pick<AccountTotal, "class" | "debit" | "credit">) =>
  ["Asset", "Cost of Sales", "Expense"].includes(a.class) ? a.debit - a.credit : a.credit - a.debit;

export function trialBalance(rows: AccountTotal[]) {
  const lines = rows
    .map((r) => {
      const net = r.debit - r.credit;
      return { ...r, balanceDebit: net > 0 ? net : 0, balanceCredit: net < 0 ? -net : 0 };
    })
    .filter((r) => r.debit || r.credit);
  const totalDebit = lines.reduce((s, r) => s + r.balanceDebit, 0);
  const totalCredit = lines.reduce((s, r) => s + r.balanceCredit, 0);
  return { lines, totalDebit, totalCredit, balanced: totalDebit === totalCredit };
}

export function profitAndLoss(rows: AccountTotal[]) {
  const section = (cls: ReportClass) => {
    const lines = rows
      .filter((r) => r.class === cls && (r.debit || r.credit))
      .map((r) => ({ code: r.code, name: r.name, amount: naturalBalance(r) }));
    return { lines, total: lines.reduce((s, l) => s + l.amount, 0) };
  };
  const revenue = section("Revenue"),
    costOfSales = section("Cost of Sales"),
    expenses = section("Expense");
  const grossProfit = revenue.total - costOfSales.total;
  return { revenue, costOfSales, expenses, grossProfit, netProfit: grossProfit - expenses.total };
}

export function balanceSheet(rows: AccountTotal[]) {
  const section = (cls: ReportClass) => {
    const lines = rows
      .filter((r) => r.class === cls && r.debit !== r.credit)
      .map((r) => ({ code: r.code, name: r.name, amount: naturalBalance(r) }));
    return { lines, total: lines.reduce((s, l) => s + l.amount, 0) };
  };
  const assets = section("Asset"),
    liabilities = section("Liability"),
    equity = section("Equity");
  const earnings = profitAndLoss(rows).netProfit;
  const equityTotal = equity.total + earnings;
  return {
    assets,
    liabilities,
    equity: { ...equity, earnings, total: equityTotal },
    totalLiabilitiesAndEquity: liabilities.total + equityTotal,
    balanced: assets.total === liabilities.total + equityTotal,
  };
}

export type MoneyAccount = {
  code: string;
  name: string;
  book: Book;
  kind: "cash" | "bank";
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  notes: string;
  isActive: boolean;
  isSystem: boolean;
  balance: number;
};
export type GeneralEntry = {
  id: string;
  kind: EntryKind;
  book: Book;
  date: string;
  amount: number;
  data: EntryInput;
  voucherId: string;
  status: "posted" | "void";
  description: string;
  partyName: string | null;
  projectName: string | null;
};
export type PartyBalance = {
  id: string;
  name: string;
  type: string;
  phone: string;
  address: string;
  cnic: string;
  notes: string;
  receivable: number;
  payable: number;
  advances: number;
  landPayable: number;
  loans: number;
  udhaarGiven: number;
  udhaarTaken: number;
};
