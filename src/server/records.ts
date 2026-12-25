import { z } from "zod";
import type { Membership, Prisma } from "@prisma/client";
import { can, requireAccess, name } from "@/lib/rules";
import { type Kind, schemas, singular, csv, fields } from "@/lib/records";
import type { Tx } from "./db";
import { log } from "./tenancy";
export const query = z.strictObject({
  q: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  sort: z.enum(["createdAt", "name", "value", "due"]).default("createdAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  status: z.string().max(150).default(""),
  owner: name.optional(),
  format: z.literal("csv").optional(),
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(30), z.literal(90), z.literal(365)]))
    .default(30),
});
export type Query = z.infer<typeof query>;
const tables = {
  contacts: "contact",
  companies: "company",
  deals: "deal",
  leads: "lead",
  tasks: "task",
} as const;
export function table(tx: Tx, k: Kind) {
  // Uniform operations below use only allowlisted fields shared by the corresponding model.
  return tx[tables[k]] as unknown as {
    findMany(args: object): Promise<Record<string, unknown>[]>;
    count(args: object): Promise<number>;
    findUniqueOrThrow(args: object): Promise<Record<string, string>>;
    delete(args: object): Promise<unknown>;
  };
}
export function today(zone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(
    new Date(),
  );
}
export async function list(
  tx: Tx,
  orgId: string,
  k: Kind,
  p: Query,
  take = 15,
  snapshot?: string,
) {
  const model = table(tx, k);
  const keys = fields[k].filter((f) =>
    [
      "name",
      "firstName",
      "lastName",
      "email",
      "phone",
      "source",
      "industry",
    ].includes(f),
  );
  const where: Record<string, unknown> = { orgId };
  if (p.q)
    where.AND = p.q.split(/\s+/).map((word) => ({
      OR: keys.map((f) => ({
        [f]: {
          contains: word.replace(/[\\%_]/g, "\\$&"),
          mode: "insensitive",
        },
      })),
    }));
  if (p.owner) where.ownerId = p.owner;
  if (k === "tasks" && ["Upcoming", "Overdue"].includes(p.status)) {
    const org = await tx.organization.findUniqueOrThrow({
      where: { id: orgId },
    });
    where.due = {
      [p.status === "Upcoming" ? "gte" : "lt"]: new Date(
        snapshot ?? today(org.timezone),
      ),
    };
    where.status = { not: "Completed" };
  } else if (p.status) {
    if (k === "deals")
      requireAccess(
        ["Open", "Won", "Lost"].includes(p.status),
        400,
        "Invalid status",
      );
    where[k === "companies" ? "industry" : "status"] = p.status;
  }
  const sort =
    p.sort === "name" && keys.includes("lastName") ? "lastName" : p.sort;
  requireAccess(
    sort === "createdAt" || fields[k].includes(sort),
    400,
    "Unsupported sort",
  );
  const rows = await model.findMany({
    where,
    orderBy: [{ [sort]: p.dir }, { id: "asc" }],
    take,
    skip: (p.page - 1) * take,
  });
  if (p.format) {
    const headers = [
      ...fields[k],
      ...(k === "deals" ? ["status"] : []),
      "createdAt",
    ];
    return csv([headers, ...rows.map((r) => headers.map((h) => r[h]))]);
  }
  return { rows, total: await model.count({ where }) };
}
export const actor = {
  owner: { select: { user: { select: { name: true } } } },
};
export async function detail(tx: Tx, orgId: string, k: Kind, id: string) {
  const row = await table(tx, k).findUniqueOrThrow({ where: { orgId, id } });
  const related: Record<string, unknown> = {};
  for (const other of Object.keys(tables) as Kind[]) {
    const fk = tables[other] + "Id";
    const reverse = tables[k] + "Id";
    if (row[fk] || fields[other].includes(reverse))
      related[other] = await table(tx, other).findMany({
        where: { orgId, ...(row[fk] ? { id: row[fk] } : { [reverse]: id }) },
        take: 50,
        orderBy: { createdAt: "desc" },
      });
  }
  const notes = await tx.note.findMany({
    where: { orgId, [tables[k] + "Id"]: id },
    include: actor,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const history = await tx.activity.findMany({
    where: { orgId, target: id },
    include: actor,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return { row, related, notes, history };
}
export function closeDate(
  status: string,
  prior?: { status: string; closed: Date | null },
) {
  return status === "Open"
    ? null
    : prior?.status === status
      ? prior.closed
      : new Date();
}
async function convert(tx: Tx, m: Membership, id: string, body: unknown) {
  const { orgId } = m;
  const { companyName, contactId } = z
    .strictObject({ companyName: name.optional(), contactId: name.optional() })
    .parse(body);
  const lead = await tx.lead.findUniqueOrThrow({ where: { orgId, id } });
  requireAccess(
    lead.status === "Qualified",
    409,
    "Only qualified leads can convert",
  );
  const { firstName, lastName, email, phone, value, ownerId } = lead;
  const existing = contactId
    ? await tx.contact.findUniqueOrThrow({ where: { orgId, id: contactId } })
    : null;
  requireAccess(
    !existing?.companyId ||
      !lead.companyId ||
      existing.companyId === lead.companyId,
    409,
    "Company mismatch",
  );
  let companyId = lead.companyId || existing?.companyId;
  if (!companyId) {
    const company = await tx.company.create({
      data: { orgId, ownerId, name: name.parse(companyName) },
    });
    companyId = company.id;
    await log(
      tx,
      m,
      "companies",
      companyId,
      "Created company · " + company.name,
    );
  }
  const contact =
    existing ??
    (await tx.contact.create({
      data: {
        orgId,
        ownerId,
        firstName,
        lastName,
        email,
        phone,
        companyId,
        status: "Prospect",
      },
    }));
  if (!existing)
    await log(
      tx,
      m,
      "contacts",
      contact.id,
      "Created contact · " + firstName + " " + lastName,
    );
  else if (!existing.companyId)
    await tx.contact.update({
      where: { id: existing.id, orgId },
      data: { companyId },
    });
  const stage = await tx.stage.findFirstOrThrow({
    where: { orgId, outcome: "Open" },
    orderBy: { position: "asc" },
  });
  const deal = await tx.deal.create({
    data: {
      orgId,
      companyId,
      ownerId,
      contactId: contact.id,
      name: firstName + " " + lastName + " opportunity",
      stageId: stage.id,
      value,
      status: "Open",
      probability: 25,
    },
  });
  await tx.lead.update({
    where: { orgId, id, status: "Qualified" },
    data: {
      companyId,
      dealId: deal.id,
      contactId: contact.id,
      status: "Converted",
    },
  });
  await log(tx, m, "deals", deal.id, "Created deal · " + deal.name);
  await log(
    tx,
    m,
    "leads",
    id,
    "Converted lead · " + firstName + " " + lastName,
  );
  return deal;
}
export async function write(
  tx: Tx,
  m: Membership,
  k: Kind,
  id: string | undefined,
  action: string | undefined,
  method: string,
  body: unknown,
) {
  const { orgId } = m;
  requireAccess(can(m.role, method === "DELETE" ? "delete" : "write"));
  const model = table(tx, k);
  const prior = id
    ? await model.findUniqueOrThrow({ where: { orgId, id } })
    : undefined;
  if (id && method === "POST" && action === "convert" && k === "leads")
    return convert(tx, m, id, body);
  if (id && method === "POST" && action === "notes") {
    const { text } = z
      .strictObject({ text: z.string().trim().min(1).max(5000) })
      .parse(body);
    const data: Prisma.NoteUncheckedCreateInput = {
      orgId,
      ownerId: m.id,
      body: text,
      [tables[k] + "Id"]: id,
    };
    await log(
      tx,
      m,
      k,
      id,
      "Added note · " + (prior?.name || prior?.firstName),
    );
    return tx.note.create({ data });
  }
  requireAccess(!action, 405, "Unsupported action");
  if (id && method === "DELETE") {
    await tx.note.deleteMany({ where: { orgId, [tables[k] + "Id"]: id } });
    await model.delete({ where: { orgId, id } });
    await log(
      tx,
      m,
      k,
      id,
      "Deleted " +
        singular[k].toLowerCase() +
        " · " +
        (prior?.name || prior?.firstName),
    );
    return {};
  }
  requireAccess(
    id ? method === "PATCH" : method === "POST",
    405,
    "Unsupported operation",
  );
  const assignment = z.object({ ownerId: name }).safeParse(body);
  if (assignment.success && assignment.data.ownerId !== prior?.ownerId)
    await tx.membership.findUniqueOrThrow({
      where: { orgId, id: assignment.data.ownerId, active: true },
    });
  const where = { orgId, id };
  let row;
  let event = id ? "Updated" : "Created";
  switch (k) {
    case "companies": {
      const data = schemas.companies.parse(body);
      row = id
        ? await tx.company.update({ where, data })
        : await tx.company.create({ data: { orgId, ...data } });
      break;
    }
    case "contacts": {
      const data = schemas.contacts.parse(body);
      row = id
        ? await tx.contact.update({ where, data })
        : await tx.contact.create({ data: { orgId, ...data } });
      break;
    }
    case "leads": {
      requireAccess(
        prior?.status !== "Converted",
        409,
        "Converted leads are locked",
      );
      const data = schemas.leads.parse(body);
      row = id
        ? await tx.lead.update({ where, data })
        : await tx.lead.create({ data: { orgId, ...data } });
      break;
    }
    case "deals": {
      const move = id && z.strictObject({ stageId: name }).safeParse(body);
      const data = move && move.success ? move.data : schemas.deals.parse(body);
      const stage = await tx.stage.findUniqueOrThrow({
        where: { orgId, id: data.stageId },
      });
      const old = id ? await tx.deal.findUniqueOrThrow({ where }) : undefined;
      const state = {
        status: stage.outcome,
        closed: closeDate(stage.outcome, old),
      };
      if (old && old.stageId !== stage.id)
        event = "Moved to " + stage.name + " ·";
      row = id
        ? await tx.deal.update({ where, data: { ...data, ...state } })
        : await tx.deal.create({
            data: { orgId, ...schemas.deals.parse(body), ...state },
          });
      break;
    }
    case "tasks": {
      const done =
        id &&
        z.strictObject({ status: z.literal("Completed") }).safeParse(body);
      row = id
        ? await tx.task.update({
            where,
            data: done && done.success ? done.data : schemas.tasks.parse(body),
          })
        : await tx.task.create({
            data: { orgId, ...schemas.tasks.parse(body) },
          });
      if (row.status === "Completed" && prior?.status !== "Completed")
        event = "Completed";
      break;
    }
  }
  const title = "name" in row ? row.name : row.firstName + " " + row.lastName;
  if (prior && prior.ownerId !== row.ownerId)
    await log(
      tx,
      m,
      k,
      row.id,
      "Reassigned " + singular[k].toLowerCase() + " · " + title,
    );
  await log(
    tx,
    m,
    k,
    row.id,
    event + " " + singular[k].toLowerCase() + " · " + title,
  );
  return row;
}

export async function activityFeed(
  tx: Tx,
  orgId: string,
  take: number,
  skip = 0,
) {
  const events = await tx.activity.findMany({
    where: { orgId },
    include: actor,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    skip,
  });
  const deleted = await tx.activity.findMany({
    where: {
      orgId,
      target: { in: events.map((e) => e.target) },
      event: { startsWith: "Deleted " },
    },
    select: { target: true },
  });
  const missing = new Set(deleted.map((e) => e.target));
  return events.map((e) => ({ ...e, removed: missing.has(e.target) }));
}
