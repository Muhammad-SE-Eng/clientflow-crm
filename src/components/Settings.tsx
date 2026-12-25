import { useState } from "react";
import { signOut } from "next-auth/react";
import type { Profile } from "@/server/auth";
import { type Context, values } from "./shared";
export default function Settings({
  ctx,
  user,
}: {
  ctx: Context;
  user: Profile;
}) {
  const { run, meta, manage, busy } = ctx;
  const owner = meta.me.role === "Owner";
  const roles = owner ? ["Member", "Viewer", "Admin"] : ["Member", "Viewer"];
  const [invite, set] = useState("");
  return (
    <>
      <h1 className="heading">Settings</h1>
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <form
          className="panel grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const { name, compact, current, password } = values(
              e.currentTarget,
            );
            run(
              "/api/profile",
              "PATCH",
              {
                name,
                compact: !!compact,
                ...(password ? { current, password } : {}),
              },
              () => {
                if (password) signOut({ callbackUrl: "/" });
                else location.reload();
              },
            );
          }}
        >
          <h2>Profile</h2>
          <small>{user.email}</small>
          <label>
            Full name
            <input required defaultValue={user.name} name="name" />
          </label>
          <div className="row">
            <input
              id="compact"
              type="checkbox"
              name="compact"
              defaultChecked={user.compact}
            />
            <label htmlFor="compact">Compact tables</label>
          </div>
          <label>
            Current password
            <input
              type="password"
              name="current"
              autoComplete="current-password"
            />
          </label>
          <label>
            New password
            <input
              type="password"
              minLength={12}
              name="password"
              autoComplete="new-password"
              placeholder="Leave empty to keep password"
            />
          </label>
          <button disabled={busy}>Save profile</button>
        </form>
        <form
          className="panel grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run("/settings", "PATCH", values(e.currentTarget), () =>
              location.reload(),
            );
          }}
        >
          <h2>Organization</h2>
          <label>
            Name
            <input
              name="name"
              required
              disabled={!owner}
              defaultValue={meta.org.name}
            />
          </label>
          {(["currency", "timezone"] as const).map((f) => (
            <label key={f}>
              {f === "currency" ? "Reporting currency" : "Time zone"}
              <select disabled={!owner} name={f} defaultValue={meta.org[f]}>
                {(f === "currency"
                  ? Intl.supportedValuesOf("currency")
                  : ["UTC", ...Intl.supportedValuesOf("timeZone")]
                ).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          {owner && (
            <>
              <small>Currency locks after adding leads or deals.</small>
              <button disabled={busy}>Save organization</button>
            </>
          )}
        </form>
        <section className="panel">
          <h2>Team</h2>
          {meta.members.map((m) => (
            <div key={m.id} className="item between">
              <div>
                {m.user.name}
                <br />
                <small>{m.user.email}</small>
              </div>
              {manage && roles.includes(m.role) && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        (m.active ? "Suspend" : "Restore") +
                          " workspace access?",
                      )
                    )
                      run("/members/" + m.id, "PATCH", { active: !m.active });
                  }}
                >
                  {m.active ? "Suspend" : "Restore"}
                </button>
              )}
              {manage && roles.includes(m.role) ? (
                <select
                  aria-label={"Role of " + m.user.name}
                  disabled={busy}
                  value={m.role}
                  onChange={(e) =>
                    run("/members/" + m.id, "PATCH", { role: e.target.value })
                  }
                >
                  {roles.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              ) : (
                m.role
              )}
            </div>
          ))}
          {manage && (
            <>
              <form
                className="grid gap-2 mt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  run("/invitations", "POST", values(e.currentTarget), (r) =>
                    set(location.origin + "/?invite=" + r.token),
                  );
                }}
              >
                <label>
                  Invite email
                  <input name="email" required type="email" />
                </label>
                <label>
                  Role
                  <select name="role">
                    {roles.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <button disabled={busy}>Generate invitation</button>
              </form>
              {invite && (
                <label>
                  Share privately · expires in 48 hours
                  <input
                    readOnly
                    onFocus={(e) => e.target.select()}
                    value={invite}
                  />
                </label>
              )}
              {meta.invitations.map((i) => (
                <div key={i.id} className="between item">
                  {i.email} · {i.role}
                  {roles.includes(i.role) && (
                    <button
                      onClick={() =>
                        run("/invitations/" + i.id, "DELETE", {}, () => set(""))
                      }
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </section>
        <section className="panel">
          <h2>Pipeline stages</h2>
          {meta.stages.map((s) => (
            <form
              className="row item"
              key={s.id + s.position + s.name}
              onSubmit={(e) => {
                e.preventDefault();
                const { name, position } = values(e.currentTarget);
                run("/stages/" + s.id, "PATCH", { name, position: +position });
              }}
            >
              <select
                disabled={!manage}
                name="position"
                aria-label={"Position of " + s.name}
                defaultValue={s.position}
              >
                {meta.stages.map((t, i) => (
                  <option value={i} key={t.id}>
                    {i + 1}
                  </option>
                ))}
              </select>
              <input
                className="flex-1"
                aria-label="Stage name"
                name="name"
                defaultValue={s.name}
                disabled={!manage}
                required
              />
              <small>{s.outcome}</small>
              {manage && <button disabled={busy}>Save</button>}
            </form>
          ))}
          {manage && (
            <form
              className="row mt-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                run("/stages", "POST", values(f), () => f.reset());
              }}
            >
              <input
                className="flex-1"
                name="name"
                placeholder="New open stage"
                aria-label="New stage"
                required
              />
              <button disabled={busy}>Add stage</button>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
