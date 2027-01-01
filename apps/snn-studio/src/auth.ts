import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

const domain = (process.env.ALLOWED_EMAIL_DOMAIN || "").toLowerCase();

const authParams: Record<string, string> = { prompt: "select_account" };
if (domain && domain !== "*") {
  authParams.hd = domain;
}

const providers: NextAuthConfig["providers"] = [];
if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      authorization: { params: authParams },
    }),
  );
}

export const googleConfigured = providers.length > 0;

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    signIn({ user, profile }) {
      const email = (profile?.email ?? user?.email ?? "").toLowerCase();
      const verified = profile?.email_verified !== false;
      if (!verified) return false;
      if (domain && domain !== "*") return email.endsWith(`@${domain}`);
      return Boolean(email);
    },
    session({ session, token }) {
      if (token?.email) session.user.email = token.email;
      return session;
    },
  },
});
