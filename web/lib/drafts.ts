// Unsent answers kept on this device while someone is writing (AnswerForm).
// They stay through reloads, errors and an expired sign-in, and go when the
// person signs out or deletes their account here.

const PREFIX = "rc-draft-";

export function draftKey(instanceId: string, userId: string): string {
  return `${PREFIX}${instanceId}-${userId}`;
}

/** Remove every unsent draft on this device. Browser only; best effort. */
export function forgetDraftsOnThisDevice(): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    for (const key of keys) {
      if (key?.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    /* storage unavailable: there are no drafts to remove */
  }
}
