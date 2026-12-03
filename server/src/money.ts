import type pg from "pg";
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  can,
  entryAmount,
  entryBook,
  entryKindLabels,
  entryLines,
  entrySchema,
  udhaarLabels,
  validateBooks,
  type Book,
  type EntryInput,
  type MoneyContext,
} from "@baloch/shared";
import { audit, pool, transaction } from "./db";
import { accountingError as fail, postVoucher, voidVoucher } from "./journal";

const active = "v.status='posted' AND v.reversal_of IS NULL";
const uuid = z.string().uuid();
const accountCode = z.string().regex(/^\d{4}$/);
const actorId = (r: FastifyRequest) => r.actor!.id;
const mayPersonal = (r: FastifyRequest) => can(r.actor!.role, "personal");
const requireBook = (r: FastifyRequest, book: Book) => {
  if (book === "personal" && !mayPersonal(r))
    throw fail("Only the administrator can see or change personal records.", 403);
};
const bookQuery = (r: FastifyRequest) =>
  z.object({ book: z.enum(["company", "personal"]).default("company") }).parse(r.query).book;

type AccountInfo = {
  code: string;
  name: string;
  class: string;
  book: Book;
  isActive: boolean;
  kind: "cash" | "bank" | null;
};
export async function accountMap(client: Pick<pg.PoolClient, "query">) {
  const { rows } = await client.query(
    `SELECT a.code,a.name,a.class,a.book,a.is_active AS "isActive",m.kind FROM accounts a LEFT JOIN money_accounts m ON m.code=a.code`,
  );
  return new Map<string, AccountInfo>(rows.map((r: AccountInfo) => [r.code, r]));
}
async function ownerId(client: Pick<pg.PoolClient, "query">) {
  const owner = (await client.query("SELECT id FROM partners WHERE role='Owner'")).rows[0];
  if (!owner) throw fail("The Owner partner record is missing.");
  return owner.id as string;
}
export async function moneyContext(client: Pick<pg.PoolClient, "query">) {
  const accounts = await accountMap(client);
  const books: MoneyContext["books"] = {};
  for (const a of accounts.values()) if (a.kind && a.isActive) books[a.code] = a.book;
  return { accounts, ctx: { books, ownerId: await ownerId(client) } };
}
export async function accountBalance(client: Pick<pg.PoolClient, "query">, code: string) {
  const row = (
    await client.query(
      `SELECT coalesce(sum(l.debit-l.credit),0) AS balance FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id WHERE ${active} AND l.account_code=$1`,
      [code],
    )
  ).rows[0];
  return Number(row.balance);
}
/** Cash cannot go below zero; banks may be overdrawn. */
export async function checkCash(
  client: Pick<pg.PoolClient, "query">,
  accounts: Map<string, AccountInfo>,
  lines: { accountCode: string; debit: number; credit: number }[],
) {
  const net = new Map<string, number>();
  for (const l of lines) net.set(l.accountCode, (net.get(l.accountCode) ?? 0) + l.debit - l.credit);
  for (const [code, change] of net) {
    const a = accounts.get(code);
    if (a?.kind !== "cash" || change >= 0) continue;
    const balance = await accountBalance(client, code);
    if (balance + change < 0)
      throw fail(
        `Not enough money in ${a.name}. Available: PKR ${balance.toLocaleString("en-PK")}.`,
        409,
      );
  }
}

function describe(e: EntryInput, names: Map<string, string>, party: string | null) {
  const n = (code: string) => names.get(code) ?? code;
  const who = party ? ` · ${party}` : "";
  switch (e.kind) {
    case "expense":
      return `${n(e.expenseAccount)} paid from ${n(e.paidFrom)}${who}`;
    case "bill":
      return `${n(e.expenseAccount)} bill${who}`;
    case "pay_party":
      return `Paid${who} from ${n(e.paidFrom)}`;
    case "receive":
      return `${e.against === "receivable" ? "Collected" : "Other income"}${who} into ${n(e.depositTo)}`;
    case "transfer":
      return `${n(e.from)} → ${n(e.to)}`;
    case "opening":
      return e.target === "money"
        ? `Opening balance: ${n(e.account ?? "")}`
        : `Opening ${e.target}${who}`;
    case "journal":
      return e.memo;
    case "personal_expense":
      return `${e.category} from ${n(e.paidFrom)}`;
    case "personal_deposit":
      return `${e.source === "opening" ? "Opening balance" : e.category} into ${n(e.depositTo)}`;
    case "udhaar":
      return `${udhaarLabels[e.action]}${who}`;
  }
}

async function validateEntry(
  client: pg.PoolClient,
  e: EntryInput,
  accounts: Map<string, AccountInfo>,
  book: Book,
) {
  const money = (code: string, wanted?: Book) => {
    const a = accounts.get(code);
    if (!a?.kind || !a.isActive) throw fail("Select an active cash or bank account.");
    if (wanted && a.book !== wanted)
      throw fail(
        wanted === "company"
          ? "Use a business cash or bank account for this entry."
          : "Use a personal cash or bank account for this entry.",
      );
  };
  const expense = (code: string) => {
    const a = accounts.get(code);
    if (
      !a ||
      !a.isActive ||
      a.book !== "company" ||
      !["Expense", "Cost of Sales"].includes(a.class)
    )
      throw fail("Select an expense or cost account.");
  };
  const party = async (partyId: string | null | undefined) => {
    if (partyId && !(await client.query("SELECT 1 FROM parties WHERE id=$1", [partyId])).rowCount)
      throw fail("Select a valid party.");
  };
  const project = async (projectId: string | null | undefined) => {
    if (
      projectId &&
      !(await client.query("SELECT 1 FROM projects WHERE id=$1", [projectId])).rowCount
    )
      throw fail("Select a valid project.");
  };
  switch (e.kind) {
    case "expense":
      expense(e.expenseAccount);
      money(e.paidFrom, "company");
      break;
    case "bill":
      expense(e.expenseAccount);
      break;
    case "pay_party":
      money(e.paidFrom, "company");
      break;
    case "receive":
      money(e.depositTo, "company");
      break;
    case "transfer":
      money(e.from);
      money(e.to);
      break;
    case "opening":
      if (e.target === "money") money(e.account ?? "");
      break;
    case "journal":
      for (const l of e.lines) {
        const a = accounts.get(l.accountCode);
        if (!a || !a.isActive || a.book !== "company")
          throw fail(`Account ${l.accountCode} is not an active company account.`);
        await party(l.partyId);
        await project(l.projectId);
      }
      break;
    case "personal_expense":
      money(e.paidFrom);
      break;
    case "personal_deposit":
      money(e.depositTo, "personal");
      break;
    case "udhaar":
      money(e.account, "personal");
      break;
  }
  if ("partyId" in e) await party(e.partyId);
  if ("projectId" in e) await project(e.projectId);
  if (book === "personal" && "projectId" in e && e.projectId && e.kind === "transfer")
    throw fail("Personal transfers are not linked to a project.");
}

const entrySelect = `SELECT e.id,e.kind,e.book,e.entry_date::text AS date,e.amount,e.data,e.voucher_id AS "voucherId",e.status,
 p.name AS "partyName",j.name AS "projectName"
 FROM money_entries e LEFT JOIN parties p ON p.id=(e.data->>'partyId')::uuid LEFT JOIN projects j ON j.id=(e.data->>'projectId')::uuid`;

export async function postEntry(
  client: pg.PoolClient,
  input: unknown,
  options: { mayPersonal: boolean; replaceId?: string; reason?: string },
) {
  const e = entrySchema.parse(input);
  await client.query("SELECT pg_advisory_xact_lock(782111)");
  const { accounts, ctx } = await moneyContext(client);
  const book = entryBook(e, ctx);
  if (book === "personal" && !options.mayPersonal)
    throw fail("Only the administrator can record personal money.", 403);
  let previous: { id: string; voucher_id: string; book: Book } | undefined;
  if (options.replaceId) {
    previous = (
      await client.query(
        "SELECT id,voucher_id,book,status FROM money_entries WHERE id=$1 FOR UPDATE",
        [options.replaceId],
      )
    ).rows.find((r) => r.status === "posted");
    if (!previous) throw fail("This entry changed or was voided. Refresh and try again.", 409);
    if (previous.book === "personal" && !options.mayPersonal)
      throw fail("Only the administrator can change personal records.", 403);
    await voidVoucher(client, previous.voucher_id, options.reason ?? "Entry edited");
    await client.query("SELECT void_money_entry($1)", [previous.id]);
  }
  await validateEntry(client, e, accounts, book);
  let lines;
  try {
    lines = entryLines(e, ctx);
    validateBooks(lines, (code) => accounts.get(code)?.book);
  } catch (error) {
    throw fail(error instanceof Error ? error.message : String(error));
  }
  await checkCash(client, accounts, lines);
  const id = randomUUID();
  const names = new Map([...accounts.values()].map((a) => [a.code, a.name]));
  const partyName =
    "partyId" in e && e.partyId
      ? ((await client.query("SELECT name FROM parties WHERE id=$1", [e.partyId])).rows[0]?.name ??
        null)
      : null;
  const voucherId = await postVoucher(client, {
    date: e.date,
    projectId: "projectId" in e && e.projectId ? e.projectId : undefined,
    narration: `${entryKindLabels[e.kind]}: ${describe(e, names, partyName)}${"reference" in e && e.reference ? ` (Ref ${e.reference})` : ""}`,
    type: e.kind === "journal" || e.kind === "opening" ? "adjustment" : "regular",
    source: { module: "money_entry", refId: id },
    lines,
  });
  await client.query(
    "INSERT INTO money_entries(id,kind,book,entry_date,amount,data,voucher_id,replaces_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [id, e.kind, book, e.date, entryAmount(e), JSON.stringify(e), voucherId, previous?.id ?? null],
  );
  const actor = (await client.query("SELECT nullif(current_setting('app.actor_id',true),'') AS id"))
    .rows[0].id;
  await audit(
    actor,
    previous ? "entry.replaced" : "entry.posted",
    "money_entries",
    id,
    { voucherId },
    client,
  );
  return { id, voucherId, book };
}

/** Run queries one after another; the test harness shares a single client. */
async function sequential<T>(queries: (() => Promise<T>)[]) {
  const results: T[] = [];
  for (const q of queries) results.push(await q());
  return results;
}

export function registerMoney(app: FastifyInstance) {
  const read = { config: { permission: "ledger" as const } };
  const write = { config: { permission: "postEntries" as const } };

  // ----- Cash and bank accounts -----
  app.get("/api/money-accounts", read, async (r) => {
    const book = bookQuery(r);
    requireBook(r, book);
    const { rows } = await pool.query(
      `SELECT a.code,a.name,a.book,m.kind,m.bank_name AS "bankName",m.account_title AS "accountTitle",m.account_number AS "accountNumber",
       m.notes,a.is_active AS "isActive",a.is_system AS "isSystem",
       coalesce((SELECT sum(l.debit-l.credit) FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id WHERE ${active} AND l.account_code=a.code),0) AS balance
       FROM money_accounts m JOIN accounts a ON a.code=m.code WHERE a.book=$1 ORDER BY a.is_active DESC,m.kind DESC,a.code`,
      [book],
    );
    return rows.map((row) => ({ ...row, balance: Number(row.balance) }));
  });
  const accountBody = z.object({
    book: z.enum(["company", "personal"]),
    kind: z.enum(["cash", "bank"]),
    name: z.string().trim().min(1).max(120),
    bankName: z.string().trim().max(120).default(""),
    accountTitle: z.string().trim().max(120).default(""),
    accountNumber: z.string().trim().max(60).default(""),
    notes: z.string().trim().max(500).default(""),
    openingBalance: z.number().int().nonnegative().max(1e12).default(0),
    openingDate: z.string().date().optional(),
  });
  app.post("/api/money-accounts", write, async (r) => {
    const d = accountBody.parse(r.body);
    requireBook(r, d.book);
    return transaction(actorId(r), async (c) => {
      const code = (
        await c.query("SELECT create_money_account($1,$2,$3,$4,$5,$6,$7) AS code", [
          d.book,
          d.kind,
          d.name,
          d.bankName,
          d.accountTitle,
          d.accountNumber,
          d.notes,
        ])
      ).rows[0].code as string;
      await audit(actorId(r), "money_account.created", "accounts", code, d, c);
      if (d.openingBalance > 0)
        await postEntry(
          c,
          {
            kind: "opening",
            target: "money",
            account: code,
            amount: d.openingBalance,
            date: d.openingDate ?? new Date().toISOString().slice(0, 10),
            memo: "Opening balance",
          },
          { mayPersonal: mayPersonal(r) },
        );
      return { code };
    });
  });
  app.put("/api/money-accounts/:code", write, async (r) => {
    const { code } = z.object({ code: accountCode }).parse(r.params);
    const d = accountBody
      .omit({ book: true, kind: true, openingBalance: true, openingDate: true })
      .extend({ isActive: z.boolean() })
      .parse(r.body);
    return transaction(actorId(r), async (c) => {
      const row = (await c.query("SELECT book FROM accounts WHERE code=$1", [code])).rows[0];
      if (!row) throw fail("Account not found.", 404);
      requireBook(r, row.book);
      await c.query("SELECT update_money_account($1,$2,$3,$4,$5,$6,$7)", [
        code,
        d.name,
        d.bankName,
        d.accountTitle,
        d.accountNumber,
        d.notes,
        d.isActive,
      ]);
      await audit(actorId(r), "money_account.updated", "accounts", code, d, c);
      return { ok: true };
    });
  });
  app.get("/api/money-accounts/:code/statement", read, async (r) => {
    const { code } = z.object({ code: accountCode }).parse(r.params);
    const account = (
      await pool.query(
        "SELECT a.code,a.name,a.book,m.kind FROM accounts a JOIN money_accounts m ON m.code=a.code WHERE a.code=$1",
        [code],
      )
    ).rows[0];
    if (!account) throw fail("Account not found.", 404);
    requireBook(r, account.book);
    const { rows } = await pool.query(
      `SELECT l.id,v.id AS "voucherId",v.date::text,v.narration,l.memo,l.debit,l.credit,p.name AS party,j.name AS project
       FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id LEFT JOIN parties p ON p.id=l.party_id LEFT JOIN projects j ON j.id=l.project_id
       WHERE ${active} AND l.account_code=$1 ORDER BY v.date,v.created_at,v.id`,
      [code],
    );
    let running = 0;
    return {
      account,
      lines: rows.map((row) => {
        running += Number(row.debit) - Number(row.credit);
        return { ...row, debit: Number(row.debit), credit: Number(row.credit), balance: running };
      }),
    };
  });

  // ----- General entries -----
  app.get("/api/entry-options", read, async (r) => {
    const personal = mayPersonal(r);
    const [accounts, parties, projects, money] = await sequential([
      () =>
        pool.query(
          `SELECT code,name,class FROM accounts WHERE is_active AND book='company' ORDER BY code`,
        ),
      () =>
        pool.query(
          personal
            ? "SELECT id,name,type FROM parties ORDER BY name"
            : "SELECT id,name,type FROM parties WHERE type<>'person' ORDER BY name",
        ),
      () => pool.query("SELECT id,code,name FROM projects ORDER BY name"),
      () =>
        pool.query(
          `SELECT a.code,a.name,a.book,m.kind FROM money_accounts m JOIN accounts a ON a.code=m.code WHERE a.is_active ${personal ? "" : "AND a.book='company'"} ORDER BY a.book,a.code`,
        ),
    ]);
    return {
      accounts: accounts.rows,
      parties: parties.rows,
      projects: projects.rows,
      moneyAccounts: money.rows,
    };
  });
  app.get("/api/entries", read, async (r) => {
    const q = z
      .object({
        book: z.enum(["company", "personal"]).default("company"),
        kind: z.string().max(40).optional(),
      })
      .parse(r.query);
    requireBook(r, q.book);
    const names = await accountMap(pool);
    const { rows } = await pool.query(
      entrySelect +
        " WHERE e.book=$1 AND ($2::text IS NULL OR e.kind=$2) ORDER BY e.entry_date DESC,e.created_at DESC",
      [q.book, q.kind ?? null],
    );
    const accountNames = new Map([...names.values()].map((a) => [a.code, a.name]));
    return rows.map((row) => ({
      ...row,
      amount: Number(row.amount),
      description: describe(row.data, accountNames, row.partyName),
    }));
  });
  const replaceBody = z.object({
    entry: z.unknown(),
    reason: z.string().trim().max(250).optional(),
  });
  app.post("/api/entries", write, async (r) =>
    transaction(actorId(r), (c) => postEntry(c, r.body, { mayPersonal: mayPersonal(r) })),
  );
  app.put("/api/entries/:entryId", write, async (r) => {
    const { entryId } = z.object({ entryId: uuid }).parse(r.params);
    const body = replaceBody.parse(r.body);
    return transaction(actorId(r), (c) =>
      postEntry(c, body.entry, {
        mayPersonal: mayPersonal(r),
        replaceId: entryId,
        reason: body.reason || "Entry edited",
      }),
    );
  });
  app.post("/api/entries/:entryId/void", write, async (r) => {
    const { entryId } = z.object({ entryId: uuid }).parse(r.params);
    const { reason } = z.object({ reason: z.string().trim().min(1).max(250) }).parse(r.body);
    return transaction(actorId(r), async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(782111)");
      const entry = (await c.query("SELECT * FROM money_entries WHERE id=$1 FOR UPDATE", [entryId]))
        .rows[0];
      if (!entry || entry.status !== "posted") throw fail("This entry is already void.", 409);
      requireBook(r, entry.book);
      const lines = (
        await c.query(
          'SELECT account_code AS "accountCode",debit,credit FROM journal_lines WHERE voucher_id=$1',
          [entry.voucher_id],
        )
      ).rows.map((l) => ({
        accountCode: l.accountCode,
        debit: Number(l.credit),
        credit: Number(l.debit),
      }));
      await checkCash(c, await accountMap(c), lines);
      await voidVoucher(c, entry.voucher_id, reason);
      await c.query("SELECT void_money_entry($1)", [entryId]);
      await audit(actorId(r), "entry.voided", "money_entries", entryId, { reason }, c);
      return { ok: true };
    });
  });

  // ----- Parties -----
  app.get("/api/parties/balances", read, async (r) => {
    const { type } = z.object({ type: z.string().max(20).optional() }).parse(r.query);
    if (type === "person") requireBook(r, "personal");
    const personal = mayPersonal(r);
    const { rows } = await pool.query(
      `SELECT p.id,p.name,p.type,p.phone,p.address,p.cnic,p.notes,
        coalesce(sum(l.debit-l.credit) FILTER (WHERE l.account_code='1100'),0) AS receivable,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE l.account_code='2000'),0) AS payable,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE l.account_code='2200'),0) AS advances,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE l.account_code='2010'),0) AS "landPayable",
        coalesce(sum(l.credit-l.debit) FILTER (WHERE l.account_code='2300'),0) AS loans,
        coalesce(sum(l.debit-l.credit) FILTER (WHERE l.account_code='8100' AND $2),0) AS "udhaarGiven",
        coalesce(sum(l.credit-l.debit) FILTER (WHERE l.account_code='8200' AND $2),0) AS "udhaarTaken"
       FROM parties p LEFT JOIN (journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active}) ON l.party_id=p.id
       WHERE ($1::text IS NULL OR p.type=$1) AND ($2 OR p.type<>'person')
       GROUP BY p.id ORDER BY p.name`,
      [type ?? null, personal],
    );
    return rows.map((row) => ({
      ...row,
      ...Object.fromEntries(
        [
          "receivable",
          "payable",
          "advances",
          "landPayable",
          "loans",
          "udhaarGiven",
          "udhaarTaken",
        ].map((k) => [k, Number(row[k])]),
      ),
    }));
  });
  app.put("/api/parties/:partyId", write, async (r) => {
    const { partyId } = z.object({ partyId: uuid }).parse(r.params);
    const text = z.string().trim().max(500).default("");
    const d = z
      .object({
        name: z.string().trim().min(1).max(500),
        phone: text,
        address: text,
        notes: text,
        cnic: z.string().trim().max(40).default(""),
        second_contact: z.string().trim().max(120).default(""),
      })
      .parse(r.body);
    return transaction(actorId(r), async (c) => {
      const old = (await c.query("SELECT * FROM parties WHERE id=$1 FOR UPDATE", [partyId]))
        .rows[0];
      if (!old) throw fail("Party not found.", 404);
      if (old.type === "person") requireBook(r, "personal");
      const row = (
        await c.query(
          "UPDATE parties SET name=$2,phone=$3,address=$4,notes=$5,cnic=$6,second_contact=$7 WHERE id=$1 RETURNING *",
          [partyId, d.name, d.phone, d.address, d.notes, d.cnic, d.second_contact],
        )
      ).rows[0];
      await audit(actorId(r), "party.updated", "parties", partyId, { old, new: row }, c);
      return row;
    });
  });
  app.get("/api/parties/:partyId/statement", read, async (r) => {
    const { partyId } = z.object({ partyId: uuid }).parse(r.params);
    const party = (await pool.query("SELECT * FROM parties WHERE id=$1", [partyId])).rows[0];
    if (!party) throw fail("Party not found.", 404);
    if (party.type === "person") requireBook(r, "personal");
    const { rows } = await pool.query(
      `SELECT l.id,v.id AS "voucherId",v.date::text,v.narration,l.memo,l.account_code AS "accountCode",a.name AS "accountName",a.book,
        l.debit,l.credit,j.name AS project
       FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id JOIN accounts a ON a.code=l.account_code
       LEFT JOIN projects j ON j.id=l.project_id
       WHERE ${active} AND l.party_id=$1 AND ($2 OR a.book='company') ORDER BY v.date,v.created_at,v.id`,
      [partyId, mayPersonal(r)],
    );
    return {
      party,
      lines: rows.map((row) => ({ ...row, debit: Number(row.debit), credit: Number(row.credit) })),
    };
  });

  // ----- Reports -----
  const range = z.object({
    from: z.string().date().optional(),
    to: z.string().date().optional(),
    asOf: z.string().date().optional(),
    projectId: uuid.optional(),
  });
  const totals = async (book: Book, from?: string, to?: string, projectId?: string) =>
    (
      await pool.query(
        `SELECT a.code,a.name,a.class,
          coalesce(sum(l.debit) FILTER (WHERE v.id IS NOT NULL),0) AS debit,
          coalesce(sum(l.credit) FILTER (WHERE v.id IS NOT NULL),0) AS credit
         FROM accounts a LEFT JOIN journal_lines l ON l.account_code=a.code AND ($4::uuid IS NULL OR l.project_id=$4)
         LEFT JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active}
           AND ($2::date IS NULL OR v.date>=$2) AND ($3::date IS NULL OR v.date<=$3)
         WHERE a.book=$1 GROUP BY a.code ORDER BY a.code`,
        [book, from ?? null, to ?? null, projectId ?? null],
      )
    ).rows.map((row) => ({ ...row, debit: Number(row.debit), credit: Number(row.credit) }));
  app.get("/api/reports/totals", read, async (r) => {
    const q = range.parse(r.query);
    const book = bookQuery(r);
    requireBook(r, book);
    return totals(book, q.from, q.to ?? q.asOf, q.projectId);
  });
  app.get("/api/reports/by-project", read, async (r) => {
    const q = range.parse(r.query);
    const { rows } = await pool.query(
      `SELECT j.id,j.code,j.name,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE a.class='Revenue'),0) AS revenue,
        coalesce(sum(l.debit-l.credit) FILTER (WHERE a.class='Cost of Sales'),0) AS "costOfSales",
        coalesce(sum(l.debit-l.credit) FILTER (WHERE a.class='Expense'),0) AS expenses,
        coalesce(sum(l.debit-l.credit) FILTER (WHERE a.code='1400'),0) AS land,
        coalesce(sum(l.debit-l.credit) FILTER (WHERE a.code='1100'),0) AS receivables,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE a.code='2200'),0) AS advances,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE a.code IN ('2000','2010','2300')),0) AS payables,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE a.code IN ('3000','3100')),0) AS capital,
        coalesce(sum(l.debit-l.credit) FILTER (WHERE a.code IN (SELECT code FROM money_accounts)),0) AS cash
       FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active}
         AND ($1::date IS NULL OR v.date>=$1) AND ($2::date IS NULL OR v.date<=$2)
       JOIN accounts a ON a.code=l.account_code AND a.book='company'
       LEFT JOIN projects j ON j.id=l.project_id
       GROUP BY j.id ORDER BY j.name NULLS LAST`,
      [q.from ?? null, q.to ?? null],
    );
    return rows.map((row) => {
      const n = Object.fromEntries(
        [
          "revenue",
          "costOfSales",
          "expenses",
          "land",
          "receivables",
          "advances",
          "payables",
          "capital",
          "cash",
        ].map((k) => [k, Number(row[k])]),
      );
      return {
        id: row.id ?? "none",
        code: row.code ?? "",
        name: row.name ?? "General (no project)",
        ...n,
        profit: n.revenue - n.costOfSales - n.expenses,
      };
    });
  });
  app.get("/api/reports/personal", { config: { permission: "personal" } }, async (r) => {
    const q = range.parse(r.query);
    const [entries, people] = await sequential([
      () =>
        pool.query(
          `SELECT kind,data,amount FROM money_entries WHERE book='personal' AND status='posted'
         AND ($1::date IS NULL OR entry_date>=$1) AND ($2::date IS NULL OR entry_date<=$2)`,
          [q.from ?? null, q.to ?? null],
        ),
      () =>
        pool.query(
          `SELECT p.id,p.name,coalesce(sum(l.debit-l.credit) FILTER (WHERE l.account_code='8100'),0) AS given,
          coalesce(sum(l.credit-l.debit) FILTER (WHERE l.account_code='8200'),0) AS taken
         FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active} JOIN parties p ON p.id=l.party_id
         WHERE l.account_code IN ('8100','8200') GROUP BY p.id ORDER BY p.name`,
        ),
    ]);
    const add = (map: Map<string, number>, key: string, value: number) =>
      map.set(key, (map.get(key) ?? 0) + value);
    const spending = new Map<string, number>(),
      income = new Map<string, number>();
    for (const e of entries.rows) {
      if (e.kind === "personal_expense") add(spending, e.data.category, Number(e.amount));
      if (e.kind === "personal_deposit" && e.data.source === "income")
        add(income, e.data.category, Number(e.amount));
    }
    const list = (m: Map<string, number>) =>
      [...m]
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount);
    return {
      spending: list(spending),
      income: list(income),
      udhaar: people.rows
        .map((p) => ({ id: p.id, name: p.name, given: Number(p.given), taken: Number(p.taken) }))
        .filter((p) => p.given || p.taken),
    };
  });
}
