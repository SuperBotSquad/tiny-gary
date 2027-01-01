import { signIn } from "@/auth";
import { env } from "@/server/env";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string; error?: string }> }) {
  const sp = await searchParams;
  const callbackUrl = sp.callbackUrl || "/";
  const googleConfigured = env.googleConfigured;

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-2">
          <span className="inline-flex size-8 items-center justify-center rounded-md bg-[var(--studio-accent)] text-sm font-bold text-black">S</span>
          <div>
            <div className="font-semibold">SNN Studio</div>
            <div className="text-xs text-muted-foreground">Collaborative video studio</div>
          </div>
        </div>

        {sp.error && (
          <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            Sign-in failed ({sp.error}). Please try again with a valid Google account.
          </div>
        )}

        {googleConfigured ? (
          <form
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: callbackUrl });
            }}
          >
            <Button type="submit" className="w-full">
              Continue with Google
            </Button>
          </form>
        ) : (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Google OAuth is not configured. Set <code>AUTH_GOOGLE_ID</code> and <code>AUTH_GOOGLE_SECRET</code> to enable human sign-in.
            </p>
            <p className="rounded-md border border-border p-3 text-xs text-muted-foreground">
              Agents can access the REST API with <code>X-Agent-Key</code> and <code>X-Agent-Id</code> headers.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
