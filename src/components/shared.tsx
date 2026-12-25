import { useEffect, useRef, useState } from "react";
import { X, ArrowRight } from "lucide-react";
import type { Role } from "@prisma/client";
import { type Kind, type Row } from "@/lib/records";
export type Meta = {
  org: { id: string; name: string; currency: string; timezone: string };
  me: { id: string; role: Role };
  members: {
    id: string;
    role: Role;
    active: boolean;
    user: { name: string; email?: string };
  }[];
  stages: { id: string; name: string; position: number; outcome: string }[];
  reminders: number;
  date: string;
  invitations: Row[];
};
export type Context = {
  base: string;
  meta: Meta;
  edit: (k: Kind, row?: Row) => void;
  run: (
    path: string,
    method: string,
    body?: unknown,
    after?: (data: Row) => void,
  ) => Promise<void>;
  busy: boolean;
  write: boolean;
  manage: boolean;
  money: (v: string | number) => string;
};
export async function api<T>(
  url: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
  if (res.status === 401) location.replace("/");
  const json = await res.json();
  if (!res.ok) throw Error(json.error || "Request failed");
  return json.data;
}
export function useDebounce(value: string) {
  const [q, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value), 250);
    return () => clearTimeout(t);
  }, [value]);
  return q;
}
export function Brand() {
  return (
    <div className="brand row">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
        <rect width="34" height="34" rx="9" fill="#2563eb" />
        <path fill="white" d="M6 14 13 7h15l-7 7zm0 9 7-7h11l-7 7z" />
        <path fill="#a6caff" d="M6 27v-2h9l-2 2z" />
      </svg>
      ClientFlow
    </div>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="between mb-5">
        <h2>{title}</h2>
        <button className="plain" aria-label="Close" onClick={close}>
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function State({ error }: { error?: Error }) {
  return (
    <div className="panel" role="status">
      {error ? (
        <>
          <span className="error">{error.message}</span>{" "}
          <button onClick={() => location.reload()}>Reload</button>
        </>
      ) : (
        "Loading…"
      )}
    </div>
  );
}
export function Empty({ text = "No records yet" }: { text?: string }) {
  return <p className="muted text-center py-8">{text}</p>;
}
export function Pages({
  page,
  set,
  next,
}: {
  page: number;
  set: (n: number) => void;
  next: boolean;
}) {
  return (
    <div className="row justify-end mt-4">
      <button disabled={page <= 1} onClick={() => set(page - 1)}>
        Previous
      </button>
      <small>Page {page}</small>
      <button disabled={!next} onClick={() => set(page + 1)}>
        Next <ArrowRight size={14} />
      </button>
    </div>
  );
}
export function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar">
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function values(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form)) as Record<string, string>;
}
