import Link from "next/link";
import { db } from "@/server/db";
import { current } from "@/server/auth";
import Login from "@/components/Login";
import Shell from "@/components/Shell";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ demo?: string; invite?: string; workspace?: string }>;
}) {
  if ((await searchParams).demo === "1") {
    const guest = await db.user.findUnique({
      where: { id: "northstar-guest" },
      select: {
        id: true,
        version: true,
        name: true,
        compact: true,
        memberships: {
          where: { orgId: "northstar-public-v1", role: "Viewer", active: true },
          include: { org: true },
        },
      },
    });
    if (!guest?.memberships.length)
      return (
        <main className="login">
          <section className="panel">
            <h2>Demo unavailable</h2>
            <Link className="link" href="/">
              Return to sign in
            </Link>
          </section>
        </main>
      );
    return <Shell key="demo" demo user={{ ...guest, email: "" }} />;
  }
  const user = await current();
  const { invite, workspace } = await searchParams;
  const token =
    typeof invite === "string" && /^[0-9a-f]{64}$/.test(invite)
      ? invite
      : undefined;
  return user ? (
    <Shell workspace={workspace} user={user} token={token} />
  ) : (
    <Login token={token} />
  );
}
