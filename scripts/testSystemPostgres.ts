import assert from "node:assert/strict";
import type pg from "pg";
import type { FastifyInstance } from "fastify";

/** Version 3: period locking, users, documents, dashboard, partners and sale receipts. */
export async function testSystemPostgres(
  c: pg.PoolClient,
  app: FastifyInstance,
  headers: Record<string, string>,
  code: string,
) {
  await c.query("SET CONSTRAINTS ALL DEFERRED");
  async function call(
    method: "GET" | "POST" | "PUT",
    url: string,
    payload?: object,
    expected = 200,
  ) {
    const r = await app.inject({ method, url, headers, payload });
    assert.equal(r.statusCode, expected, `${method} ${url}: ${r.body}`);
    if (expected === 200 && method !== "GET") {
      await c.query("SET CONSTRAINTS ALL IMMEDIATE");
      await c.query("SET CONSTRAINTS ALL DEFERRED");
    }
    return r.json();
  }
  const today = new Date().toLocaleDateString("en-CA");

  // Sale receipt into a newly added bank account, then a refund from that account.
  const bank = (
    await call("POST", "/api/money-accounts", {
      book: "company",
      kind: "bank",
      name: "System test HBL",
    })
  ).code as string;
  const base = `/api/projects/${code}/sales`;
  const customer = (
    await c.query(
      "INSERT INTO parties(name,type) VALUES('System test buyer','client') RETURNING id",
    )
  ).rows[0].id;
  const unit = await call("POST", base + "/units", {
    unit_no: "SYS-301",
    category: "Shop",
    list_price: 9000,
  });
  const agreement = await call("POST", base + "/agreements", {
    unit_id: unit.id,
    customer_party_id: customer,
    agreement_date: "2026-03-01",
    total_price: 9000,
    plan_type: "full",
    schedule: [{ seq: 1, label: "Full payment", due_date: "2026-03-10", amount: 9000 }],
  });
  const payment = await call("POST", base + "/payments", {
    agreement_id: agreement.id,
    received_on: "2026-03-02",
    amount: 4000,
    method: "bank_transfer",
    deposited_to: "bank",
    deposit_account: bank,
  });
  const lines = async (voucher: string) =>
    (
      await c.query(
        "SELECT account_code,debit::int,credit::int FROM journal_lines WHERE voucher_id=$1 ORDER BY account_code",
        [voucher],
      )
    ).rows;
  assert.deepEqual(await lines(payment.voucher_id), [
    { account_code: bank, debit: 4000, credit: 0 },
    { account_code: "2200", debit: 0, credit: 4000 },
  ]);
  await call(
    "POST",
    base + "/payments",
    {
      agreement_id: agreement.id,
      received_on: "2026-03-02",
      amount: 1,
      method: "cash",
      deposited_to: "cash",
      deposit_account: "8010",
    },
    400,
  );
  const sales = await call("GET", base);
  const stored = sales.payments.find((p: { id: string }) => p.id === payment.id);
  assert.equal(stored.deposit_account, bank);
  assert.equal(Number(stored.journal_amount), 4000);
  const version = sales.agreements.find((a: { id: string }) => a.id === agreement.id).version;
  await call("POST", `${base}/agreements/${agreement.id}/cancel`, {
    cancelled_on: "2026-03-05",
    reason: "Changed shop",
    refund_amount: 3500,
    forfeited_amount: 500,
    refund_paid_from: "bank",
    refund_account: bank,
    version,
  });
  const cancelled = (
    await c.query(
      "SELECT refund_voucher_id,refund_account FROM sale_cancellations WHERE agreement_id=$1",
      [agreement.id],
    )
  ).rows[0];
  assert.equal(cancelled.refund_account, bank);
  assert.deepEqual(await lines(cancelled.refund_voucher_id), [
    { account_code: bank, debit: 0, credit: 3500 },
    { account_code: "2200", debit: 4000, credit: 0 },
    { account_code: "4100", debit: 0, credit: 500 },
  ]);

  // Closing the books blocks back-dated posting; voiding an old entry reverses today.
  const old = await call("POST", "/api/entries", {
    kind: "expense",
    date: "2026-03-06",
    amount: 100,
    expenseAccount: "5000",
    paidFrom: bank,
  });
  await call("PUT", "/api/settings/lock-date", { lockDate: today }, 400);
  await call("PUT", "/api/settings/lock-date", { lockDate: "2026-03-31" });
  assert.equal((await call("GET", "/api/settings/company")).lockDate, "2026-03-31");
  const blocked = await call(
    "POST",
    "/api/entries",
    { kind: "expense", date: "2026-03-20", amount: 1, expenseAccount: "5000", paidFrom: bank },
    409,
  );
  assert.match(JSON.stringify(blocked), /closed up to 31 Mar 2026/);
  await call("POST", `/api/entries/${old.id}/void`, { reason: "Wrong month" });
  const reversal = (
    await c.query("SELECT date::text FROM journal_vouchers WHERE reversal_of=$1", [old.voucherId])
  ).rows[0];
  assert.equal(reversal.date, today);
  await call("PUT", "/api/settings/lock-date", { lockDate: null });

  // Company profile.
  const profile = {
    companyName: "Verification Builders",
    administratorName: "Owner",
    address: "Main Road",
    phone: "0300",
    email: "office@example.test",
    taxNumber: "123",
  };
  await call("PUT", "/api/settings/company", { ...profile, companyName: "First name" });
  await call("PUT", "/api/settings/company", profile);
  assert.deepEqual((await call("GET", "/api/settings/company")).profile, profile);

  // Users: create, reject weak passwords, keep the last admin.
  await call(
    "POST",
    "/api/users",
    { username: "sys.short", email: "s@example.test", role: "sales", password: "short" },
    400,
  );
  const sales1 = await call("POST", "/api/users", {
    username: "sys.sales",
    email: "sys.sales@example.test",
    role: "sales",
    password: "a-long-enough-password",
  });
  assert.equal(sales1.role, "sales");
  const updated = await call("PUT", `/api/users/${sales1.id}`, {
    role: "accountant",
    active: false,
  });
  assert.deepEqual([updated.role, updated.active], ["accountant", false]);
  const users = await call("GET", "/api/users");
  assert.ok(users.some((u: { username: string }) => u.username === "sys.sales"));
  const me = (await call("GET", "/api/me")) as { id: string };
  await call("PUT", `/api/users/${me.id}`, { role: "accountant", active: true }, 400);

  // Documents: upload, list, download, archive.
  const doc = await call("POST", "/api/documents", {
    project: code,
    category: "Agreement",
    name: "agreement.txt",
    contentType: "text/plain",
    content: Buffer.from("signed").toString("base64"),
    notes: "Original",
  });
  const docs = await call("GET", `/api/documents?project=${code}`);
  assert.ok(docs.some((d: { id: string }) => d.id === doc.id));
  const file = await call("GET", `/api/documents/${doc.id}`);
  assert.equal(Buffer.from(file.content, "base64").toString(), "signed");
  await call("POST", `/api/documents/${doc.id}/archive`, { archived: true });
  assert.ok(
    !(await call("GET", `/api/documents?project=${code}`)).some(
      (d: { id: string }) => d.id === doc.id,
    ),
  );
  assert.ok(
    (await call("GET", `/api/documents?project=${code}&archived=1`)).some(
      (d: { id: string }) => d.id === doc.id,
    ),
  );

  // Read-only views.
  const dashboard = await call("GET", "/api/dashboard");
  assert.equal(dashboard.finance, true);
  assert.ok(dashboard.projects.some((p: { code: string }) => p.code === code));
  assert.equal(typeof dashboard.money.bank, "number");
  const parties = await call("GET", `/api/projects/${code}/parties`);
  assert.ok(parties.some((p: { name: string }) => p.name === "System test buyer"));
  const summary = await call("GET", "/api/partners/summary");
  assert.ok(Array.isArray(summary));
  for (const row of summary)
    assert.equal(row.undistributed, row.profitShare - row.distributed, JSON.stringify(row));
  assert.ok(Array.isArray(await call("GET", "/api/land/purchases")));
  assert.ok(Array.isArray(await call("GET", "/api/audit")));
  console.log(
    "PostgreSQL system checks passed: chosen bank receipts and refunds, period lock, profile, users, documents, dashboard and partners.",
  );
}
