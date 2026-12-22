"use client";

import { useEffect } from "react";
import { STAGE_HEADING_ID } from "@/lib/stageHeading";

// Sharing an answer swaps the form for a different screen ("waiting on them",
// or the reveal). The button that had focus is gone by then, so keyboard and
// screen-reader users were dropped at the top of the document with nothing
// read out. The form asks for focus just before the swap; the next screen
// moves it to its own heading. Never on an ordinary page load.
let wanted: string | null = null;

export function requestStageFocus(instanceId: string) {
  wanted = instanceId;
}

export default function StageFocus({
  instanceId,
  stage,
}: {
  instanceId: string;
  stage: "waiting" | "revealed";
}) {
  useEffect(() => {
    if (wanted !== instanceId) return;
    wanted = null;
    document.getElementById(STAGE_HEADING_ID)?.focus();
  }, [instanceId, stage]);
  return null;
}
