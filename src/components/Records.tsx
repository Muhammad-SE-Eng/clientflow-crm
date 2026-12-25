import { useState } from "react";
import useSWR from "swr";
import { Download, Plus, Search, Check, Trash2, Pencil } from "lucide-react";

import {
  fields,
  statuses,
  type Kind,
  type Row,
  singular,
  title,
  label,
} from "@/lib/records";
import {
  api,
  Avatar,
  Empty,
  Pages,
  State,
  type Context,
  useDebounce,
  values,
} from "./shared";
import { relations, Picker } from "./Editor";
import { Events, type EventRow } from "./Timeline";
type Props = { ctx: Context; k: Kind };
type List = { rows: Row[]; total: number };
export function owner(ctx: Context, r: Row) {
  return ctx.meta.members.find((m) => m.id === r.ownerId)?.user.name || "—";
}
export function Complete({ ctx, row }: { ctx: Context; row: Row }) {
  return (
    <button
      className="check"
      disabled={!ctx.write || ctx.busy}
      aria-label={"Complete " + row.name}
      onClick={() =>
        ctx.run("/tasks/" + row.id, "PATCH", { status: "Completed" })
      }
    >
      <Check size={13} />
    </button>
  );
}
export function Due({ ctx, row }: { ctx: Context; row: Row }) {
  const d = row.due.slice(0, 10);
  return (
    <small
      className={d < ctx.meta.date && row.status !== "Completed" ? "error" : ""}
    >
      {d === ctx.meta.date
        ? "Today"
        : d < ctx.meta.date && row.status !== "Completed"
          ? "Overdue · " + d
          : d}
    </small>
  );
}
export function Directory({ ctx, k, mine }: Props & { mine: boolean }) {
  const [input, set] = useState(""),
    [status, filter] = useState(""),
    [page, go] = useState(1),
    [sort, order] = useState("createdAt:desc"),
    [assigned, assign] = useState(mine ? ctx.meta.me.id : "");
  const q = useDebounce(input),
    industry = useDebounce(status);
  const params = new URLSearchParams({
    q,
    status: k === "companies" ? industry : status,
    page: String(page),
    sort: sort.split(":")[0],
    dir: sort.split(":")[1],
  });
  if (assigned) params.set("owner", assigned);
  const url = ctx.base + "/" + k + "?" + params;
  const { data, error } = useSWR<List>(url, api);
  const [selected, mark] = useState<string[]>([]);
  const visible = selected.filter((id) => data?.rows.some((r) => r.id === id));
  const amount = k === "leads" || k === "deals";
  const columns = {
    contacts: ["email", "phone", "status"],
    companies: ["industry", "email", "size"],
    leads: ["source", "value", "status"],
    tasks: ["due", "priority", "status"],
    deals: ["value", "stageId", "expected"],
  }[k];
  return (
    <>
      <div className="between heading">
        <h1>{k[0].toUpperCase() + k.slice(1)}</h1>
        <div className="row">
          <a className="btn" href={url + "&format=csv"}>
            <Download size={16} />
            Export page
          </a>
          {ctx.write && (
            <button className="primary" onClick={() => ctx.edit(k)}>
              <Plus size={16} />
              New {singular[k].toLowerCase()}
            </button>
          )}
        </div>
      </div>
      <div className="panel">
        <div className="row filters">
          <span className="withIcon">
            <Search size={16} />
            <input
              aria-label="Search records"
              maxLength={100}
              value={input}
              placeholder={"Search " + k}
              onChange={(e) => {
                set(e.target.value);
                go(1);
              }}
            />
          </span>
          {k === "companies" ? (
            <input
              aria-label="Industry"
              placeholder="Exact industry"
              value={status}
              onChange={(e) => {
                filter(e.target.value);
                go(1);
              }}
            />
          ) : (
            <select
              aria-label="Filter status"
              value={status}
              onChange={(e) => {
                filter(e.target.value);
                go(1);
              }}
            >
              <option value="">All statuses</option>
              {[
                ...statuses[k],
                ...(k === "tasks" ? ["Overdue", "Upcoming"] : []),
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
          <select
            aria-label="Owner"
            value={assigned}
            onChange={(e) => {
              assign(e.target.value);
              go(1);
            }}
          >
            <option value="">Entire team</option>
            {ctx.meta.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id === ctx.meta.me.id ? "Assigned to me" : m.user.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort"
            value={sort}
            onChange={(e) => {
              order(e.target.value);
              go(1);
            }}
          >
            <option value="createdAt:desc">Newest first</option>
            <option value="createdAt:asc">Oldest first</option>
            <option value="name:asc">Name A–Z</option>
            {amount && <option value="value:desc">Highest value</option>}
            {k === "tasks" && <option value="due:asc">Due first</option>}
          </select>
        </div>
        {!!visible.length && (
          <form
            className="row mb-3"
            onSubmit={(e) => {
              e.preventDefault();
              ctx.run(
                "/contacts/bulk",
                "PATCH",
                { ids: visible, ...values(e.currentTarget) },
                () => mark([]),
              );
            }}
          >
            {visible.length} selected
            <select name="status" aria-label="Set status">
              {statuses.contacts.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <button disabled={ctx.busy}>Apply status</button>
          </form>
        )}
        {!data ? (
          <State error={error} />
        ) : (
          <>
            {!data.total ? (
              <Empty text={"No " + k + " found"} />
            ) : (
              <div className="overflow-auto">
                <table className="records">
                  <thead>
                    <tr>
                      <th>Name</th>
                      {columns.map((c) => (
                        <th key={c}>{label(c)}</th>
                      ))}
                      <th>Owner</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <div className="row">
                            {k === "tasks" && r.status !== "Completed" && (
                              <Complete ctx={ctx} row={r} />
                            )}{" "}
                            {k === "contacts" && ctx.write && (
                              <input
                                type="checkbox"
                                aria-label={"Select " + title(r)}
                                checked={visible.includes(r.id)}
                                onChange={(e) =>
                                  mark(
                                    e.target.checked
                                      ? [...visible, r.id]
                                      : visible.filter((id) => id !== r.id),
                                  )
                                }
                              />
                            )}{" "}
                            {k === "contacts" && <Avatar name={title(r)} />}
                            <a
                              className="link font-medium"
                              href={"#" + k + "/" + r.id}
                            >
                              {title(r)}
                            </a>
                          </div>
                        </td>
                        {columns.map((c) => (
                          <td key={c} data-label={label(c)}>
                            {c === "due" ? (
                              <Due ctx={ctx} row={r} />
                            ) : c === "stageId" ? (
                              ctx.meta.stages.find((s) => s.id === r.stageId)
                                ?.name
                            ) : c === "value" ? (
                              ctx.money(r.value)
                            ) : c === "status" ? (
                              <span className="tag">{r.status}</span>
                            ) : c === "expected" ? (
                              r.expected?.slice(0, 10) || "—"
                            ) : (
                              r[c] || "—"
                            )}
                          </td>
                        ))}
                        <td data-label="Owner">{owner(ctx, r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="between">
              <small>{data.total} records</small>
              <Pages page={page} set={go} next={data.total > 15 * page} />
            </div>
          </>
        )}
      </div>
    </>
  );
}
export function Details({ ctx, k, id }: Props & { id: string }) {
  const path = "/" + k + "/" + id;
  const { data, error } = useSWR<{
    row: Row;
    related: Record<Kind, Row[]>;
    notes: (EventRow & { body: string })[];
    history: EventRow[];
  }>(ctx.base + path, api);
  const [note, set] = useState("");
  if (!data) return <State error={error} />;
  const r = data.row;
  return (
    <>
      <a className="link" href={"#" + k}>
        ← All {k}
      </a>
      <div className="between heading mt-3">
        <h1>{title(r)}</h1>
        <div className="row">
          {ctx.write && !(k === "leads" && r.status === "Converted") && (
            <button onClick={() => ctx.edit(k, r)}>
              <Pencil size={15} />
              Edit
            </button>
          )}
          {ctx.manage && (
            <button
              className="error"
              onClick={() => {
                if (confirm("Delete this record and its notes?"))
                  ctx.run(path, "DELETE", {}, () => (location.hash = k));
              }}
            >
              <Trash2 size={15} />
              Delete
            </button>
          )}
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-5 items-start">
        <div className="grid gap-5 min-w-0">
          <section className="panel">
            <h2>{singular[k]} details</h2>
            {[
              ...fields[k].filter((f) => !relations[f]),
              ...(k === "deals" ? ["status"] : []),
              "createdAt",
              "updatedAt",
            ].map((f) => (
              <div className="between item" key={f}>
                <small>{label(f)}</small>
                {f === "ownerId"
                  ? owner(ctx, r)
                  : f === "value"
                    ? ctx.money(r.value)
                    : f === "stageId"
                      ? ctx.meta.stages.find((s) => s.id === r.stageId)?.name
                      : ["due", "expected"].includes(f)
                        ? r[f]?.slice(0, 10) || "—"
                        : f.endsWith("At")
                          ? new Date(r[f]).toLocaleString()
                          : r[f] || "—"}
              </div>
            ))}
          </section>
          {k === "leads" && r.status === "Qualified" && ctx.write && (
            <form
              className="panel grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                ctx.run(
                  path + "/convert",
                  "POST",
                  Object.fromEntries(
                    Object.entries(values(e.currentTarget)).filter(
                      ([, v]) => v,
                    ),
                  ),
                  (d) => (location.hash = "deals/" + d.id),
                );
              }}
            >
              <h2>Convert qualified lead</h2>
              {!r.companyId && (
                <label>
                  New company name
                  <input name="companyName" required />
                </label>
              )}
              <Picker field="contactId" ctx={ctx} />
              <small>Leave contact empty to create one.</small>
              <button className="primary" disabled={ctx.busy}>
                Convert lead
              </button>
            </form>
          )}
          <section className="panel">
            <h2>Related records</h2>
            {Object.entries(data.related).map(([key, rows]) =>
              rows.map((x) => (
                <a
                  key={x.id}
                  className="between item"
                  href={"#" + key + "/" + x.id}
                >
                  {title(x)} <small>{key}</small>
                </a>
              )),
            )}
            {!Object.values(data.related).flat().length && <Empty />}
          </section>
        </div>
        <div className="grid gap-5 min-w-0">
          <section className="panel">
            <h2>Notes</h2>
            {ctx.write && (
              <form
                className="grid gap-2 mt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  ctx.run(path + "/notes", "POST", { text: note }, () =>
                    set(""),
                  );
                }}
              >
                <textarea
                  required
                  aria-label="New note"
                  value={note}
                  onChange={(e) => set(e.target.value)}
                />
                <button disabled={ctx.busy}>Add note</button>
              </form>
            )}
            {data.notes.map((n) => (
              <div className="item" key={n.id}>
                {n.body}
                <br />
                <small>
                  {n.owner.user.name} · {new Date(n.createdAt).toLocaleString()}
                </small>
              </div>
            ))}
          </section>
          <section className="panel">
            <h2>History</h2>
            <Events rows={data.history} />
          </section>
        </div>
      </div>
    </>
  );
}
