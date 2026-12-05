import argon2 from "argon2";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  agreementStatus,
  areaSettingsSchema,
  can,
  defaultAreaSettings,
  roles,
} from "@baloch/shared";
import { audit, pool, transaction } from "./db";
import { accountingError as fail } from "./journal";
import { readSales } from "./sales";

const active = "v.status='posted' AND v.reversal_of IS NULL";
const uuid = z.string().uuid();
const actorId = (r: FastifyRequest) => r.actor!.id;
const projectCode = z.string().regex(/^P-\d+$/);
const num = (v: unknown) => Number(v ?? 0);

export function registerSystem(app: FastifyInstance) {
  const admin = { config: { permission: "users" as const } };
  const ledger = { config: { permission: "ledger" as const } };

  // ----- Dashboard -----
  app.get("/api/dashboard", { config: { permission: "projects" } }, async (r) => {
    const projects = (
      await pool.query(
        "SELECT id,code,name,draft,details->>'status' AS status,details->>'type' AS type FROM projects ORDER BY updated_at DESC",
      )
    ).rows;
    if (!can(r.actor!.role, "ledger")) return { finance: false, projects };
    const balances = (
      await pool.query(
        `SELECT a.code,a.class,coalesce(sum(l.debit-l.credit),0) AS net,m.kind
         FROM accounts a LEFT JOIN (journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active}) ON l.account_code=a.code
         LEFT JOIN money_accounts m ON m.code=a.code WHERE a.book='company' GROUP BY a.code,m.kind`,
      )
    ).rows.map((row) => ({ ...row, net: num(row.net) }));
    const sum = (filter: (b: (typeof balances)[number]) => boolean) =>
      balances.filter(filter).reduce((s, b) => s + b.net, 0);
    const month = new Date().toLocaleDateString("en-CA").slice(0, 8) + "01";
    const monthTotals = (
      await pool.query(
        `SELECT a.class,coalesce(sum(l.debit-l.credit),0) AS net FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active}
         JOIN accounts a ON a.code=l.account_code AND a.book='company' WHERE v.date>=$1 GROUP BY a.class`,
        [month],
      )
    ).rows;
    const monthly = (cls: string) => num(monthTotals.find((t) => t.class === cls)?.net);
    const overdue: {
      projectCode: string;
      projectName: string;
      customer: string;
      label: string;
      dueDate: string;
      amount: number;
    }[] = [];
    let unitsTotal = 0,
      unitsSold = 0,
      salesRemaining = 0;
    for (const project of projects) {
      const sheet = await readSales(pool, project.id);
      unitsTotal += sheet.units.filter((u) => u.is_active).length;
      for (const a of sheet.agreements.filter((x) => x.status === "active")) {
        unitsSold++;
        salesRemaining += agreementStatus(a).remaining;
        for (const row of agreementStatus(a).schedule.filter((s) => s.status === "overdue"))
          overdue.push({
            projectCode: project.code,
            projectName: project.name,
            customer: a.customer_name,
            label: row.label,
            dueDate: row.due_date,
            amount: row.amount - row.paid,
          });
      }
    }
    const recent = (
      await pool.query(
        `SELECT v.id,v.date::text,v.narration,j.name AS project,
          (SELECT sum(l.debit) FROM journal_lines l JOIN accounts a ON a.code=l.account_code AND a.book='company' WHERE l.voucher_id=v.id) AS amount,
          (SELECT coalesce(sum(l.debit-l.credit),0) FROM journal_lines l JOIN accounts a ON a.code=l.account_code AND a.book='company'
            WHERE l.voucher_id=v.id AND l.account_code IN (SELECT code FROM money_accounts)) AS money_change
         FROM journal_vouchers v LEFT JOIN projects j ON j.id=v.project_id
         WHERE ${active} AND EXISTS(SELECT 1 FROM journal_lines l JOIN accounts a ON a.code=l.account_code AND a.book='company' WHERE l.voucher_id=v.id)
         ORDER BY v.created_at DESC LIMIT 8`,
      )
    ).rows.map(({ money_change, ...row }) => ({
      ...row,
      amount: num(row.amount),
      // Positive when money came into a bank or cash account, negative when it went out.
      moneyChange: num(money_change),
    }));
    const byProject = (
      await pool.query(
        `SELECT l.project_id,
          coalesce(sum(l.credit-l.debit) FILTER (WHERE a.class='Revenue'),0) AS revenue,
          coalesce(sum(l.debit-l.credit) FILTER (WHERE a.class IN ('Cost of Sales','Expense')),0) AS costs,
          coalesce(sum(l.debit-l.credit) FILTER (WHERE a.code IN (SELECT code FROM money_accounts)),0) AS cash
         FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active}
         JOIN accounts a ON a.code=l.account_code AND a.book='company' WHERE l.project_id IS NOT NULL GROUP BY l.project_id`,
      )
    ).rows;
    return {
      finance: true,
      money: {
        bank: sum((b) => b.kind === "bank"),
        cash: sum((b) => b.kind === "cash"),
      },
      // What buyers still have to pay: unit sales not yet paid plus land buyers and other dues.
      receivables: sum((b) => b.code === "1100") + salesRemaining,
      payables: -sum((b) => ["2000", "2010", "2100"].includes(b.code)),
      advances: -sum((b) => b.code === "2200"),
      loans: -sum((b) => b.code === "2300"),
      landHeld: sum((b) => b.code === "1400"),
      month: {
        from: month,
        revenue: -monthly("Revenue"),
        costs: monthly("Cost of Sales") + monthly("Expense"),
      },
      units: { total: unitsTotal, sold: unitsSold },
      overdue: overdue.sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      recent,
      projects: projects.map((p) => {
        const t = byProject.find((x) => x.project_id === p.id);
        return {
          ...p,
          revenue: num(t?.revenue),
          costs: num(t?.costs),
          cash: num(t?.cash),
        };
      }),
    };
  });

  // ----- Company profile and closed periods -----
  app.get("/api/settings/company", async () => {
    const profile = (
      await pool.query(
        `SELECT company_name AS "companyName",administrator_name AS "administratorName",address,phone,email,tax_number AS "taxNumber" FROM desktop_profile WHERE singleton`,
      )
    ).rows[0];
    const lock = (
      await pool.query(
        'SELECT lock_date::text AS "lockDate" FROM accounting_settings WHERE singleton',
      )
    ).rows[0];
    return {
      profile: profile ?? {
        companyName: "Baloch Builders & Developers",
        administratorName: "",
        address: "",
        phone: "",
        email: "",
        taxNumber: "",
      },
      lockDate: lock?.lockDate ?? null,
    };
  });
  app.put("/api/settings/company", { config: { permission: "settings" } }, async (r) => {
    const text = (max: number) => z.string().trim().max(max).default("");
    const d = z
      .object({
        companyName: z.string().trim().min(1).max(150),
        administratorName: z.string().trim().min(1).max(150),
        address: text(300),
        phone: text(60),
        email: z.string().trim().max(254).email().or(z.literal("")).default(""),
        taxNumber: text(60),
      })
      .parse(r.body);
    return transaction(actorId(r), async (c) => {
      const values = [d.companyName, d.administratorName, d.address, d.phone, d.email, d.taxNumber];
      const updated = await c.query(
        "UPDATE desktop_profile SET company_name=$1,administrator_name=$2,address=$3,phone=$4,email=$5,tax_number=$6,updated_at=now() WHERE singleton",
        values,
      );
      if (!updated.rowCount)
        await c.query(
          "INSERT INTO desktop_profile(company_name,administrator_name,address,phone,email,tax_number,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [...values, actorId(r)],
        );
      return { ok: true };
    });
  });
  app.put("/api/settings/lock-date", { config: { permission: "periods" } }, async (r) => {
    const { lockDate } = z.object({ lockDate: z.string().date().nullable() }).parse(r.body);
    if (lockDate && lockDate >= new Date().toLocaleDateString("en-CA"))
      throw fail("Close the books only up to a date in the past.");
    return transaction(actorId(r), async (c) => {
      await c.query(
        "UPDATE accounting_settings SET lock_date=$1,updated_by=$2,updated_at=now() WHERE singleton",
        [lockDate, actorId(r)],
      );
      await audit(actorId(r), "period.lock_changed", "accounting_settings", null, { lockDate }, c);
      return { lockDate };
    });
  });

  // ----- Area units -----
  const readArea = async () => {
    const row = (
      await pool.query(
        'SELECT land_unit AS "landUnit",marla_sqft::float8 AS "marlaSqft" FROM accounting_settings WHERE singleton',
      )
    ).rows[0];
    return row ? areaSettingsSchema.parse(row) : defaultAreaSettings;
  };
  app.get("/api/settings/area", async () => readArea());
  app.put("/api/settings/area", { config: { permission: "settings" } }, async (r) => {
    const d = areaSettingsSchema.parse(r.body);
    return transaction(actorId(r), async (c) => {
      await c.query(
        "UPDATE accounting_settings SET land_unit=$1,marla_sqft=$2,updated_by=$3,updated_at=now() WHERE singleton",
        [d.landUnit, d.marlaSqft, actorId(r)],
      );
      await audit(actorId(r), "settings.area_changed", "accounting_settings", null, d, c);
      return d;
    });
  });

  // ----- Users -----
  const userColumns = `id,username,email,role,active,created_at AS "createdAt",(totp_secret IS NOT NULL) AS "twoFactor"`;
  const password = z.string().min(12, "Use at least 12 characters.").max(256);
  app.get(
    "/api/users",
    admin,
    async () =>
      (await pool.query(`SELECT ${userColumns} FROM users ORDER BY active DESC,username`)).rows,
  );
  app.post("/api/users", admin, async (r) => {
    const d = z
      .object({
        username: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9_.-]{3,64}$/, "Use 3-64 letters, numbers, dots, dashes or underscores."),
        email: z.string().trim().toLowerCase().email().max(254),
        role: z.enum(roles),
        password,
      })
      .parse(r.body);
    const hash = await argon2.hash(d.password, { type: argon2.argon2id });
    return transaction(actorId(r), async (c) => {
      const row = (
        await c.query(
          `INSERT INTO users(username,email,password_hash,role,created_by) VALUES($1,$2,$3,$4,$5) RETURNING ${userColumns}`,
          [d.username, d.email, hash, d.role, actorId(r)],
        )
      ).rows[0];
      await audit(actorId(r), "user.created", "users", row.id, { role: d.role }, c);
      return row;
    });
  });
  app.put("/api/users/:userId", admin, async (r) => {
    const { userId } = z.object({ userId: uuid }).parse(r.params);
    const d = z
      .object({ role: z.enum(roles), active: z.boolean(), password: password.optional() })
      .parse(r.body);
    return transaction(actorId(r), async (c) => {
      const user = (await c.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [userId])).rows[0];
      if (!user) throw fail("User not found.", 404);
      if (userId === actorId(r) && (d.role !== "admin" || !d.active))
        throw fail("You cannot remove your own administrator access.");
      if (user.role === "admin" && (d.role !== "admin" || !d.active)) {
        const admins = (
          await c.query("SELECT count(*)::int AS n FROM users WHERE role='admin' AND active")
        ).rows[0].n;
        if (admins <= 1) throw fail("Keep at least one active administrator.");
      }
      const hash = d.password ? await argon2.hash(d.password, { type: argon2.argon2id }) : null;
      const row = (
        await c.query(
          `UPDATE users SET role=$2,active=$3,password_hash=coalesce($4,password_hash),updated_at=now() WHERE id=$1 RETURNING ${userColumns}`,
          [userId, d.role, d.active, hash],
        )
      ).rows[0];
      if (hash || !d.active || d.role !== user.role)
        await c.query("DELETE FROM sessions WHERE user_id=$1", [userId]);
      await audit(
        actorId(r),
        "user.updated",
        "users",
        userId,
        { role: d.role, active: d.active, passwordReset: !!hash },
        c,
      );
      return row;
    });
  });
  app.get(
    "/api/audit",
    { config: { permission: "audit" } },
    async () =>
      (
        await pool.query(
          `SELECT a.id,a.action,a.entity,a.entity_id AS "entityId",a.created_at AS "createdAt",u.username
         FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 200`,
        )
      ).rows,
  );

  // ----- Documents -----
  const docColumns = `d.id,d.project_id AS "projectId",d.parcel_id AS "parcelId",d.party_id AS "partyId",d.category,d.name,
    d.content_type AS "contentType",d.size,d.notes,d.archived,d.created_at AS "createdAt",j.code AS "projectCode",j.name AS "projectName",p.name AS "partyName"`;
  const docFrom =
    "FROM documents d LEFT JOIN projects j ON j.id=d.project_id LEFT JOIN parties p ON p.id=d.party_id";
  app.get("/api/documents", { config: { permission: "projects" } }, async (r) => {
    const q = z
      .object({
        project: projectCode.optional(),
        partyId: uuid.optional(),
        land: z.enum(["1"]).optional(),
        archived: z.enum(["1"]).optional(),
      })
      .parse(r.query);
    if (q.partyId && !can(r.actor!.role, "ledger")) throw fail("Permission denied", 403);
    const { rows } = await pool.query(
      `SELECT ${docColumns} ${docFrom}
       WHERE ($1::text IS NULL OR j.code=$1) AND ($2::uuid IS NULL OR d.party_id=$2)
       AND ($3::boolean IS FALSE OR d.parcel_id IS NOT NULL) AND (d.archived=false OR $4)
       AND ($5 OR d.party_id IS NULL OR d.project_id IS NOT NULL)
       ORDER BY d.created_at DESC`,
      [q.project ?? null, q.partyId ?? null, !!q.land, !!q.archived, can(r.actor!.role, "ledger")],
    );
    return rows;
  });
  app.post("/api/documents", { config: { permission: "manageProjects" } }, async (r) => {
    const d = z
      .object({
        project: projectCode.optional(),
        parcelId: uuid.optional(),
        partyId: uuid.optional(),
        category: z.string().trim().min(1).max(60).default("Other"),
        name: z.string().trim().min(1).max(255),
        contentType: z.string().trim().max(120).default("application/octet-stream"),
        content: z.string().base64().min(4).max(14_000_000),
        notes: z.string().trim().max(1000).default(""),
      })
      .parse(r.body);
    const size = Buffer.from(d.content, "base64").length;
    if (size > 10 * 1024 * 1024) throw fail("Files must be 10 MB or smaller.");
    return transaction(actorId(r), async (c) => {
      let projectId: string | null = null;
      if (d.project) {
        const project = (
          await c.query("SELECT id,details FROM projects WHERE code=$1", [d.project])
        ).rows[0];
        if (!project) throw fail("Project not found.", 404);
        projectId = project.id;
        if (
          d.parcelId &&
          !((project.details.landParcels ?? []) as { id: string }[]).some(
            (p) => p.id === d.parcelId,
          )
        )
          throw fail("Select a land parcel from this project.");
      } else if (d.parcelId) throw fail("Choose the project for this land.");
      if (!projectId && !d.partyId) throw fail("Attach the file to a project or a party.");
      if (d.partyId && !(await c.query("SELECT 1 FROM parties WHERE id=$1", [d.partyId])).rowCount)
        throw fail("Select a valid party.");
      const row = (
        await c.query(
          `INSERT INTO documents(project_id,parcel_id,party_id,category,name,content_type,size,content,notes)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [
            projectId,
            d.parcelId ?? null,
            d.partyId ?? null,
            d.category,
            d.name,
            d.contentType,
            size,
            d.content,
            d.notes,
          ],
        )
      ).rows[0];
      await audit(actorId(r), "document.added", "documents", row.id, { name: d.name }, c);
      return (await c.query(`SELECT ${docColumns} ${docFrom} WHERE d.id=$1`, [row.id])).rows[0];
    });
  });
  app.get("/api/documents/:docId", { config: { permission: "projects" } }, async (r) => {
    const { docId } = z.object({ docId: uuid }).parse(r.params);
    const row = (
      await pool.query(
        'SELECT name,content_type AS "contentType",content,project_id,party_id FROM documents WHERE id=$1',
        [docId],
      )
    ).rows[0];
    if (!row) throw fail("Document not found.", 404);
    if (!row.project_id && !can(r.actor!.role, "ledger")) throw fail("Permission denied", 403);
    return { name: row.name, contentType: row.contentType, content: row.content };
  });
  app.post(
    "/api/documents/:docId/archive",
    { config: { permission: "manageProjects" } },
    async (r) => {
      const { docId } = z.object({ docId: uuid }).parse(r.params);
      const { archived } = z.object({ archived: z.boolean() }).parse(r.body);
      return transaction(actorId(r), async (c) => {
        const result = await c.query("UPDATE documents SET archived=$2 WHERE id=$1", [
          docId,
          archived,
        ]);
        if (!result.rowCount) throw fail("Document not found.", 404);
        await audit(
          actorId(r),
          archived ? "document.archived" : "document.restored",
          "documents",
          docId,
          null,
          c,
        );
        return { ok: true };
      });
    },
  );

  // ----- Project parties -----
  app.get("/api/projects/:id/parties", ledger, async (r) => {
    const code = projectCode.parse((r.params as { id: string }).id);
    const project = (await pool.query("SELECT id FROM projects WHERE code=$1", [code])).rows[0];
    if (!project) throw fail("Project not found.", 404);
    const { rows } = await pool.query(
      `SELECT p.id,p.name,p.type,p.phone,
        coalesce(sum(l.debit-l.credit) FILTER (WHERE l.account_code='1100'),0) AS receivable,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE l.account_code IN ('2000','2010')),0) AS payable,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE l.account_code='2200'),0) AS advances,
        coalesce(sum(l.credit-l.debit) FILTER (WHERE l.account_code='2300'),0) AS loans,
        coalesce((
          SELECT sum(x.debit) FROM journal_lines x
          JOIN accounts xa ON xa.code=x.account_code AND xa.book='company'
          WHERE xa.class IN ('Cost of Sales','Expense') AND x.project_id=$1
            AND x.voucher_id = ANY(array_agg(DISTINCT v.id))
            AND (x.party_id IS NULL OR x.party_id=p.id)
        ),0) AS spent,
        count(DISTINCT v.id)::int AS entries
       FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active}
       JOIN accounts a ON a.code=l.account_code AND a.book='company'
       JOIN parties p ON p.id=l.party_id
       WHERE v.id IN (SELECT voucher_id FROM journal_lines WHERE project_id=$1)
       GROUP BY p.id ORDER BY p.type,p.name`,
      [project.id],
    );
    return rows.map((row) => ({
      ...row,
      receivable: num(row.receivable),
      payable: num(row.payable),
      advances: num(row.advances),
      loans: num(row.loans),
      spent: num(row.spent),
    }));
  });

  // ----- Project spending grouped by kind (materials, labour, thekedar...) -----
  app.get("/api/projects/:id/spending", ledger, async (r) => {
    const code = projectCode.parse((r.params as { id: string }).id);
    const project = (await pool.query("SELECT id FROM projects WHERE code=$1", [code])).rows[0];
    if (!project) throw fail("Project not found.", 404);
    const { rows } = await pool.query(
      `SELECT a.code,a.name,a.class,coalesce(sum(l.debit-l.credit),0) AS amount,
        count(DISTINCT v.id)::int AS entries
       FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active}
       JOIN accounts a ON a.code=l.account_code AND a.book='company'
       WHERE l.project_id=$1 AND a.class IN ('Cost of Sales','Expense')
       GROUP BY a.code,a.name,a.class ORDER BY a.code`,
      [project.id],
    );
    return rows
      .map((row) => ({ ...row, amount: num(row.amount) }))
      .filter((row) => row.amount !== 0);
  });

  // ----- Partners: investments and profit share -----
  app.get("/api/partners/summary", ledger, async () => {
    const projects = (
      await pool.query(
        "SELECT id,code,name,details->'feasibility'->'partners' AS plan FROM projects ORDER BY name",
      )
    ).rows;
    const capital = (
      await pool.query(
        `SELECT l.project_id,l.partner_id,m.name,m.role,
          coalesce(sum(l.credit) FILTER (WHERE l.account_code='3000'),0) AS contributed,
          coalesce(sum(l.debit) FILTER (WHERE l.account_code='3000'),0) AS returned,
          coalesce(sum(l.debit-l.credit) FILTER (WHERE l.account_code='3100'),0) AS distributed
         FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active} JOIN partners m ON m.id=l.partner_id
         WHERE l.account_code IN ('3000','3100') GROUP BY l.project_id,l.partner_id,m.name,m.role`,
      )
    ).rows;
    const profits = (
      await pool.query(
        `SELECT l.project_id,coalesce(sum(l.credit-l.debit),0) AS profit
         FROM journal_lines l JOIN journal_vouchers v ON v.id=l.voucher_id AND ${active}
         JOIN accounts a ON a.code=l.account_code AND a.book='company' AND a.class IN ('Revenue','Cost of Sales','Expense')
         WHERE l.project_id IS NOT NULL GROUP BY l.project_id`,
      )
    ).rows;
    const names = new Map(
      (await pool.query("SELECT id,name,role FROM partners")).rows.map((p) => [p.id, p]),
    );
    const rows = [];
    for (const project of projects) {
      const plan = (
        (project.plan ?? []) as {
          partnerId?: string;
          name: string;
          capital: number;
          profitSharePercent?: number;
        }[]
      ).filter((p) => p.partnerId);
      const actual = capital.filter((c) => c.project_id === project.id);
      const ids = new Set([...plan.map((p) => p.partnerId!), ...actual.map((a) => a.partner_id)]);
      if (!ids.size) continue;
      const contributedTotal = actual.reduce((s, a) => s + num(a.contributed) - num(a.returned), 0);
      const planTotal = plan.reduce((s, p) => s + (p.capital || 0), 0);
      const explicit = plan.some((p) => p.profitSharePercent);
      const profit = num(profits.find((p) => p.project_id === project.id)?.profit);
      for (const partnerId of ids) {
        const planned = plan.filter((p) => p.partnerId === partnerId);
        const a = actual.find((x) => x.partner_id === partnerId);
        const net = num(a?.contributed) - num(a?.returned);
        const share = explicit
          ? planned.reduce((s, p) => s + (p.profitSharePercent ?? 0), 0)
          : planTotal
            ? (planned.reduce((s, p) => s + (p.capital || 0), 0) / planTotal) * 100
            : contributedTotal
              ? (net / contributedTotal) * 100
              : 0;
        const earned = Math.round((profit * share) / 100);
        const distributed = num(a?.distributed);
        rows.push({
          id: `${project.code}:${partnerId}`,
          projectCode: project.code,
          projectName: project.name,
          partnerId,
          partnerName: names.get(partnerId)?.name ?? planned[0]?.name ?? "Partner",
          committed: planned.reduce((s, p) => s + (p.capital || 0), 0),
          contributed: num(a?.contributed),
          returned: num(a?.returned),
          netCapital: net,
          sharePercent: Math.round(share * 100) / 100,
          shareBasis: explicit ? "Agreed share" : planTotal ? "Planned capital" : "Capital paid in",
          projectProfit: profit,
          profitShare: earned,
          distributed,
          undistributed: earned - distributed,
        });
      }
    }
    return rows;
  });
}
