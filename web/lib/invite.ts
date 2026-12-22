// Pure helpers for the invite share flow: the message that goes out via
// text/share/WhatsApp, and the platform-quirky share hrefs. Kept framework-
// free and unit-tested.

// Invite codes are uppercase alphanumeric (see newInviteCode in
// connections.ts). Accept either case so pasted/typed links still validate.
// New codes are 12 characters (migration 0040); links minted before that
// carry 8, and both must keep working.
export const INVITE_CODE_LENGTH = 12;
export function isInviteCodeFormat(code: string): boolean {
  return /^[A-Z0-9]{8,12}$/i.test(code);
}

/**
 * Where sign-in sends someone who came from an invite. Signing in from the
 * invite page was their "yes", so the page joins them on arrival. Someone who
 * was already signed in when they tapped the link is asked first: a link works
 * once, and on a shared phone the account may be somebody else's.
 */
export function withJoinIntent(path: string): string {
  return /^\/invite\/[^/?#]+$/.test(path) ? `${path}?join=1` : path;
}

export function buildInviteMessage(
  inviterName: string | null | undefined,
  url: string,
  options: {
    inviterAnswered?: boolean;
    /** Joining opens on a single question (not the whole first set). */
    oneQuestion?: boolean;
    note?: string | null;
  } = {},
): string {
  const who = inviterName?.trim();
  const opener = who
    ? `${who} invited you to connect on Relationship Copilot.`
    : `Join me on Relationship Copilot.`;
  const note = options.note?.trim() ? ` “${options.note.trim()}”` : "";
  const answered = options.inviterAnswered
    ? " I've already answered mine, so we can reveal as soon as you answer yours."
    : "";
  const free = options.oneQuestion
    ? "It's free and starts with one question."
    : "It's free.";
  return `${opener}${note} We each answer the same questions in private, then reveal together — designed so neither of us sees the other's answers until we've both shared.${answered} ${free} Tap to join: ${url}`;
}

// The `?&body=` form is the one that works across both iOS and Android;
// iOS-only is `sms:&body=`, Android-only is `sms:?body=`.
export function smsHref(message: string): string {
  return `sms:?&body=${encodeURIComponent(message)}`;
}

export function whatsappHref(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

// Invites expire (14 days, stamped by the database). An expired code still
// sits on the connection row until a new link is minted, so "has a code" is
// not "can be joined": accept_invite refuses it.
export function inviteExpired(
  expiresAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!expiresAt) return false;
  const t = new Date(expiresAt).getTime();
  return !Number.isNaN(t) && t <= now.getTime();
}
