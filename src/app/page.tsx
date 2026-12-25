import { current } from "@/server/auth";
import Login from "@/components/Login";
import Shell from "@/components/Shell";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; workspace?: string }>;
}) {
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
