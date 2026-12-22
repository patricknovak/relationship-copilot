"use client";

import { useEffect } from "react";

// Creating a connection redirects to its page at #invite, but the page
// streams in behind a loading state, so the browser looks for the invite card
// before it exists and keeps the old scroll position: on a phone that left
// the new inviter below the share buttons. Runs once, when the card is there.
export default function ScrollToInvite() {
  useEffect(() => {
    if (window.location.hash === "#invite") {
      document.getElementById("invite")?.scrollIntoView();
    }
  }, []);
  return null;
}
