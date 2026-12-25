import { useState } from "react";
import useSWR from "swr";
import {
  Users,
  ScanFace,
  Handshake,
  Wallet,
  TrendingUp,
  Target,
  CalendarDays,
  ArrowRight,
  Download,
} from "lucide-react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  ResponsiveContainer,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { type Row } from "@/lib/records";
import { type Context, State, api, Empty } from "./shared";
import { Complete, Due } from "./Records";
import { Events, type EventRow } from "./Timeline";
type Report = {
  contacts: number;
  leads: number;
  active: number;
  value: string;
  revenue: string;
  winRate: number;
  wins: number;
  losses: number;
  date: string;
  series: { day: string; value: string }[];
  stages: { name: string; count: number; outcome: string }[];
  sources: { name: string; total: number; converted: number }[];
  performance: {
    name: string;
    wins: number;
    losses: number;
    revenue: string;
  }[];
  tasks: Row[];
  activities: EventRow[];
};
const axis = {
  axisLine: false,
  tickLine: false,
  tick: { fill: "#60718a", fontSize: 11 },
};
export default function Dashboard({
  ctx,
  reports,
}: {
  ctx: Context;
  reports: boolean;
}) {
  const [days, set] = useState(30);
  const url = ctx.base + "/reports?days=" + days;
  const { data: r, error } = useSWR<Report>(url, api);
  if (!r) return <State error={error} />;
  const metrics = [
    ["Total contacts", r.contacts, Users, "contacts"],
    ["Open leads", r.leads, ScanFace, "leads"],
    ["Active deals", r.active, Handshake, "deals"],
    ["Pipeline value", ctx.money(r.value), Wallet, "pipeline"],
    ["Won revenue", ctx.money(r.revenue), TrendingUp, "reports"],
    ["Win rate", r.winRate + "%", Target, "reports"],
  ] as const;
  const series = Array.from({ length: days }, (_, i) => {
    const date = new Date(Date.parse(r.date) - (days - i - 1) * 86400000);
    const day = date.toISOString().slice(0, 10);
    return {
      day: date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
      amount: Number(r.series.find((s) => s.day === day)?.value || 0),
    };
  });
  const outcomes = [
    { name: "Won", value: r.wins },
    { name: "Lost", value: r.losses },
  ];
  const sources = r.sources.slice().sort((a, b) => b.total - a.total);
  return (
    <>
      <div className="between heading">
        <h1>{reports ? "Reports" : "Overview"}</h1>
        <div className="row">
          {reports && (
            <a className="btn" href={url + "&format=csv"}>
              <Download size={15} />
              Export team CSV
            </a>
          )}
          <div className="range">
            <CalendarDays size={16} />
            <select
              aria-label="Reporting period"
              value={days}
              onChange={(e) => set(+e.target.value)}
            >
              {[30, 90, 365].map((d) => (
                <option value={d} key={d}>
                  Last {d} days
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
      <div className="metrics">
        {metrics.map(([name, value, Icon, path]) => (
          <a key={name} className="panel" href={"#" + path}>
            <div className="row">
              <Icon size={17} />
              {name}
            </div>
            <b>{value}</b>
          </a>
        ))}
      </div>
      <div className="charts">
        <section className="panel">
          <div className="between">
            <h2>Revenue over time</h2>
            <small className="legend">
              Won deals · {ctx.meta.org.currency}
            </small>
          </div>
          <div className="graph">
            {r.series.length ? (
              <ResponsiveContainer>
                <AreaChart
                  data={series}
                  margin={{ top: 8, right: 15, bottom: 0, left: -9 }}
                >
                  <defs>
                    <linearGradient id="blue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563eb" stopOpacity={0.2} />
                      <stop
                        offset="100%"
                        stopColor="#2563eb"
                        stopOpacity={0.01}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke="#e4eaf1"
                    strokeDasharray="4 4"
                  />
                  <XAxis {...axis} dataKey="day" minTickGap={30} dy={9} />
                  <YAxis
                    {...axis}
                    tickFormatter={(v) =>
                      Intl.NumberFormat("en", { notation: "compact" }).format(v)
                    }
                  />
                  <Tooltip
                    formatter={(v) => [ctx.money(String(v)), "Revenue"]}
                  />
                  <Area
                    isAnimationActive={false}
                    dataKey="amount"
                    type="monotone"
                    stroke="#2563eb"
                    fill="url(#blue)"
                    strokeWidth={2.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <Empty text="No won deals in this period" />
            )}
          </div>
        </section>
        <section className="panel">
          <div className="between">
            <h2>Deals by stage</h2>
            <a href="#pipeline" aria-label="Open pipeline" className="link">
              <ArrowRight size={17} />
            </a>
          </div>
          <div className="stages">
            {r.stages.map((s) => (
              <div key={s.name}>
                <span>{s.name}</span>
                <div>
                  <i
                    style={{
                      width:
                        (100 * s.count) /
                          Math.max(1, ...r.stages.map((x) => x.count)) +
                        "%",
                      background:
                        s.outcome === "Won"
                          ? "#16835d"
                          : s.outcome === "Lost"
                            ? "#d45a63"
                            : "#3978ea",
                    }}
                  />
                </div>
                <b>{s.count}</b>
              </div>
            ))}
          </div>
        </section>
        {!reports && (
          <>
            <section className="panel">
              <div className="between mb-2">
                <h2>Upcoming tasks</h2>
                <a className="link" href="#tasks">
                  View all
                </a>
              </div>
              {r.tasks.length ? (
                r.tasks.map((t) => (
                  <div className="item between" key={t.id}>
                    <div className="row">
                      <Complete ctx={ctx} row={t} />
                      <a href={"#tasks/" + t.id}>{t.name}</a>
                    </div>
                    <Due ctx={ctx} row={t} />
                  </div>
                ))
              ) : (
                <Empty text="No outstanding tasks" />
              )}
            </section>
            <section className="panel">
              <div className="between mb-2">
                <h2>Recent activity</h2>
                <a className="link" href="#activity">
                  View all
                </a>
              </div>
              <Events rows={r.activities} />
            </section>
          </>
        )}
        <section className="panel">
          <h2>Lead conversion by source</h2>
          {sources.length ? (
            <>
              <div className="graph">
                <ResponsiveContainer>
                  <BarChart data={sources.slice(0, 6)}>
                    <XAxis {...axis} dataKey="name" />
                    <YAxis {...axis} width={28} allowDecimals={false} />
                    <Tooltip />
                    <Bar
                      isAnimationActive={false}
                      dataKey="total"
                      fill="#96bafa"
                    />
                    <Bar
                      isAnimationActive={false}
                      dataKey="converted"
                      fill="#2563eb"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {sources.map((s) => (
                <div className="between item" key={s.name}>
                  {s.name}
                  <small>
                    {s.converted} of {s.total} ·{" "}
                    {Math.round((s.converted / s.total) * 100)}%
                  </small>
                </div>
              ))}
            </>
          ) : (
            <Empty text="No leads created in this period" />
          )}
        </section>
        <section className="panel">
          <h2>Deal outcomes</h2>
          {r.wins + r.losses ? (
            <>
              <div className="graph">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      isAnimationActive={false}
                      data={outcomes}
                      dataKey="value"
                      innerRadius="64%"
                      outerRadius="92%"
                    >
                      <Cell fill="#16835d" />
                      <Cell fill="#d45a63" />
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="row justify-center">
                <b style={{ color: "#16835d" }}>Won {r.wins}</b>
                <b className="error">Lost {r.losses}</b>
              </div>
            </>
          ) : (
            <Empty text="No closed deals in this period" />
          )}
        </section>
      </div>
      {reports && (
        <section className="panel mt-5 overflow-auto">
          <h2>Team performance</h2>
          <table>
            <thead>
              <tr>
                <th>Owner</th>
                <th>Won</th>
                <th>Lost</th>
                <th>Revenue</th>
              </tr>
            </thead>
            <tbody>
              {r.performance.map((x, i) => (
                <tr key={i}>
                  <td>{x.name}</td>
                  <td>{x.wins}</td>
                  <td>{x.losses}</td>
                  <td>{ctx.money(x.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <p className="muted mt-4">
        The date range applies to closed deals and leads created in the period.
        Pipeline and directory counts are current.
      </p>
    </>
  );
}
