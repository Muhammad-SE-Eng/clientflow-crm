import type { Membership } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { email, name, can, requireAccess } from "@/lib/rules";
import { digest } from "./security";
import type { Tx } from "./db";
export async function membership(tx: Tx, userId: string, orgId: string) {
  const m = await tx.membership.findUnique({
    where: { orgId_userId: { orgId, userId } },
  });
  requireAccess(m?.active);
  return m;
}
export function log(
  tx: Tx,
  m: Membership,
  kind: string,
  target: string,
  event: string,
  audit = false,
) {
  const data = { orgId: m.orgId, ownerId: m.id, target, event, kind };
  return audit ? tx.auditLog.create({ data }) : tx.activity.create({ data });
}
export async function onboard(
  tx: Tx,
  user: { id: string; email: string },
  organization?: string,
  token?: string,
) {
  if (token) {
    const invite = await tx.invitation.findUnique({
      where: { digest: digest(token) },
    });
    requireAccess(
      invite && invite.email === user.email && invite.expires > new Date(),
      400,
      "Invalid or expired invitation",
    );
    await tx.invitation.delete({ where: { id: invite.id } });
    const m = await tx.membership.create({
      data: { orgId: invite.orgId, userId: user.id, role: invite.role },
    });
    await log(tx, m, "members", m.id, "Joined as " + m.role, true);
    return m;
  }
  const org = await tx.organization.create({
    data: { name: name.parse(organization) },
  });
  const m = await tx.membership.create({
    data: { orgId: org.id, userId: user.id, role: "Owner" },
  });
  const pipeline = await tx.pipeline.create({
    data: { orgId: org.id, name: "Sales" },
  });
  await tx.stage.createMany({
    data: [
      "New Opportunity",
      "Qualified",
      "Proposal Sent",
      "Negotiation",
      "Closed Won",
      "Closed Lost",
    ].map((name, position) => ({
      orgId: org.id,
      pipelineId: pipeline.id,
      name,
      position,
      outcome: position === 4 ? "Won" : position === 5 ? "Lost" : "Open",
    })),
  });
  await log(tx, m, "organizations", org.id, "Created workspace", true);
  return m;
}
const role = z.enum(["Admin", "Member", "Viewer"]);
export async function settings(
  tx: Tx,
  m: Membership,
  kind: string,
  id: string | undefined,
  method: string,
  body: unknown,
) {
  const { orgId } = m;
  requireAccess(can(m.role, "manage"));
  if (kind === "settings" && method === "PATCH") {
    requireAccess(m.role === "Owner");
    const data = z
      .strictObject({
        name,
        currency: z.enum(Intl.supportedValuesOf("currency")),
        timezone: z.enum(["UTC", ...Intl.supportedValuesOf("timeZone")]),
      })
      .parse(body);
    const org = await tx.organization.findUniqueOrThrow({
      where: { id: orgId },
    });
    if (data.currency !== org.currency)
      requireAccess(
        !(await tx.deal.count({ where: { orgId } })) &&
          !(await tx.lead.count({ where: { orgId } })),
        409,
        "Currency is locked while deals or leads exist",
      );
    await log(tx, m, kind, orgId, "Updated organization", true);
    return tx.organization.update({ where: { id: orgId }, data });
  }
  if (kind === "invitations") {
    if (method === "POST") {
      const data = z.strictObject({ email, role }).parse(body);
      requireAccess(m.role === "Owner" || data.role !== "Admin");
      requireAccess(
        !(await tx.membership.findFirst({
          where: { orgId, user: { email: data.email } },
        })),
        409,
        "Already on this team",
      );
      const token = randomBytes(32).toString("hex");
      const values = {
        ...data,
        digest: digest(token),
        expires: new Date(Date.now() + 48 * 3600000),
      };
      const invite = await tx.invitation.upsert({
        where: { orgId_email: { orgId, email: data.email } },
        create: { orgId, ...values },
        update: values,
      });
      await log(tx, m, kind, invite.id, "Invited " + data.role, true);
      return { token };
    }
    if (method === "DELETE" && id) {
      await tx.invitation.delete({
        where: {
          orgId,
          id,
          ...(m.role === "Admin" ? { role: { not: "Admin" as const } } : {}),
        },
      });
      await log(tx, m, kind, id, "Revoked invitation", true);
      return {};
    }
  }
  if (kind === "members" && id && method === "PATCH") {
    const data = z
      .union([
        z.strictObject({ role }),
        z.strictObject({ active: z.boolean() }),
      ])
      .parse(body);
    const target = await tx.membership.findUniqueOrThrow({
      where: { orgId, id },
    });
    requireAccess(
      target.role !== "Owner" &&
        (m.role === "Owner" ||
          (target.role !== "Admin" &&
            (!("role" in data) || data.role !== "Admin"))),
    );
    await log(
      tx,
      m,
      kind,
      id,
      "role" in data
        ? target.role + " → " + data.role
        : data.active
          ? "Restored access"
          : "Suspended access",
      true,
    );
    return tx.membership.update({ where: { orgId, id }, data });
  }
  if (kind === "stages") {
    const stages = await tx.stage.findMany({
      where: { orgId },
      orderBy: { position: "asc" },
    });
    if (method === "POST") {
      const data = z.strictObject({ name }).parse(body);
      await log(tx, m, kind, orgId, "Added stage", true);
      return tx.stage.create({
        data: {
          ...data,
          orgId,
          pipelineId: stages[0].pipelineId,
          position: stages.length,
          outcome: "Open",
        },
      });
    }
    if (method === "PATCH" && id) {
      const data = z
        .strictObject({
          name,
          position: z
            .number()
            .int()
            .min(0)
            .max(stages.length - 1),
        })
        .parse(body);
      const i = stages.findIndex((s) => s.id === id);
      requireAccess(i >= 0, 404, "Stage missing");
      stages.splice(data.position, 0, stages.splice(i, 1)[0]);
      for (const [position, s] of stages.entries())
        if (s.position !== position || id === s.id)
          await tx.stage.update({
            where: { orgId, id: s.id },
            data: { position, name: s.id === id ? data.name : s.name },
          });
      await log(tx, m, kind, id, "Updated stage", true);
      return {};
    }
  }
  requireAccess(false, 405, "Unsupported operation");
}
