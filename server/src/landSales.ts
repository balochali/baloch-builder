import type pg from "pg";
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  can,
  landSaleLines,
  landSaleReceiptSchema,
  landSaleSchema,
  type LandParcel,
} from "@baloch/shared";
import { audit, pool, transaction } from "./db";
import { accountingError as fail, postVoucher, voidVoucher } from "./journal";
import { lockLandProject } from "./land";
import { accountMap, checkCash } from "./money";

const actorId = (r: FastifyRequest) => r.actor!.id;
const uuid = z.string().uuid();

/** What the parcel cost us: its posted purchase price, linked costs and contributed value. */
export async function parcelCost(
  client: Pick<pg.PoolClient, "query">,
  projectId: string,
  parcelId: string,
) {
  const row = (
    await client.query(
      `SELECT
        coalesce((SELECT sum(agreed_price) FROM land_purchases WHERE project_id=$1 AND parcel_id=$2 AND status='posted'),0)
       +coalesce((SELECT sum(c.amount) FROM land_costs c JOIN land_purchases p ON p.id=c.purchase_id
          WHERE p.project_id=$1 AND p.parcel_id=$2 AND p.status='posted' AND c.status='posted'),0)
       +coalesce((SELECT sum(agreed_value) FROM land_contributions WHERE project_id=$1 AND parcel_id=$2 AND status='posted'),0) AS cost,
        EXISTS(SELECT 1 FROM land_purchases WHERE project_id=$1 AND parcel_id=$2 AND status='posted')
        OR EXISTS(SELECT 1 FROM land_contributions WHERE project_id=$1 AND parcel_id=$2 AND status='posted') AS acquired`,
      [projectId, parcelId],
    )
  ).rows[0];
  return { cost: Number(row.cost), acquired: row.acquired as boolean };
}

async function received(client: Pick<pg.PoolClient, "query">, saleId: string) {
  return Number(
    (
      await client.query(
        "SELECT coalesce(sum(amount),0) AS total FROM land_sale_receipts WHERE sale_id=$1 AND status='posted'",
        [saleId],
      )
    ).rows[0].total,
  );
}

async function postReceipt(
  client: pg.PoolClient,
  sale: { id: string; project_id: string; buyer_party_id: string; sale_price: string | number },
  input: unknown,
  parcelName: string,
) {
  const d = landSaleReceiptSchema.parse(input);
  const accounts = await accountMap(client);
  const target = accounts.get(d.depositTo);
  if (!target?.kind || !target.isActive || target.book !== "company")
    throw fail("Deposit into an active business cash or bank account.");
  const outstanding = Number(sale.sale_price) - (await received(client, sale.id));
  if (d.amount > outstanding)
    throw fail(`This is more than the PKR ${outstanding.toLocaleString("en-PK")} still due.`, 409);
  const id = randomUUID();
  const tag = { projectId: sale.project_id, memo: d.notes };
  const lines = [
    { ...tag, accountCode: d.depositTo, debit: d.amount, credit: 0 },
    { ...tag, accountCode: "1100", debit: 0, credit: d.amount, partyId: sale.buyer_party_id },
  ];
  await checkCash(client, accounts, lines);
  const voucherId = await postVoucher(client, {
    date: d.receivedOn,
    projectId: sale.project_id,
    narration: `Land sale payment received: ${parcelName}${d.reference ? ` (Ref ${d.reference})` : ""}`,
    source: { module: "land_sale_receipt", refId: id },
    lines,
  });
  await client.query(
    "INSERT INTO land_sale_receipts(id,sale_id,received_on,amount,deposited_to,reference,notes,voucher_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [id, sale.id, d.receivedOn, d.amount, d.depositTo, d.reference, d.notes, voucherId],
  );
  return id;
}

async function loadSale(client: pg.PoolClient, saleId: string) {
  const sale = (await client.query("SELECT * FROM land_sales WHERE id=$1", [saleId])).rows[0];
  if (!sale) throw fail("Land sale not found.", 404);
  const project = await lockLandProject(client, sale.project_id);
  const locked = (await client.query("SELECT * FROM land_sales WHERE id=$1 FOR UPDATE", [saleId]))
    .rows[0];
  const parcel = ((project.details.landParcels ?? []) as LandParcel[]).find(
    (p) => p.id === locked.parcel_id,
  );
  return { sale: locked, parcelName: parcel?.name ?? "Land parcel" };
}

export function registerLandSales(app: FastifyInstance) {
  const write = { config: { permission: "manageProjects" as const } };
  app.get("/api/land/overview", { config: { permission: "projects" } }, async (r) => {
    const finance = can(r.actor!.role, "ledger");
    const projects = (await pool.query("SELECT id,code,name,details FROM projects ORDER BY name"))
      .rows;
    const sales = finance
      ? (
          await pool.query(
            `SELECT s.id,s.project_id,s.parcel_id,s.sale_date::text AS "saleDate",s.sale_price AS "salePrice",s.cost_basis AS "costBasis",
              s.notes,s.voucher_id AS "voucherId",s.status,p.name AS buyer,s.buyer_party_id AS "buyerPartyId",
              coalesce((SELECT sum(amount) FROM land_sale_receipts x WHERE x.sale_id=s.id AND x.status='posted'),0) AS received
             FROM land_sales s JOIN parties p ON p.id=s.buyer_party_id ORDER BY s.created_at`,
          )
        ).rows
      : [];
    const receipts = finance
      ? (
          await pool.query(
            `SELECT x.id,x.sale_id AS "saleId",x.received_on::text AS "receivedOn",x.amount,x.deposited_to AS "depositedTo",a.name AS "accountName",
              x.reference,x.notes,x.voucher_id AS "voucherId",x.status
             FROM land_sale_receipts x JOIN accounts a ON a.code=x.deposited_to ORDER BY x.received_on,x.created_at`,
          )
        ).rows
      : [];
    const parcels = [];
    for (const project of projects) {
      for (const parcel of (project.details.landParcels ?? []) as LandParcel[]) {
        const cost = finance
          ? await parcelCost(pool, project.id, parcel.id)
          : { cost: 0, acquired: false };
        const history = sales
          .filter((s) => s.project_id === project.id && s.parcel_id === parcel.id)
          .map((s) => ({
            ...s,
            salePrice: Number(s.salePrice),
            costBasis: Number(s.costBasis),
            received: Number(s.received),
            receipts: receipts
              .filter((x) => x.saleId === s.id)
              .map((x) => ({ ...x, amount: Number(x.amount) })),
          }));
        parcels.push({
          id: `${project.code}:${parcel.id}`,
          parcelId: parcel.id,
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          projectType: project.details.type ?? null,
          hasBuilding: Boolean(project.details.building?.floorsAboveGround),
          name: parcel.name,
          address: parcel.address,
          area: parcel.area,
          stage: parcel.stage,
          acquisitionType: parcel.acquisitionType,
          acquired: cost.acquired,
          cost: cost.cost,
          sale: history.find((s) => s.status === "posted") ?? null,
          voidedSales: history.filter((s) => s.status === "void"),
        });
      }
    }
    return { parcels, finance };
  });
  app.get("/api/land/purchases", { config: { permission: "ledger" } }, async () => {
    const parcels = new Map<string, string>();
    for (const p of (await pool.query("SELECT id,details FROM projects")).rows)
      for (const parcel of (p.details.landParcels ?? []) as LandParcel[])
        parcels.set(p.id + ":" + parcel.id, parcel.name);
    const purchases = (
      await pool.query(
        `SELECT lp.id,lp.project_id,lp.parcel_id,j.code AS "projectCode",j.name AS "projectName",s.name AS seller,
          lp.agreed_price AS "agreedPrice",lp.agreement_date::text AS "agreementDate",lp.status,lp.voucher_id AS "voucherId",
          coalesce((SELECT sum(x.amount) FROM land_payments pay JOIN land_payment_sources x ON x.payment_id=pay.id WHERE pay.purchase_id=lp.id AND pay.status='posted'),0) AS paid,
          coalesce((SELECT sum(c.amount) FROM land_costs c WHERE c.purchase_id=lp.id AND c.status='posted'),0) AS costs
         FROM land_purchases lp JOIN projects j ON j.id=lp.project_id JOIN parties s ON s.id=lp.seller_party_id
         ORDER BY lp.agreement_date DESC,lp.created_at DESC`,
      )
    ).rows;
    const payments = (
      await pool.query(
        `SELECT pay.id,pay.purchase_id AS "purchaseId",pay.paid_on::text AS "paidOn",pay.reference,pay.status,pay.voucher_id AS "voucherId",
          coalesce(sum(x.amount),0) AS amount,string_agg(DISTINCT x.source_type,', ') AS sources
         FROM land_payments pay JOIN land_payment_sources x ON x.payment_id=pay.id GROUP BY pay.id ORDER BY pay.paid_on`,
      )
    ).rows;
    return purchases.map((p) => ({
      id: p.id,
      projectCode: p.projectCode,
      projectName: p.projectName,
      parcelName: parcels.get(p.project_id + ":" + p.parcel_id) ?? "Land parcel",
      seller: p.seller,
      agreementDate: p.agreementDate,
      agreedPrice: Number(p.agreedPrice),
      paid: Number(p.paid),
      remaining: Number(p.agreedPrice) - Number(p.paid),
      costs: Number(p.costs),
      status: p.status,
      voucherId: p.voucherId,
      payments: payments
        .filter((x) => x.purchaseId === p.id)
        .map((x) => ({ ...x, amount: Number(x.amount) })),
    }));
  });
  app.post("/api/projects/:id/land/sales", write, async (r) => {
    const { id: code } = z.object({ id: z.string().regex(/^P-\d+$/) }).parse(r.params);
    const d = landSaleSchema.parse(r.body);
    if (d.receivedNow > d.salePrice) throw fail("Money received cannot exceed the sale price.");
    if (d.receivedNow > 0 && !d.depositTo) throw fail("Choose where the money was deposited.");
    return transaction(actorId(r), async (c) => {
      const projectId = (await c.query("SELECT id FROM projects WHERE code=$1", [code])).rows[0]
        ?.id;
      if (!projectId) throw fail("Project not found.", 404);
      const project = await lockLandProject(c, projectId);
      const parcel = ((project.details.landParcels ?? []) as LandParcel[]).find(
        (p) => p.id === d.parcelId,
      );
      if (!parcel) throw fail("Select a land parcel from this project.");
      if (
        (
          await c.query(
            "SELECT 1 FROM land_sales WHERE project_id=$1 AND parcel_id=$2 AND status='posted'",
            [projectId, d.parcelId],
          )
        ).rowCount
      )
        throw fail("This land has already been sold.", 409);
      if (!(await c.query("SELECT 1 FROM parties WHERE id=$1", [d.buyerPartyId])).rowCount)
        throw fail("Select the buyer.");
      const { cost, acquired } = await parcelCost(c, projectId, d.parcelId);
      if (!acquired)
        throw fail("Record the land purchase or contribution before selling this parcel.");
      const id = randomUUID();
      const voucherId = await postVoucher(c, {
        date: d.saleDate,
        projectId,
        narration: `Land sold as-is: ${parcel.name}`,
        source: { module: "land_sale", refId: id },
        lines: landSaleLines(
          { salePrice: d.salePrice, costBasis: cost, buyerPartyId: d.buyerPartyId, projectId },
          d.notes || `Land sold: ${parcel.name}`,
        ),
      });
      await c.query(
        "INSERT INTO land_sales(id,project_id,parcel_id,buyer_party_id,sale_date,sale_price,cost_basis,notes,voucher_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          id,
          projectId,
          d.parcelId,
          d.buyerPartyId,
          d.saleDate,
          d.salePrice,
          cost,
          d.notes,
          voucherId,
        ],
      );
      if (d.receivedNow > 0)
        await postReceipt(
          c,
          { id, project_id: projectId, buyer_party_id: d.buyerPartyId, sale_price: d.salePrice },
          {
            receivedOn: d.saleDate,
            amount: d.receivedNow,
            depositTo: d.depositTo,
            reference: d.reference,
            notes: "Received at sale",
          },
          parcel.name,
        );
      await audit(actorId(r), "land_sale.posted", "land_sales", id, { voucherId, cost }, c);
      return { id, voucherId, costBasis: cost };
    });
  });
  app.post("/api/land-sales/:saleId/receipts", write, async (r) => {
    const { saleId } = z.object({ saleId: uuid }).parse(r.params);
    return transaction(actorId(r), async (c) => {
      const { sale, parcelName } = await loadSale(c, saleId);
      if (sale.status !== "posted") throw fail("This sale was voided.", 409);
      const id = await postReceipt(c, sale, r.body, parcelName);
      await audit(actorId(r), "land_sale.receipt", "land_sale_receipts", id, null, c);
      return { id };
    });
  });
  const reason = z.object({ reason: z.string().trim().min(1).max(250) });
  app.post("/api/land-sales/:saleId/void", write, async (r) => {
    const { saleId } = z.object({ saleId: uuid }).parse(r.params);
    const body = reason.parse(r.body);
    return transaction(actorId(r), async (c) => {
      const { sale } = await loadSale(c, saleId);
      if (sale.status !== "posted") throw fail("This sale is already void.", 409);
      if (
        (
          await c.query("SELECT 1 FROM land_sale_receipts WHERE sale_id=$1 AND status='posted'", [
            saleId,
          ])
        ).rowCount
      )
        throw fail("Void the buyer's payments first.", 409);
      await voidVoucher(c, sale.voucher_id, body.reason);
      await c.query("SELECT void_land_sale_record('sale',$1)", [saleId]);
      await audit(actorId(r), "land_sale.voided", "land_sales", saleId, body, c);
      return { ok: true };
    });
  });
  app.post("/api/land-sale-receipts/:receiptId/void", write, async (r) => {
    const { receiptId } = z.object({ receiptId: uuid }).parse(r.params);
    const body = reason.parse(r.body);
    return transaction(actorId(r), async (c) => {
      const receipt = (await c.query("SELECT * FROM land_sale_receipts WHERE id=$1", [receiptId]))
        .rows[0];
      if (!receipt) throw fail("Payment not found.", 404);
      await loadSale(c, receipt.sale_id);
      const locked = (
        await c.query("SELECT * FROM land_sale_receipts WHERE id=$1 FOR UPDATE", [receiptId])
      ).rows[0];
      if (locked.status !== "posted") throw fail("This payment is already void.", 409);
      await checkCash(c, await accountMap(c), [
        { accountCode: locked.deposited_to, debit: 0, credit: Number(locked.amount) },
      ]);
      await voidVoucher(c, locked.voucher_id, body.reason);
      await c.query("SELECT void_land_sale_record('receipt',$1)", [receiptId]);
      await audit(actorId(r), "land_sale.receipt_voided", "land_sale_receipts", receiptId, body, c);
      return { ok: true };
    });
  });
}
