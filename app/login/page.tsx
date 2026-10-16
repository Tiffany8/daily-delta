import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isSignedIn, sessionFor, SESSION_COOKIE } from "@/lib/auth";

export const dynamic = "force-dynamic";

// One passphrase, once per device (see src/lib/auth.ts for why not a magic
// link). Sign in from inside the installed app — it doesn't share Safari's
// cookies.

async function signIn(form: FormData) {
  "use server";
  const value = sessionFor(String(form.get("passphrase") ?? ""));
  if (!value) redirect("/login?wrong=1");
  (await cookies()).set(SESSION_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400, // the longest browsers allow
  });
  redirect("/");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ wrong?: string }>;
}) {
  const signedIn = await isSignedIn();
  const { wrong } = await searchParams;
  const configured = !!process.env.DELTA_PASSPHRASE;
  return (
    <div className="frame">
      <a className="back-link" href="/">
        ‹&nbsp; Today
      </a>
      <h1 className="page-title">Sign in</h1>
      {signedIn ? (
        <p className="meta-line">Signed in on this device.</p>
      ) : !configured ? (
        <p className="meta-line">No passphrase is set on the server yet (DELTA_PASSPHRASE).</p>
      ) : (
        <form action={signIn} className="login-form">
          <p className="login-note">
            Once per device, so thumbs and Done are saved. Reading never needs it.
          </p>
          <input
            type="password"
            name="passphrase"
            autoComplete="current-password"
            aria-label="Passphrase"
            placeholder="Passphrase"
            required
          />
          {wrong && <p className="login-wrong">That isn&rsquo;t it.</p>}
          <button type="submit">Sign in</button>
        </form>
      )}
    </div>
  );
}
