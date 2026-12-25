import { z } from "zod";
import { Prisma } from "@prisma/client";
import { compare, hash } from "bcryptjs";
import {
  Fault,
  requireAccess,
  registration,
  name,
  password,
  can,
} from "@/lib/rules";
import { kinds } from "@/lib/records";
import { current } from "./auth";
import { db, type Tx } from "./db";
import { membership, onboard, settings, log } from "./tenancy";
import { limit, origin } from "./security";
import {
  activityFeed,
  actor,
  detail,
  query,
  list,
  write,
  today,
} from "./records";
import { report } from "./reports";
async function readWorkspace(
  tx: Tx,
  m: Awaited<ReturnType<typeof membership>>,
  kind: string,
  id: string | undefined,
  p: ReturnType<typeof query.parse>,
  snapshot?: string,
) {
  const orgId = m.orgId;
  switch (kind) {
    case "meta": {
      const org = await tx.organization.findUniqueOrThrow({
        where: { id: orgId },
      });
      const manage = can(m.role, "manage");
      return {
        org,
        date: snapshot ?? today(org.timezone),
        me: m,
        members: await tx.membership.findMany({
          where: { orgId },
          select: {
            id: true,
            role: true,
            active: true,
            user: { select: { name: true, email: manage } },
          },
        }),
        stages: await tx.stage.findMany({
          where: { orgId },
          orderBy: { position: "asc" },
        }),
        invitations: manage
          ? await tx.invitation.findMany({
              where: { orgId },
              select: { id: true, email: true, role: true, expires: true },
            })
          : [],
        reminders: await tx.task.count({
          where: {
            orgId,
            ownerId: m.id,
            status: { not: "Completed" },
            due: { lte: new Date(snapshot ?? today(org.timezone)) },
          },
        }),
      };
    }
    case "reports":
      return report(tx, orgId, p, snapshot);
    case "activity":
    case "audit": {
      const args = {
        where: { orgId },
        include: actor,
        orderBy: { createdAt: "desc" as const },
        take: 25,
        skip: (p.page - 1) * 25,
      };
      if (kind === "audit") {
        requireAccess(can(m.role, "manage"));
        return tx.auditLog.findMany(args);
      }
      return activityFeed(tx, orgId, args.take, args.skip);
    }
    case "search": {
      requireAccess(p.q && !p.format, 400, "Enter a search term");
      return Object.fromEntries(
        await Promise.all(
          kinds
            .slice(0, 4)
            .map(async (k) => [
              k,
              await list(tx, orgId, k, { ...p, page: 1, sort: "createdAt" }, 5),
            ]),
        ),
      );
    }
    case "pipeline": {
      const stages = await tx.stage.findMany({
        where: { orgId },
        orderBy: { position: "asc" },
      });
      const totals = await tx.deal.groupBy({
        by: ["stageId"],
        where: { orgId },
        _sum: { value: true },
        _count: true,
      });
      const deals = await tx.deal.findMany({
        where: { orgId, ...(p.status ? { stageId: p.status } : {}) },
        include: { company: { select: { name: true } } },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        take: 100,
        skip: (p.page - 1) * 100,
      });
      return { stages, totals, deals };
    }
  }

  const k = z.enum(kinds).parse(kind);
  return id ? detail(tx, orgId, k, id) : list(tx, orgId, k, p, 15, snapshot);
}
async function route(req: Request, path: string[]) {
  const [root, orgId, kind, id, action] = path;
  requireAccess(path.length <= 5, 404, "Unknown route");
  const method = req.method;
  const read = method === "GET";
  // The demo cannot select a tenant or reach the authenticated write handlers.
  if (root === "demo") {
    requireAccess(read, 403, "Read-only demo");
    requireAccess(
      orgId === "public" &&
        path.length <= 4 &&
        [
          ...kinds,
          "meta",
          "search",
          "pipeline",
          "activity",
          "reports",
        ].includes(kind) &&
        (!id || kinds.some((k) => k === kind)),
      404,
      "Unknown demo route",
    );
    const p = query.parse(Object.fromEntries(new URL(req.url).searchParams));
    await limit(
      "public-demo:" + (req.headers.get("x-real-ip") || "local"),
      600,
    );
    return db.$transaction(
      async (tx) => {
        const m = await membership(
          tx,
          "northstar-guest",
          "northstar-public-v1",
        );
        requireAccess(m.role === "Viewer" && m.id === "northstar-viewer");
        return readWorkspace(
          tx,
          m,
          kind,
          id,
          p,
          m.createdAt.toISOString().slice(0, 10),
        );
      },
      { timeout: 15000, maxWait: 5000 },
    );
  }
  let body: unknown = {};
  if (!read) {
    requireAccess(req.headers.get("origin") === origin());
    requireAccess(
      req.headers.get("content-type")?.startsWith("application/json"),
      415,
      "Expected JSON",
    );
    requireAccess(
      Number(req.headers.get("content-length")) <= 64000,
      413,
      "Request too large",
    );
    body = await req.json();
  }
  const atomic = <T>(fn: (tx: Tx) => Promise<T>) =>
    db.$transaction(fn, { isolationLevel: "Serializable", timeout: 15000 });
  if (root === "register" && method === "POST") {
    await limit("signup:" + (req.headers.get("x-real-ip") || "local"), 30);
    const data = registration.parse(body);
    const encrypted = await hash(data.password, 12);
    return atomic(async (tx) => {
      const user = await tx.user.create({
        data: { name: data.name, email: data.email, password: encrypted },
      });
      return onboard(tx, user, data.organization, data.token);
    });
  }
  const user = await current();
  requireAccess(user, 401, "Sign in required");
  if (root === "profile" && method === "PATCH") {
    const data = z
      .strictObject({
        name,
        compact: z.boolean(),
        current: password.optional(),
        password: password.optional(),
      })
      .parse(body);
    let encrypted: string | undefined;
    if (data.password) {
      await limit("password:" + user.id);
      const account = await db.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      requireAccess(
        data.current && (await compare(data.current, account.password)),
        400,
        "Incorrect current password",
      );
      encrypted = await hash(data.password, 12);
    }
    return atomic(async (tx) => {
      await tx.user.update({
        where: { id: user.id, version: user.version },
        data: {
          name: data.name,
          compact: data.compact,
          password: encrypted,
          version: encrypted ? { increment: 1 } : undefined,
        },
      });
      if (encrypted)
        for (const m of user.memberships)
          await log(tx, m, "profile", user.id, "Password changed", true);
      return {};
    });
  }
  requireAccess(root === "organizations", 404, "Unknown route");
  if (!orgId) {
    if (read) return user.memberships;
    requireAccess(method === "POST", 405, "Unsupported method");
    await limit("create:" + user.id);
    const data = z
      .strictObject({
        organization: name.optional(),
        token: z
          .string()
          .regex(/^[0-9a-f]{64}$/)
          .optional(),
      })
      .parse(body);
    return atomic((tx) => onboard(tx, user, data.organization, data.token));
  }
  if (!read)
    await limit(
      "write:" + kind + ":" + user.id,
      kind === "invitations" ? 30 : 600,
    );
  const p = query.parse(Object.fromEntries(new URL(req.url).searchParams));
  return atomic(async (tx) => {
    const m = await membership(tx, user.id, orgId);
    if (read) return readWorkspace(tx, m, kind, id, p);
    if (kind === "contacts" && id === "bulk" && method === "PATCH") {
      requireAccess(can(m.role, "write"));
      const { ids, status } = z
        .strictObject({
          ids: z.array(name).min(1).max(15),
          status: z.enum(["Active", "Prospect", "Inactive"]),
        })
        .parse(body);
      const result = await tx.contact.updateMany({
        where: { orgId, id: { in: ids } },
        data: { status },
      });
      requireAccess(result.count === ids.length, 404, "Contact unavailable");
      for (const target of ids)
        await log(
          tx,
          m,
          "contacts",
          target,
          "Updated contact status · " + status,
        );
      return result;
    }
    if (
      ["stages", "settings", "members", "invitations"].includes(kind) &&
      !read
    )
      return settings(tx, m, kind, id, method, body);
    const k = z.enum(kinds).parse(kind);
    return write(tx, m, k, id, action, method, body);
  });
}
export async function handler(
  req: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const result = await route(req, (await params).path);
    if (typeof result === "string")
      return new Response(result, {
        headers: {
          "Content-Type": "text/csv;charset=utf-8",
          "Content-Disposition": 'attachment; filename="clientflow.csv"',
          "Cache-Control": "no-store",
        },
      });
    return Response.json(
      { data: result },
      {
        status: req.method === "POST" ? 201 : 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (e) {
    let error = new Fault(500, "Unable to process request");
    if (e instanceof Fault) error = e;
    else if (e instanceof z.ZodError) {
      const issue = e.issues[0];
      error = new Fault(
        400,
        (issue.path.join(".") || "Input") + " — " + issue.message,
      );
    } else if (e instanceof SyntaxError)
      error = new Fault(400, "Malformed JSON");
    else if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2025") error = new Fault(404, "Record unavailable");
      else if (["P2002", "P2003", "P2034"].includes(e.code))
        error = new Fault(
          409,
          (
            {
              P2002: "A record already exists",
              P2003: "Invalid relationship or record still in use",
              P2034: "Concurrent change. Refresh and retry.",
            } as Record<string, string>
          )[e.code],
        );
    }
    if (error.status === 500) {
      const code =
        e instanceof Prisma.PrismaClientKnownRequestError
          ? e.code
          : "unexpected";
      console.error("CRM request failed", { code, method: req.method });
      if (["P2028", "P2024", "P1001", "P1002"].includes(code))
        error = new Fault(
          503,
          "Database temporarily unavailable. Please retry.",
        );
    }
    return Response.json({ error: error.message }, { status: error.status });
  }
}
