import { Prisma, PrismaClient } from "@prisma/client";
const g = globalThis as typeof globalThis & { crm?: PrismaClient };
export const db = (g.crm ??= new PrismaClient());
export type Tx = Prisma.TransactionClient;
