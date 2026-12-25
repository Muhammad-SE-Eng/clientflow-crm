import { z } from "zod";
import type { Role } from "@prisma/client";
export const name = z.string().trim().min(1).max(150);
export const email = z.email().toLowerCase().max(254);
export const password = z
  .string()
  .min(12)
  .refine(
    (v) => new TextEncoder().encode(v).length <= 72,
    "Use up to 72 bytes",
  );
export const credentials = z.strictObject({ email, password });
export const registration = credentials
  .extend({
    name,
    organization: name.optional(),
    token: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .refine((v) => !!v.organization !== !!v.token);
export const can = (
  role: Role,
  action: "write" | "manage" | "organization" | "delete" | "read",
) =>
  action === "read" ||
  role === "Owner" ||
  (role === "Admin" && action !== "organization") ||
  (role === "Member" && action === "write");
export class Fault extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function requireAccess(
  condition: unknown,
  status = 403,
  message = "Permission denied",
): asserts condition {
  if (!condition) throw new Fault(status, message);
}
