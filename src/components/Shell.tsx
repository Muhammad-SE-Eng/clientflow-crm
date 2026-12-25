"use client";
import Link from "next/link";
import { useState, useEffect, useSyncExternalStore } from "react";
import useSWR, { mutate } from "swr";
import { signOut } from "next-auth/react";
import {
  LayoutDashboard,
  Users,
  Building2,
  ScanFace,
  Handshake,
  Columns3,
  SquareCheckBig,
  Activity,
  ChartColumn,
  Settings as Gear,
  ChevronsUpDown,
  Search,
  Bell,
  Menu,
  Plus,
  ChevronDown,
  LogOut,
  PanelLeft,
} from "lucide-react";
import type { Profile } from "@/server/auth";
import { can } from "@/lib/rules";
import { kinds, type Kind, singular, title, type Row } from "@/lib/records";
import {
  api,
  Avatar,
  Brand,
  Modal,
  State,
  type Context,
  type Meta,
  useDebounce,
  Empty,
  values,
} from "./shared";
import { Directory, Details } from "./Records";
import { Editor } from "./Editor";
import { Board } from "./Board";
import { Timeline } from "./Timeline";

import Settings from "./Settings";
import dynamic from "next/dynamic";
const Dashboard = dynamic(() => import("./Dashboard"), {
  loading: () => <State />,
});
const icons = {
  overview: LayoutDashboard,
  contacts: Users,
  companies: Building2,
  leads: ScanFace,
  deals: Handshake,
  pipeline: Columns3,
  tasks: SquareCheckBig,
  activity: Activity,
  reports: ChartColumn,
  settings: Gear,
};
type Page = keyof typeof icons;
const pages = Object.keys(icons) as Page[];
const caption = (p: string) =>
  p === "pipeline" ? "Sales Pipeline" : p[0].toUpperCase() + p.slice(1);
function subscribe(fn: () => void) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}
function SearchBox({ base, close }: { base: string; close: () => void }) {
  const [term, set] = useState("");
  const q = useDebounce(term);
  const { data, error } = useSWR<Record<Kind, { rows: Row[] }>>(
    q ? base + "/search?q=" + encodeURIComponent(q) : null,
    api,
  );
  return (
    <>
      <input
        aria-label="Search all records"
        placeholder="Search contacts, companies, leads and deals"
        className="w-full mb-3"
        value={term}
        onChange={(e) => set(e.target.value)}
        ref={(el) => {
          el?.focus();
        }}
      />
      {q &&
        (!data ? (
          <State error={error} />
        ) : Object.values(data).some((v) => v.rows.length) ? (
          Object.entries(data).map(([k, v]) =>
            v.rows.map((r) => (
              <a
                key={r.id}
                className="item between"
                href={"#" + k + "/" + r.id}
                onClick={close}
              >
                {title(r)}
                <small>{caption(k)}</small>
              </a>
            )),
          )
        ) : (
          <Empty text="No matching records" />
        ))}
    </>
  );
}
export default function Shell({
  user,
  demo = false,
  token,
  workspace,
}: {
  demo?: boolean;
  user: Profile;
  token?: string;
  workspace?: string;
}) {
  const hash = useSyncExternalStore(
    subscribe,
    () => location.hash.slice(1),
    () => "",
  );
  const [route, segment] = hash.split("/");
  const id = segment && /^[a-z0-9-]+$/.test(segment) ? segment : undefined;
  const page =
    (!demo || route !== "settings") && pages.includes(route as Page)
      ? (route as Page)
      : "overview";
  const [org, setOrg] = useState(
    user.memberships.find((x) => x.orgId === workspace)?.orgId ||
      user.memberships[0]?.orgId ||
      "",
  );
  const [menu, open] = useState(token ? "join" : ""),
    [editor, edit] = useState<{ k: Kind; row?: Row }>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [drawer, toggle] = useState(false),
    [collapsed, fold] = useState(false);
  const base = demo ? "/api/demo/public" : "/api/organizations/" + org;
  const { data: meta, error: problem } = useSWR<Meta>(
    org ? base + "/meta" : null,
    api,
  );
  useEffect(() => {
    if (error)
      document
        .querySelector<HTMLElement>("[role=alert]")
        ?.scrollIntoView({ block: "nearest" });
  }, [error]);
  useEffect(() => {
    if (!drawer) return;
    document.querySelector<HTMLButtonElement>("aside .org")?.focus();
    const mq = matchMedia("(min-width:961px)");
    const resize = () => {
      if (mq.matches) toggle(false);
    };
    mq.addEventListener("change", resize);
    return () => mq.removeEventListener("change", resize);
  }, [drawer]);
  function close() {
    open("");
    edit(undefined);
    fail("");
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === "k" &&
        !document.querySelector("dialog")
      ) {
        e.preventDefault();
        open("search");
      }
      if (e.key === "Escape") toggle(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  async function run(
    path: string,
    method: string,
    body?: unknown,
    after?: (data: Row) => void,
  ) {
    if (demo) return;
    wait(true);
    fail("");
    try {
      const data = await api<Row>(
        path.startsWith("/api/") ? path : base + path,
        method,
        body,
      );
      await mutate((k) => typeof k === "string" && k.startsWith(base + "/"));
      if (menu || editor) close();
      after?.(data);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (!org)
    return (
      <main className="login">
        <section className="panel grid gap-3">
          <Brand />
          <h2>No active workspace</h2>
          {error && <p role="alert">{error}</p>}
          {token && (
            <button
              onClick={() =>
                run("/api/organizations", "POST", { token }, (m) =>
                  location.replace("/?workspace=" + m.orgId),
                )
              }
            >
              Join workspace
            </button>
          )}
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run("/api/organizations", "POST", values(e.currentTarget), (m) =>
                location.replace("/?workspace=" + m.orgId),
              );
            }}
          >
            <label>
              Organization
              <input required name="organization" />
            </label>
            <button>Create workspace</button>
          </form>
          <button onClick={() => signOut({ callbackUrl: "/" })}>
            Sign out
          </button>
        </section>
      </main>
    );
  if (!meta || problem) return <State error={problem} />;
  const write = can(meta.me.role, "write"),
    manage = can(meta.me.role, "manage");
  const currency = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: meta.org.currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    trailingZeroDisplay: "stripIfInteger",
  });
  const ctx: Context = {
    base,
    meta,
    edit: (k, row) => {
      if (menu || editor) close();
      edit({ k, row });
    },
    busy,
    run,
    write,
    manage,
    money: (v) => currency.format(String(v) as unknown as number),
  };
  const kind = kinds.find((k) => k === page);
  const message = error && (
    <p role="alert" className="error my-3">
      {error}{" "}
      <button className="link" onClick={() => fail("")}>
        Dismiss
      </button>
    </p>
  );
  return (
    <div
      className={
        "shell " +
        (drawer ? "drawer " : "") +
        (collapsed ? "collapsed " : "") +
        (user.compact ? "compact" : "")
      }
    >
      {drawer && (
        <button
          aria-label="Close navigation"
          className="shade"
          onClick={() => toggle(false)}
        />
      )}
      <aside>
        <Brand />
        {demo ? (
          <div className="org row">
            <span className="orgmark">N</span>Northstar Studio
          </div>
        ) : (
          <button className="org" onClick={() => open("workspaces")}>
            <span className="orgmark">{meta.org.name[0]}</span>
            <span className="truncate">{meta.org.name}</span>
            <ChevronsUpDown size={15} className="ml-auto shrink-0" />
          </button>
        )}
        <nav>
          {pages
            .filter((p) => !demo || p !== "settings")
            .map((p) => {
              const Icon = icons[p];
              return (
                <a
                  key={p}
                  href={"#" + p}
                  onClick={() => toggle(false)}
                  aria-current={p === page ? "page" : undefined}
                >
                  <Icon size={18} />
                  {caption(p)}
                </a>
              );
            })}
        </nav>
        <div className="identity row">
          <Avatar name={user.name} />
          <div className="min-w-0 flex-1 truncate">
            <b>{user.name}</b>
            <br />
            <small>{meta.me.role}</small>
          </div>
          {demo ? (
            <Link href="/" aria-label="Leave demo">
              <LogOut size={17} />
            </Link>
          ) : (
            <button
              className="plain"
              aria-label="Sign out"
              onClick={() => signOut({ callbackUrl: "/" })}
            >
              <LogOut size={17} />
            </button>
          )}
        </div>
      </aside>
      <div className="workspace" inert={drawer}>
        <header>
          <button
            className="plain mobile"
            aria-label="Open navigation"
            aria-expanded={drawer}
            onClick={() => toggle(true)}
          >
            <Menu size={21} />
          </button>
          <button
            className="plain desktop"
            aria-label="Toggle sidebar"
            onClick={() => fold(!collapsed)}
          >
            <PanelLeft size={18} />
          </button>
          <span className="crumb">{caption(page)}</span>
          <button
            className="search ml-auto"
            aria-label="Search"
            onClick={() => open("search")}
          >
            <Search size={16} />
            <span>Search ClientFlow…</span>
            <kbd>⌘ K</kbd>
          </button>
          {write && (
            <button
              className="primary"
              aria-label="Quick create"
              onClick={() => open("create")}
            >
              <Plus size={17} />
              <span className="desktop">Create</span>
              <ChevronDown className="desktop" size={14} />
            </button>
          )}
          <a
            href="#tasks/mine"
            className="plain relative"
            aria-label={meta.reminders + " tasks due"}
          >
            <Bell size={20} />
            {!!meta.reminders && <i />}
          </a>
          {demo ? (
            <Link href="/" className="btn">
              Exit demo
            </Link>
          ) : (
            <button
              className="plain"
              onClick={() => open("account")}
              aria-label="Account"
            >
              <Avatar name={user.name} />
              <ChevronDown className="desktop" size={14} />
            </button>
          )}
        </header>
        <main key={org + hash}>
          {demo && (
            <div
              className="mb-4 rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900"
              role="status"
            >
              <strong>Read-only demo</strong> · Fictional data as of {meta.date}
            </div>
          )}
          {!menu && !editor && message}
          {kind ? (
            id && id !== "mine" ? (
              <Details ctx={ctx} k={kind} id={id} />
            ) : (
              <Directory ctx={ctx} k={kind} mine={id === "mine"} />
            )
          ) : page === "pipeline" ? (
            <Board ctx={ctx} />
          ) : page === "settings" ? (
            <Settings ctx={ctx} user={user} />
          ) : page === "activity" ? (
            <Timeline ctx={ctx} />
          ) : (
            <Dashboard ctx={ctx} reports={page === "reports"} />
          )}
        </main>
      </div>
      {editor && (
        <Modal
          title={
            (editor.row ? "Edit " : "New ") + singular[editor.k].toLowerCase()
          }
          close={close}
        >
          {message}
          <Editor ctx={ctx} {...editor} />
        </Modal>
      )}
      {menu && (
        <Modal
          title={
            menu === "join"
              ? "Accept team invitation"
              : menu === "workspaces"
                ? "Workspaces"
                : caption(menu)
          }
          close={close}
        >
          {message}
          <div className="grid gap-2">
            {menu === "search" && <SearchBox base={base} close={close} />}
            {menu === "account" && (
              <>
                <p>{user.email}</p>
                <a href="#settings" className="btn" onClick={close}>
                  Profile & settings
                </a>
                <button onClick={() => signOut({ callbackUrl: "/" })}>
                  Sign out
                </button>
              </>
            )}
            {menu === "join" && (
              <button
                disabled={busy}
                onClick={() =>
                  run("/api/organizations", "POST", { token }, (m) =>
                    location.replace("/?workspace=" + m.orgId),
                  )
                }
              >
                Join workspace
              </button>
            )}
            {menu === "create" &&
              kinds.map((k) => (
                <button key={k} onClick={() => ctx.edit(k)}>
                  New {singular[k].toLowerCase()}
                </button>
              ))}
            {menu === "workspaces" && (
              <>
                {user.memberships.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      setOrg(m.orgId);
                      history.replaceState(
                        null,
                        "",
                        "/?workspace=" + m.orgId + "#overview",
                      );
                      close();
                      toggle(false);
                    }}
                  >
                    {m.org.name} · {m.role}
                  </button>
                ))}
                <form
                  className="grid gap-3 mt-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(
                      "/api/organizations",
                      "POST",
                      values(e.currentTarget),
                      (m) => location.replace("/?workspace=" + m.orgId),
                    );
                  }}
                >
                  <label>
                    New organization
                    <input required name="organization" />
                  </label>
                  <button disabled={busy}>Create workspace</button>
                </form>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
