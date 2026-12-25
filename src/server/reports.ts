import type { Tx } from "./db";
import type { Query } from "./records";
import { csv } from "@/lib/records";

export const rate = (n: number, total: number) =>
  total ? Math.round((n / total) * 1000) / 10 : 0;

type Summary = {
  date: string;
  contacts: number;
  leads: number;
  active: number;
  value: string;
  wins: number;
  losses: number;
  revenue: string;
  series: { day: string; value: string }[];
  stages: { name: string; outcome: string; count: number }[];
  sources: { name: string; total: number; converted: number }[];
  performance: {
    name: string;
    wins: number;
    losses: number;
    revenue: string;
  }[];
  tasks: { id: string; name: string; due: string; status: string }[];
  activities: {
    id: string;
    event: string;
    target: string;
    kind: string;
    createdAt: string;
    removed: boolean;
    owner: { user: { name: string } };
  }[];
};

// One PostgreSQL statement gives all widgets the same snapshot. Prisma stores
// instants in UTC timestamp columns. Calendar boundaries use the workspace zone.
export async function report(
  tx: Tx,
  orgId: string,
  p: Query,
  snapshot?: string,
) {
  const [r] = await tx.$queryRaw<Summary[]>`
 WITH calendar AS (
   SELECT timezone, COALESCE(${snapshot ?? null}::date,(now() AT TIME ZONE timezone)::date) AS day
   FROM "Organization" WHERE id=${orgId}
 ), period AS (
   SELECT *, ((day - ${p.days - 1}::int)::timestamp AT TIME ZONE timezone) AT TIME ZONE 'UTC' AS since
   FROM calendar
 ), decisions AS (
   SELECT d."ownerId",d.status,d.value,
     to_char((d.closed AT TIME ZONE 'UTC') AT TIME ZONE p.timezone,'YYYY-MM-DD') AS day
   FROM "Deal" d CROSS JOIN period p
   WHERE d."orgId"=${orgId} AND d.closed>=p.since AND d.status IN ('Won','Lost')
 ), daily AS (
   SELECT day,sum(value)::text AS value FROM decisions WHERE status='Won' GROUP BY day
 ), by_stage AS (
   SELECT s.name,s.outcome,s.position,count(d.id) AS count
   FROM "Stage" s LEFT JOIN "Deal" d ON d."orgId"=s."orgId" AND d."stageId"=s.id
   WHERE s."orgId"=${orgId} GROUP BY s.id
 ), by_source AS (
   SELECT l.source AS name,count(*) AS total,count(*) FILTER(WHERE l.status='Converted') AS converted
   FROM "Lead" l CROSS JOIN period p WHERE l."orgId"=${orgId} AND l."createdAt">=p.since GROUP BY l.source
 ), team AS (
   SELECT u.name,count(*) FILTER(WHERE d.status='Won') AS wins,
     count(*) FILTER(WHERE d.status='Lost') AS losses,
     trim_scale(coalesce(sum(d.value) FILTER(WHERE d.status='Won'),0))::text AS revenue
   FROM "Membership" m JOIN "User" u ON u.id=m."userId"
   LEFT JOIN decisions d ON d."ownerId"=m.id WHERE m."orgId"=${orgId} GROUP BY m.id,u.name
 ), upcoming AS (
   SELECT id,name,to_char(due,'YYYY-MM-DD') AS due,status FROM "Task"
   WHERE "orgId"=${orgId} AND status <> 'Completed' ORDER BY due,id LIMIT 5
 ), recent AS (
   SELECT a.* FROM "Activity" a WHERE a."orgId"=${orgId} ORDER BY a."createdAt" DESC,a.id DESC LIMIT 5
 ), events AS (
   SELECT a.id,a.kind,a.target,a.event,
     to_char(a."createdAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
     jsonb_build_object('user',jsonb_build_object('name',u.name)) AS owner,
     EXISTS(SELECT 1 FROM "Activity" old WHERE old."orgId"=a."orgId" AND old.target=a.target AND old.event LIKE 'Deleted %') AS removed
   FROM recent a JOIN "Membership" m ON m.id=a."ownerId" AND m."orgId"=a."orgId"
   JOIN "User" u ON u.id=m."userId"
 )
 SELECT to_char(p.day,'YYYY-MM-DD') AS date,
   (SELECT count(*)::int FROM "Contact" WHERE "orgId"=${orgId}) AS contacts,
   (SELECT count(*)::int FROM "Lead" WHERE "orgId"=${orgId} AND status IN ('New','Contacted','Qualified')) AS leads,
   pipeline.active,pipeline.value,results.wins,results.losses,results.revenue,
   coalesce((SELECT jsonb_agg(d ORDER BY d.day) FROM daily d),'[]') AS series,
   coalesce((SELECT jsonb_agg(to_jsonb(s)-'position' ORDER BY s.position) FROM by_stage s),'[]') AS stages,
   coalesce((SELECT jsonb_agg(l ORDER BY l.name) FROM by_source l),'[]') AS sources,
   coalesce((SELECT jsonb_agg(t ORDER BY t.name) FROM team t),'[]') AS performance,
   coalesce((SELECT jsonb_agg(t ORDER BY t.due,t.id) FROM upcoming t),'[]') AS tasks,
   coalesce((SELECT jsonb_agg(e ORDER BY e."createdAt" DESC,e.id DESC) FROM events e),'[]') AS activities
 FROM period p CROSS JOIN (
   SELECT count(*)::int AS active,trim_scale(coalesce(sum(value),0))::text AS value
   FROM "Deal" WHERE "orgId"=${orgId} AND status='Open'
 ) pipeline CROSS JOIN (
   SELECT (count(*) FILTER(WHERE status='Won'))::int AS wins,
     (count(*) FILTER(WHERE status='Lost'))::int AS losses,
     trim_scale(coalesce(sum(value) FILTER(WHERE status='Won'),0))::text AS revenue FROM decisions
 ) results`;
  if (p.format)
    return csv([
      ["Owner", "Won", "Lost", "Revenue"],
      ...r.performance.map((t) => [t.name, t.wins, t.losses, t.revenue]),
    ]);
  return { ...r, winRate: rate(r.wins, r.wins + r.losses) };
}
