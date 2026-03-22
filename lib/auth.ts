import NextAuth from "next-auth";
import { authConfig } from "@/auth.config";
import { upsertUser, getUserByEmail } from "./db";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  session: { strategy: "jwt" },
  callbacks: {
    async signIn({ user, account }) {
      const allowedProviders = ["google", "microsoft-entra-id"];
      if (!account?.provider || !allowedProviders.includes(account.provider)) return false;
      if (!user.email || !user.name || !account.providerAccountId) return false;

      upsertUser({
        name: user.name,
        email: user.email,
        google_id: account.providerAccountId,
        image: user.image ?? null,
        provider: account.provider,
      });

      return true;
    },

    async jwt({ token, account }) {
      // On initial sign-in, account is present — attach role to token
      if (account) {
        const dbUser = getUserByEmail(token.email!);
        token.role = dbUser?.role ?? "viewer";
        token.userId = String(dbUser?.id ?? "");
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.role = (token.role as "admin" | "viewer") ?? "viewer";
        session.user.id = token.userId as string;
      }
      return session;
    },
  },
});
