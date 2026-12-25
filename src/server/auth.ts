import { getServerSession, type NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { credentials } from "@/lib/rules";
import { db } from "./db";
import { limit, origin } from "./security";
export const options: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 8 * 3600 },
  pages: { signIn: "/" },
  providers: [
    Credentials({
      credentials: { email: { type: "email" }, password: { type: "password" } },
      async authorize(body, req) {
        origin();
        const parsed = credentials.safeParse({
          email: body?.email,
          password: body?.password,
        });
        if (!parsed.success) return null;
        const { email, password } = parsed.data;
        await limit("login:" + email);
        await limit("attempts:" + (req.headers?.["x-real-ip"] || "local"), 100);
        const user = await db.user.findUnique({ where: { email } });
        const valid = await compare(
          password,
          user?.password ?? "$2b$12$" + "a".repeat(53),
        );
        if (!user || !valid) return null;
        return { id: user.id, email, name: user.name, version: user.version };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) token.version = (user as { version?: number }).version;
      return token;
    },
    session({ session, token }) {
      return {
        ...session,
        user: { ...session.user, id: token.sub, version: token.version },
      };
    },
  },
};
export async function current() {
  const session = await getServerSession(options);
  const user = session?.user as { id?: string; version?: number } | undefined;
  if (!user?.id || typeof user.version !== "number") return null;
  return db.user.findUnique({
    where: { id: user.id, version: user.version },
    select: {
      id: true,
      email: true,
      name: true,
      compact: true,
      version: true,
      memberships: {
        where: { active: true },
        include: { org: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
}
export type Profile = NonNullable<Awaited<ReturnType<typeof current>>>;
