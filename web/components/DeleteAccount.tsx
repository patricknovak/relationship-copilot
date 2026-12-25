"use client";

import { useState } from "react";
import { deleteAccount } from "@/app/actions/account";
import { forgetDraftsOnThisDevice } from "@/lib/drafts";

// Danger-zone control: deletion is irreversible, so it's gated behind an
// explicit typed confirmation (also re-checked server-side).
export default function DeleteAccount() {
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(formData: FormData) {
    setBusy(true);
    setError(null);
    try {
      // Success redirects (and never returns); a returned value is a
      // failure the person can act on.
      const result = await deleteAccount(formData);
      if (result?.error) {
        setError(result.error);
        setBusy(false);
      }
    } catch (e) {
      // Next.js redirect() throws by design — let it through.
      if (e && typeof e === "object" && "digest" in e) {
        // The account is gone, so its unsent answers go from this device too.
        if (String(e.digest).startsWith("NEXT_REDIRECT")) forgetDraftsOnThisDevice();
        throw e;
      }
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-rose-200 p-5 dark:border-rose-900/50">
      <h3 className="font-display text-sm font-semibold tracking-tight text-rose-700 dark:text-rose-300">Delete account</h3>
      <p className="mt-1 text-sm text-ink-soft">
        This permanently deletes your profile, your answers, and your activity.
        If you share a connection with someone, they keep their own answers and
        the connection is archived for them; your answers and messages are
        removed, and shared AI reflections derived from your answers are
        removed too. The list of things you were trying together stays with
        them; remove anything of yours there first if you&apos;d rather not
        leave it.
        This cannot be undone.
      </p>
      <form action={onSubmit} className="mt-3 space-y-2">
        <label className="block text-xs text-ink-soft" htmlFor="confirm-delete">
          Type <span className="font-mono font-semibold">DELETE</span> to confirm
        </label>
        <input
          id="confirm-delete"
          name="confirm"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={error ? "delete-error" : undefined}
          className="input !rounded-xl focus:!border-rose-500 focus:!ring-rose-500/25"
        />
        <button
          type="submit"
          disabled={confirm !== "DELETE" || busy}
          className="btn-danger btn-sm disabled:opacity-50"
        >
          {busy ? "Deleting…" : "Permanently delete my account"}
        </button>
        {error && <p id="delete-error" role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      </form>
    </div>
  );
}
