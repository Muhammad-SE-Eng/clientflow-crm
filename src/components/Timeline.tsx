import { useState } from "react";
import useSWR from "swr";
import { Activity } from "lucide-react";
import { api, Empty, Pages, State, type Context } from "./shared";
export type EventRow = {
  id: string;
  kind: string;
  event: string;
  target: string;
  removed?: boolean;
  createdAt: string;
  owner: { user: { name: string } };
};
export function Events({ rows }: { rows: EventRow[] }) {
  return rows.length ? (
    <>
      {rows.map((r) => (
        <div key={r.id} className="event item">
          <span className="symbol">
            <Activity size={15} />
          </span>
          <div>
            {[
              "profile",
              "members",
              "settings",
              "organizations",
              "invitations",
              "stages",
            ].includes(r.kind) ||
            r.removed ||
            r.event.startsWith("Deleted") ? (
              r.event
            ) : (
              <a href={"#" + r.kind + "/" + r.target}>{r.event}</a>
            )}
            <br />
            <small>
              {r.owner.user.name} · {new Date(r.createdAt).toLocaleString()}
            </small>
          </div>
        </div>
      ))}
    </>
  ) : (
    <Empty text="No activity yet" />
  );
}
export function Timeline({ ctx }: { ctx: Context }) {
  const [page, set] = useState(1),
    [audit, change] = useState(false);
  const { data, error } = useSWR<EventRow[]>(
    ctx.base + (audit ? "/audit" : "/activity") + "?page=" + page,
    api,
  );
  return (
    <>
      <div className="between heading">
        <h1>{audit ? "Security audit" : "Activity"}</h1>
        {ctx.manage && (
          <button
            onClick={() => {
              change(!audit);
              set(1);
            }}
          >
            {audit ? "CRM activity" : "Security audit"}
          </button>
        )}
      </div>
      <div className="panel">
        {data ? (
          <>
            <Events rows={data} />
            <Pages page={page} set={set} next={data.length === 25} />
          </>
        ) : (
          <State error={error} />
        )}
      </div>
    </>
  );
}
