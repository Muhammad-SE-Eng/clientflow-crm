import { createHash } from "node:crypto";
import { db } from "./db";
import { requireAccess } from "@/lib/rules";
export function digest(text: string) {
  return createHash("sha256").update(text).digest("hex");
}
export async function limit(scope: string, max = 12) {
  const window = Math.floor(Date.now() / 600000);
  const key = digest(scope + ":" + window);
  const bucket = await db.rate.upsert({
    where: { key },
    create: { key, count: 1, expires: new Date((window + 1) * 600000) },
    update: { count: { increment: 1 } },
  });
  requireAccess(
    bucket.count <= max,
    429,
    "Too many attempts. Try again later.",
  );
  if (Math.random() < 0.02)
    await db.rate.deleteMany({ where: { expires: { lt: new Date() } } });
}
export function origin() {
  const url = new URL(process.env.NEXTAUTH_URL!);
  if (
    process.env.NODE_ENV === "production" &&
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(url.hostname)
  )
    throw Error("HTTPS required");
  return url.origin;
}
