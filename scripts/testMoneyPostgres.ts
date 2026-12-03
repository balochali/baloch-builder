import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import type pg from "pg";
import type { FastifyInstance } from "fastify";
import { balanceSheet, trialBalance, type AccountTotal } from "@baloch/shared";

/** Version 2 money flows, run inside the rolled-back verification transaction. */
export async function testMoneyPostgres(
  c: pg.PoolClient,
  app: FastifyInstance,
  headers: Record<string, string>,
  code: string,
) {
  await c.query("SET CONSTRAINTS ALL DEFERRED");
  const project = (await c.query("SELECT id,details FROM projects WHERE code=$1", [code])).rows[0];
  async function call(
    method: "GET" | "POST" | "PUT",
    url: string,
    payload?: object,
    expected = 200,
    as = headers,
  ) {
    const r = await app.inject({ method, url, headers: as, payload });
    assert.equal(r.statusCode, expected, `${method} ${url}: ${r.body}`);
    if (expected === 200 && method !== "GET") {
      await c.query("SET CONSTRAINTS ALL IMMEDIATE");
      await c.query("SET CONSTRAINTS ALL DEFERRED");
    }
    return r.json();
  }
  const party = async (name: string, type: string) =>
    (await c.query("INSERT INTO parties(name,type) VALUES($1,$2) RETURNING id", [name, type]))
      .rows[0].id as string;
  const seller = await party("Money test seller", "seller");
  const buyer = await party("Money test land buyer", "client");
  const supplier = await party("Money test supplier", "supplier");
  const friend = await party("Money test friend", "person");

  // A voucher that balances overall but mixes books is rejected by the database.
  await c.query("SAVEPOINT books");
  await c.query(
    "INSERT INTO journal_vouchers(id,date,narration,type,source) VALUES('JV-BOOKS',CURRENT_DATE,'Test','regular','{}')",
  );
  await c.query(
    "INSERT INTO journal_lines(voucher_id,account_code,debit,credit) VALUES('JV-BOOKS','1010',100,0),('JV-BOOKS','8010',0,100)",
  );
  await assert.rejects(c.query("SET CONSTRAINTS ALL IMMEDIATE"), /company and personal books/);
  await c.query("ROLLBACK TO SAVEPOINT books");
  await c.query("SET CONSTRAINTS ALL DEFERRED");

  // Bank and cash accounts.
  const bank = (
    await call("POST", "/api/money-accounts", {
      book: "company",
      kind: "bank",
      name: "Verification Meezan",
      bankName: "Meezan",
      accountNumber: "0101",
      openingBalance: 3000000,
      openingDate: "2026-07-01",
    })
  ).code;
  assert.match(bank, /^10[1-9]\d$/);
  await call(
    "POST",
    "/api/money-accounts",
    { book: "company", kind: "bank", name: "Verification Meezan" },
    409,
  );
  const cash = (
    await call("POST", "/api/money-accounts", {
      book: "company",
      kind: "cash",
      name: "Verification site cash",
    })
  ).code;
  const accounts = await call("GET", "/api/money-accounts?book=company");
  assert.equal(accounts.find((a: { code: string }) => a.code === bank).balance, 3000000);

  // Add Entry flows.
  const entry = (payload: object, expected = 200) =>
    call("POST", "/api/entries", payload, expected);
  await entry(
    { kind: "expense", date: "2026-11-01", amount: 1, expenseAccount: "5000", paidFrom: cash },
    409,
  );
  await entry(
    { kind: "expense", date: "2026-11-01", amount: 1, expenseAccount: "1010", paidFrom: bank },
    400,
  );
  const expense = await entry({
    kind: "expense",
    date: "2026-11-01",
    amount: 50000,
    expenseAccount: "5000",
    paidFrom: bank,
    projectId: project.id,
    memo: "Cement",
  });
  await entry({
    kind: "bill",
    date: "2026-11-02",
    amount: 20000,
    expenseAccount: "5200",
    partyId: supplier,
  });
  await entry({
    kind: "pay_party",
    date: "2026-11-03",
    amount: 15000,
    partyId: supplier,
    paidFrom: bank,
  });
  const transfer = await entry({
    kind: "transfer",
    date: "2026-11-03",
    amount: 40000,
    from: bank,
    to: cash,
  });
  const suppliers = await call("GET", "/api/parties/balances?type=supplier");
  assert.equal(suppliers.find((p: { id: string }) => p.id === supplier).payable, 5000);

  // Editing reposts; voiding twice is refused; a cash void cannot overdraw.
  const edited = await call("PUT", `/api/entries/${expense.id}`, {
    entry: {
      kind: "expense",
      date: "2026-11-01",
      amount: 60000,
      expenseAccount: "5000",
      paidFrom: bank,
    },
  });
  assert.notEqual(edited.voucherId, expense.voucherId);
  await call("POST", `/api/entries/${expense.id}/void`, { reason: "Again" }, 409);
  await entry({
    kind: "expense",
    date: "2026-11-04",
    amount: 40000,
    expenseAccount: "5300",
    paidFrom: cash,
  });
  await call("POST", `/api/entries/${transfer.id}/void`, { reason: "Would overdraw cash" }, 409);

  // Personal book: business-to-personal transfer, expenses, deposits and Udhaar.
  const medical = async () =>
    (await call("GET", "/api/reports/personal")).spending.find(
      (s: { category: string }) => s.category === "Medical",
    )?.amount ?? 0;
  const medicalBefore = await medical();
  const drawings = await entry({
    kind: "transfer",
    date: "2026-11-05",
    amount: 100000,
    from: bank,
    to: "8010",
  });
  assert.equal(drawings.book, "personal");
  await entry({
    kind: "personal_expense",
    date: "2026-11-06",
    amount: 5000,
    category: "Medical",
    paidFrom: "8010",
  });
  await entry({
    kind: "personal_expense",
    date: "2026-11-06",
    amount: 3000,
    category: "Household",
    paidFrom: bank,
  });
  await entry({
    kind: "personal_deposit",
    date: "2026-11-07",
    amount: 7000,
    source: "income",
    category: "Rent received",
    depositTo: "8000",
  });
  await entry({
    kind: "udhaar",
    date: "2026-11-08",
    amount: 10000,
    action: "given",
    partyId: friend,
    account: "8010",
  });
  await entry({
    kind: "udhaar",
    date: "2026-11-09",
    amount: 4000,
    action: "received_back",
    partyId: friend,
    account: "8000",
  });
  await entry(
    {
      kind: "udhaar",
      date: "2026-11-09",
      amount: 1,
      action: "given",
      partyId: friend,
      account: bank,
    },
    400,
  );
  const personal = await call("GET", "/api/reports/personal");
  assert.deepEqual(
    personal.udhaar.find((p: { id: string }) => p.id === friend),
    {
      id: friend,
      name: "Money test friend",
      given: 6000,
      taken: 0,
    },
  );
  assert.equal((await medical()) - medicalBefore, 5000);
  const ledger = await call("GET", "/api/ledger");
  assert.ok(ledger.every((l: { accountCode: string }) => !l.accountCode.startsWith("8")));
  const drawingLine = ledger.find(
    (l: { voucherId: string; accountCode: string }) =>
      l.voucherId === drawings.voucherId && l.accountCode === "3100",
  );
  assert.equal(drawingLine.debit, 100000);

  // An accountant keeps the business books but never sees personal money.
  const accountant = (
    await c.query(
      "INSERT INTO users(email,username,password_hash,role) VALUES($1,$1,'x','accountant') RETURNING id",
      ["acct-" + randomUUID().slice(0, 8)],
    )
  ).rows[0].id;
  const token = randomUUID();
  await c.query(
    "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '10 minutes')",
    [createHash("sha256").update(token).digest("hex"), accountant],
  );
  const asAccountant = { ...headers, cookie: "session=" + token };
  await call("GET", "/api/entries?book=personal", undefined, 403, asAccountant);
  await call("GET", "/api/money-accounts?book=personal", undefined, 403, asAccountant);
  await call(
    "POST",
    "/api/entries",
    { kind: "personal_expense", date: "2026-11-06", amount: 1, category: "Other", paidFrom: bank },
    403,
    asAccountant,
  );
  await call(
    "POST",
    "/api/entries",
    { kind: "transfer", date: "2026-11-06", amount: 1, from: bank, to: "8010" },
    403,
    asAccountant,
  );
  const options = await call("GET", "/api/entry-options", undefined, 200, asAccountant);
  assert.ok(options.moneyAccounts.every((a: { book: string }) => a.book === "company"));
  assert.ok(options.parties.every((p: { type: string }) => p.type !== "person"));
  await call(
    "POST",
    "/api/entries",
    { kind: "expense", date: "2026-11-06", amount: 100, expenseAccount: "6000", paidFrom: bank },
    200,
    asAccountant,
  );

  // Selling land as-is.
  const parcelId = randomUUID();
  const parcels = [...(project.details.landParcels ?? [])];
  const current = (await c.query("SELECT details FROM projects WHERE id=$1", [project.id])).rows[0]
    .details;
  await c.query("UPDATE projects SET details=jsonb_set(details,'{landParcels}',$2) WHERE id=$1", [
    project.id,
    JSON.stringify([
      ...(current.landParcels ?? parcels),
      { id: parcelId, name: "Resale plot", acquisitionType: "purchase", sellerPartyId: seller },
    ]),
  ]);
  const land = `/api/projects/${code}/land`;
  await call(
    "POST",
    land + "/sales",
    { parcelId, buyerPartyId: buyer, saleDate: "2026-11-10", salePrice: 1 },
    400,
  );
  const purchase = await call("POST", land + "/purchase", {
    parcelId,
    sellerPartyId: seller,
    agreedPrice: 1000000,
    agreementDate: "2026-11-01",
  });
  await call("POST", land + "/costs", {
    purchaseId: purchase.id,
    category: "registration",
    paidOn: "2026-11-01",
    source: { sourceType: "owner_direct", amount: 50000 },
  });
  const sale = await call("POST", land + "/sales", {
    parcelId,
    buyerPartyId: buyer,
    saleDate: "2026-11-10",
    salePrice: 1500000,
    receivedNow: 500000,
    depositTo: bank,
  });
  assert.equal(sale.costBasis, 1050000);
  await call(
    "POST",
    land + "/sales",
    { parcelId, buyerPartyId: buyer, saleDate: "2026-11-10", salePrice: 5 },
    409,
  );
  const saleLines = (
    await c.query(
      "SELECT account_code,debit,credit FROM journal_lines WHERE voucher_id=$1 ORDER BY account_code",
      [sale.voucherId],
    )
  ).rows.map((l) => [l.account_code, Number(l.debit), Number(l.credit)]);
  assert.deepEqual(saleLines, [
    ["1100", 1500000, 0],
    ["1400", 0, 1050000],
    ["4200", 0, 1500000],
    ["5400", 1050000, 0],
  ]);
  await call(
    "POST",
    `/api/land-sales/${sale.id}/receipts`,
    { receivedOn: "2026-11-11", amount: 1000001, depositTo: bank },
    409,
  );
  await call("POST", `/api/land-sales/${sale.id}/receipts`, {
    receivedOn: "2026-11-11",
    amount: 1000000,
    depositTo: bank,
  });
  await call("POST", `/api/land-sales/${sale.id}/void`, { reason: "Has receipts" }, 409);
  const overview = await call("GET", "/api/land/overview");
  const sold = overview.parcels.find((p: { parcelId: string }) => p.parcelId === parcelId);
  assert.equal(sold.sale.received, 1500000);
  assert.equal(sold.cost, 1050000);
  const clients = await call("GET", "/api/parties/balances?type=client");
  assert.equal(clients.find((p: { id: string }) => p.id === buyer).receivable, 0);
  for (const receipt of sold.sale.receipts)
    await call("POST", `/api/land-sale-receipts/${receipt.id}/void`, { reason: "Unwind" });
  await call("POST", `/api/land-sales/${sale.id}/void`, { reason: "Unwind" });
  const resold = await call("POST", land + "/sales", {
    parcelId,
    buyerPartyId: buyer,
    saleDate: "2026-11-12",
    salePrice: 1200000,
  });
  assert.ok(resold.id);

  // Reports balance on the company book.
  const totals: AccountTotal[] = await call("GET", "/api/reports/totals?asOf=2026-12-31");
  assert.ok(totals.every((t) => !t.code.startsWith("8")));
  assert.equal(trialBalance(totals).balanced, true);
  assert.equal(balanceSheet(totals).balanced, true);
  const personalTotals: AccountTotal[] = await call("GET", "/api/reports/totals?book=personal");
  assert.equal(trialBalance(personalTotals).balanced, true);
  assert.equal(balanceSheet(personalTotals).balanced, true);
  const byProject = await call("GET", "/api/reports/by-project");
  assert.ok(byProject.find((p: { code: string }) => p.code === code).revenue >= 1200000);
  console.log(
    "PostgreSQL money checks passed: per-book balance, banks, entries, edits, voids, personal book, permissions, land resale and reports.",
  );
}
