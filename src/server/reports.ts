import type { Tx } from "./db";
import { activityFeed, type Query, today } from "./records";
import { csv } from "@/lib/records";
export const rate = (n: number, total: number) =>
  total ? Math.round((n / total) * 1000) / 10 : 0;
export async function report(
  tx: Tx,
  orgId: string,
  p: Query,
  snapshot?: string,
) {
  const { timezone } = await tx.organization.findUniqueOrThrow({
    where: { id: orgId },
  });
  const date = snapshot ?? today(timezone);
  const [start] = await tx.$queryRaw<
    { since: Date }[]
  >`SELECT ((${date}::date - ${p.days - 1}::int)::timestamp AT TIME ZONE ${timezone}) AT TIME ZONE 'UTC' AS since`;
  const range = { gte: start.since };
  const contacts = await tx.contact.count({ where: { orgId } });
  const leads = await tx.lead.count({
    where: { orgId, status: { in: ["New", "Contacted", "Qualified"] } },
  });
  const active = await tx.deal.aggregate({
    where: { orgId, status: "Open" },
    _sum: { value: true },
    _count: true,
  });
  const closed = await tx.deal.groupBy({
    by: ["status"],
    where: { orgId, closed: range },
    _count: true,
    _sum: { value: true },
  });
  const won = closed.find((x) => x.status === "Won");
  const wins = won?._count || 0;
  const losses = closed.find((x) => x.status === "Lost")?._count || 0;
  const revenue = won?._sum.value?.toString() || "0";
  const series = await tx.$queryRaw<
    { day: string; value: string }[]
  >`SELECT to_char(("closed" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone},'YYYY-MM-DD') AS day, sum("value")::text AS value FROM "Deal" WHERE "orgId"=${orgId} AND "status"='Won' AND "closed">=${start.since} GROUP BY 1 ORDER BY 1`;
  const stages = await tx.stage.findMany({
    where: { orgId },
    orderBy: { position: "asc" },
    include: { _count: { select: { listDeal: true } } },
  });
  const sources = await tx.lead.groupBy({
    by: ["source", "status"],
    where: { orgId, createdAt: range },
    _count: true,
  });
  const grouped = new Map<
    string,
    { name: string; total: number; converted: number }
  >();
  for (const s of sources) {
    const r = grouped.get(s.source) ?? {
      name: s.source,
      total: 0,
      converted: 0,
    };
    r.total += s._count;
    if (s.status === "Converted") r.converted += s._count;
    grouped.set(s.source, r);
  }
  const owners = await tx.deal.groupBy({
    by: ["ownerId", "status"],
    where: { orgId, closed: range },
    _sum: { value: true },
    _count: true,
  });
  const team = await tx.membership.findMany({
    where: { orgId },
    select: { id: true, user: { select: { name: true } } },
  });
  const performance = team.map((t) => {
    const deals = owners.filter((o) => o.ownerId === t.id);
    const won = deals.find((d) => d.status === "Won");
    return {
      name: t.user.name,
      wins: won?._count || 0,
      losses: deals.find((d) => d.status === "Lost")?._count || 0,
      revenue: won?._sum.value?.toString() || "0",
    };
  });
  if (p.format)
    return csv([
      ["Owner", "Won", "Lost", "Revenue"],
      ...performance.map((r) => Object.values(r)),
    ]);
  const tasks = await tx.task.findMany({
    where: { orgId, status: { not: "Completed" } },
    orderBy: { due: "asc" },
    take: 5,
  });
  const activities = await activityFeed(tx, orgId, 5);
  return {
    date,
    contacts,
    leads,
    active: active._count,
    value: active._sum.value?.toString() || "0",
    wins,
    losses,
    revenue,
    winRate: rate(wins, wins + losses),
    series,
    stages: stages.map((s) => ({
      name: s.name,
      count: s._count.listDeal,
      outcome: s.outcome,
    })),
    sources: [...grouped.values()],
    performance,
    tasks,
    activities,
  };
}
