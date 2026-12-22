import { headers } from "next/headers";
import { detectInAppBrowser } from "@/lib/inAppBrowser";
import { CANONICAL_ORIGIN } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeNextPath } from "@/lib/redirect";
import { inviteCodeFromNext, loginIntentFromNext } from "@/lib/inviteStatus";
import LoginForm from "./LoginForm";

// Server page: resolve invitee display name (never IDs) when next=/invite/CODE,
// then hand a safe next path to the client form. Keeps open-redirect guards
// on both sides (here + auth callback/confirm).
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; switch?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next, "");
  const intent = loginIntentFromNext(nextPath || null);

  let inviterName: string | null = null;
  if (intent.kind === "invitee") {
    inviterName = await lookupInviterDisplayName(intent.inviteCode);
  }

  // Google refuses sign-in inside other apps' built-in browsers.
  const inApp = detectInAppBrowser((await headers()).get("user-agent"));
  // An invitee goes back to the invite; anyone else to this page.
  const openPath =
    intent.kind === "invitee"
      ? nextPath
      : `/login${nextPath ? `?next=${encodeURIComponent(nextPath)}` : ""}`;
  const site = process.env.NEXT_PUBLIC_SITE_URL || CANONICAL_ORIGIN;

  return (
    <LoginForm
      nextPath={nextPath}
      inviterName={inviterName}
      switchingAccount={params.switch === "1"}
      inApp={inApp ? { browser: inApp, url: `${site}${openPath}` } : null}
    />
  );
}

/** Display name only — admin read of the open invite's creator profile. */
async function lookupInviterDisplayName(code: string): Promise<string | null> {
  try {
    const admin = createAdminClient();
    const { data: conn } = await admin
      .from("connections")
      .select("created_by, invite_expires_at, status")
      .eq("invite_code", code)
      .maybeSingle();
    if (!conn?.created_by) return null;
    // Same rule as the invite page: a closed connection's link is dead, so
    // don't greet with "<name> invited you" on the way to a dead-link page.
    if (conn.status === "archived" || conn.status === "blocked") return null;
    if (
      conn.invite_expires_at &&
      new Date(conn.invite_expires_at) <= new Date()
    ) {
      return null;
    }
    const { data: inviter } = await admin
      .from("profiles")
      .select("display_name")
      .eq("id", conn.created_by)
      .maybeSingle();
    return inviter?.display_name?.trim() || null;
  } catch {
    // Missing env / admin client in local — fall back to nameless invite copy.
    return null;
  }
}
