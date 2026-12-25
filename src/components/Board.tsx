import { useState } from "react";
import useSWR from "swr";
import { CalendarDays } from "lucide-react";
import { type Row } from "@/lib/records";
import { api, Empty, Pages, State, type Context } from "./shared";
import { owner } from "./Records";
type DealCard = Row & { company?: { name: string } };
export function Board({ ctx }: { ctx: Context }) {
  const [page, set] = useState(1);
  const { data, error } = useSWR<{
    deals: DealCard[];
    totals: { stageId: string; _count: number; _sum: { value: string } }[];
  }>(ctx.base + "/pipeline?page=" + page, api);
  if (!data) return <State error={error} />;
  function move(id: string, stageId: string) {
    if (
      ctx.write &&
      !ctx.busy &&
      data?.deals.some((d) => d.id === id && d.stageId !== stageId)
    )
      ctx.run("/deals/" + id, "PATCH", { stageId });
  }
  const total = data.totals.reduce((v, d) => v + d._count, 0);
  return (
    <>
      <div className="between heading">
        <h1>Sales Pipeline</h1>
        {ctx.write && (
          <button className="primary" onClick={() => ctx.edit("deals")}>
            New deal
          </button>
        )}
      </div>
      {total > 100 && <Pages page={page} set={set} next={page * 100 < total} />}
      <div className="board">
        {ctx.meta.stages.map((s) => {
          const count = data.totals.find((t) => t.stageId === s.id);
          return (
            <section
              key={s.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                move(e.dataTransfer.getData("text/plain"), s.id);
              }}
            >
              <div className="between">
                <b>{s.name}</b>
                {count?._count || 0}
              </div>
              <small>{ctx.money(count?._sum.value || 0)}</small>
              {data.deals
                .filter((d) => d.stageId === s.id)
                .map((d) => (
                  <article
                    key={d.id}
                    className="panel grid gap-2 mt-3"
                    draggable={ctx.write}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("text/plain", d.id)
                    }
                  >
                    <a className="link" href={"#deals/" + d.id}>
                      {d.name}
                    </a>
                    <small>{d.company?.name || "No company"}</small>
                    <strong>{ctx.money(d.value)}</strong>
                    <small className="row">
                      <CalendarDays size={14} />
                      {d.expected?.slice(0, 10) || "No date"}
                    </small>
                    <small>{owner(ctx, d)}</small>
                    {ctx.write && (
                      <select
                        disabled={ctx.busy}
                        aria-label={"Move " + d.name}
                        value={s.id}
                        onChange={(e) => move(d.id, e.target.value)}
                      >
                        {ctx.meta.stages.map((t) => (
                          <option value={t.id} key={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </article>
                ))}
            </section>
          );
        })}
      </div>
      {!total && <Empty text="Create a deal to start the pipeline" />}
    </>
  );
}
