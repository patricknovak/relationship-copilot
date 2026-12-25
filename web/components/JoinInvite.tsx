"use client";

import { useState, useTransition } from "react";
import { acceptInvite } from "@/app/actions/connections";
import { switchAccountForInvite } from "@/app/actions/auth";
import { forgetPushOnThisDevice } from "@/components/pushDevice";
import { forgetDraftsOnThisDevice } from "@/lib/drafts";
import PendingButton from "@/components/PendingButton";
import { Icon } from "@/components/ui/Icon";

// Someone already signed in who taps an invite. The link works once and joins
// whichever account is signed in on this device, so say which one that is and
// ask, instead of joining on arrival (AutoAcceptInvite does that right after
// a sign-in made for this invite).
export function JoinInvite({ code, account }: { code: string; account: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function join() {
    setError(null);
    startTransition(async () => {
      const result = await acceptInvite(code);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="mt-8">
      <button
        type="button"
        onClick={join}
        disabled={pending}
        className="btn-primary btn-lg w-full disabled:opacity-60 sm:w-auto"
      >
        <span className="min-w-0 truncate">{pending ? "Joining…" : `Join as ${account}`}</span>
        {!pending && <Icon name="arrow-right" className="h-4 w-4 shrink-0" />}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>
      )}
      <SwitchAccount code={code} label="Not you? Use a different account" />
    </div>
  );
}

/** Sign out here only, then sign in again on the way to the same invite. */
export function SwitchAccount({ code, label }: { code: string; label: string }) {
  return (
    <form
      action={switchAccountForInvite.bind(null, code)}
      onSubmit={() => {
        forgetDraftsOnThisDevice();
        void forgetPushOnThisDevice();
      }}
      className="mt-3"
    >
      <PendingButton className="btn-ghost btn-sm max-w-full" pendingLabel="Signing out…">
        <span className="min-w-0 truncate">{label}</span>
      </PendingButton>
    </form>
  );
}
