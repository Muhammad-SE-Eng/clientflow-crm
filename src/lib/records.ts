import { z } from "zod";
import { email, name } from "./rules";
export const kinds = [
  "contacts",
  "companies",
  "leads",
  "deals",
  "tasks",
] as const;
export type Kind = (typeof kinds)[number];
export const singular = {
  contacts: "Contact",
  companies: "Company",
  leads: "Lead",
  deals: "Deal",
  tasks: "Task",
};
export const statuses = {
  contacts: ["Active", "Prospect", "Inactive"],
  leads: ["New", "Contacted", "Qualified", "Unqualified", "Converted"],
  deals: ["Open", "Won", "Lost"],
  tasks: ["Pending", "In progress", "Completed"],
  companies: [],
};
const optional = z.string().trim().max(300).nullish();
const notes = z.string().max(5000).nullish();
const base = { ownerId: name };
const person = {
  ...base,
  firstName: name,
  lastName: name,
  email: email.nullish(),
  phone: optional,
  companyId: name.nullish(),
  notes,
};
export const money = z
  .string()
  .regex(
    /^\d{1,14}(\.\d{1,2})?$/,
    "Enter a positive amount with up to two decimals",
  );
const date = z.iso.date().transform((d) => new Date(d));
export const schemas = {
  contacts: z.strictObject({
    ...person,
    jobTitle: optional,
    status: z.enum(["Active", "Prospect", "Inactive"]),
  }),
  companies: z.strictObject({
    ...base,
    name,
    industry: optional,
    website: z
      .url({ protocol: /^https?$/ })
      .max(500)
      .nullish(),
    email: email.nullish(),
    phone: optional,
    address: optional,
    size: optional,
    notes,
  }),
  leads: z.strictObject({
    ...person,
    source: name,
    value: money,
    status: z.enum(["New", "Contacted", "Qualified", "Unqualified"]),
  }),
  deals: z.strictObject({
    ...base,
    name,
    contactId: name.nullish(),
    companyId: name.nullish(),
    value: money,
    probability: z.number().int().min(0).max(100),
    expected: date.nullish(),
    stageId: name,
    description: notes,
    notes,
  }),
  tasks: z.strictObject({
    ...base,
    name,
    description: notes,
    due: date,
    priority: z.enum(["Normal", "High", "Low"]),
    status: z.enum(["Pending", "In progress", "Completed"]),
    contactId: name.nullish(),
    dealId: name.nullish(),
    leadId: name.nullish(),
  }),
};
export const fields = Object.fromEntries(
  kinds.map((k) => [k, Object.keys(schemas[k].shape)]),
) as Record<Kind, string[]>;
export type Row = Record<string, string> & { id: string };
export const title = (r: Row) => r.name || [r.firstName, r.lastName].join(" ");
export const label = (s: string) =>
  (
    ({
      ownerId: "Assigned to",
      companyId: "Company",
      contactId: "Contact",
      stageId: "Pipeline stage",
      dealId: "Deal",
      leadId: "Lead",
      expected: "Expected close",
      due: "Due date",
      value: "Value",
      probability: "Probability (%)",
      size: "Company size",
    }) as Record<string, string>
  )[s] ||
  s[0].toUpperCase() +
    s.slice(1).replace(/[A-Z]/g, (l) => " " + l.toLowerCase());
export function csv(rows: unknown[][]) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((value) => {
            const s =
              value instanceof Date ? value.toISOString() : String(value ?? "");
            return (
              '"' +
              (/^[\s\u0000-\u001f]*[=+@\-＝＋－＠]|^[\t\r\n]/u.test(s)
                ? "'"
                : "") +
              s.replaceAll('"', '""') +
              '"'
            );
          })
          .join(","),
      )
      .join("\r\n")
  );
}
