import { useState } from "react";
import useSWR from "swr";
import {
  fields,
  statuses,
  type Kind,
  type Row,
  singular,
  title,
  label,
} from "@/lib/records";
import { api, type Context, useDebounce, values } from "./shared";
export const relations: Record<string, Kind> = {
  contactId: "contacts",
  companyId: "companies",
  leadId: "leads",
  dealId: "deals",
};
type Props = { ctx: Context; k: Kind };
type List = { rows: Row[]; total: number };
export function Picker({
  ctx,
  field,
  initial,
}: {
  ctx: Context;
  field: string;
  initial?: string;
}) {
  const [input, set] = useState(""),
    [selected, choose] = useState(initial || "");
  const q = useDebounce(input),
    url = ctx.base + "/" + relations[field];
  const { data, error } = useSWR<List>(
    url + "?q=" + encodeURIComponent(q),
    api,
  );
  const { data: item } = useSWR<{ row: Row }>(
    selected ? url + "/" + selected : null,
    api,
  );
  return (
    <div className="grid gap-1">
      <label>
        {label(field)}
        <input
          type="search"
          placeholder="Filter options…"
          value={input}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <select
        aria-label={"Select " + label(field)}
        name={field}
        value={selected}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">None</option>
        {selected && !data?.rows.some((x) => x.id === selected) && (
          <option value={selected}>
            {item ? title(item.row) : "Current selection"}
          </option>
        )}
        {data?.rows.map((x) => (
          <option key={x.id} value={x.id}>
            {title(x)} {x.email}
          </option>
        ))}
      </select>
      {error && <small className="error">Unable to load options</small>}
      {data && data.total > 15 && (
        <small>First 15 results · type to narrow</small>
      )}
    </div>
  );
}
export function Editor({ ctx, k, row }: Props & { row?: Row }) {
  const { meta } = ctx;
  const choices: Record<string, string[][]> = {
    ownerId: meta.members
      .filter((m) => m.active || m.id === row?.ownerId)
      .map((m) => [m.id, m.user.name]),
    stageId: meta.stages.map((s) => [s.id, s.name]),
    status: statuses[k].filter((x) => x !== "Converted").map((s) => [s, s]),
    priority: ["Normal", "High", "Low"].map((s) => [s, s]),
  };
  const defaults: Record<string, string> = {
    ownerId: meta.me.id,
    stageId: meta.stages.find((s) => s.outcome === "Open")!.id,
    value: "0",
    probability: "25",
  };
  return (
    <form
      className="formGrid"
      onSubmit={(e) => {
        e.preventDefault();
        const body = Object.fromEntries(
          Object.entries(values(e.currentTarget)).map(([f, v]) => [
            f,
            v === "" ? null : f === "probability" ? Number(v) : v,
          ]),
        );
        ctx.run(
          "/" + k + (row ? "/" + row.id : ""),
          row ? "PATCH" : "POST",
          body,
        );
      }}
    >
      {fields[k]
        .slice()
        .sort((a, b) => Number(a === "ownerId") - Number(b === "ownerId"))
        .map((f) => {
          if (relations[f])
            return <Picker key={f} field={f} ctx={ctx} initial={row?.[f]} />;
          const date = ["due", "expected"].includes(f),
            amount = ["value", "probability"].includes(f),
            area = ["notes", "description"].includes(f);
          const props = {
            name: f,
            defaultValue:
              (date ? row?.[f]?.slice(0, 10) : row?.[f]) ?? defaults[f] ?? "",
            required: [
              "firstName",
              "lastName",
              "name",
              "value",
              "source",
              "due",
              "probability",
            ].includes(f),
          };
          return (
            <label key={f} className={area ? "wide" : ""}>
              {label(f)}
              {choices[f] ? (
                <select {...props}>
                  {choices[f].map(([id, n]) => (
                    <option key={id} value={id}>
                      {n}
                    </option>
                  ))}
                </select>
              ) : area ? (
                <textarea {...props} />
              ) : (
                <input
                  {...props}
                  type={
                    date
                      ? "date"
                      : amount
                        ? "number"
                        : f === "email"
                          ? "email"
                          : f === "website"
                            ? "url"
                            : "text"
                  }
                  min={amount ? 0 : undefined}
                  max={f === "probability" ? 100 : undefined}
                  step={f === "value" ? ".01" : undefined}
                />
              )}
            </label>
          );
        })}
      <button className="primary wide" disabled={ctx.busy}>
        Save {singular[k].toLowerCase()}
      </button>
    </form>
  );
}
