// Pure helpers for quizzes and challenges ("electives"). Framework-free.
//
// A pair may do the same elective more than once, but only one run of it is
// in progress at a time: starting it again while a run is still open must
// rejoin that run. Otherwise each person "starts" their own copy, answers it
// alone, and neither copy can ever reveal.

export type ElectiveRun = {
  id: string;
  template_id: string | null;
  status: string;
  created_at?: string | null;
};

/** The newest still-open run of this template, if any. */
export function openElectiveRun<T extends ElectiveRun>(
  runs: T[] | null | undefined,
  templateId: string,
): T | null {
  const open = (runs ?? []).filter(
    (r) => r.template_id === templateId && r.status === "open",
  );
  if (open.length === 0) return null;
  return open.reduce((a, b) => ((b.created_at ?? "") > (a.created_at ?? "") ? b : a));
}

/**
 * Where one run stands for the person looking at it. "waiting": you answered
 * and they have not. "your_turn": they answered and you have not. From your
 * own rows and the boolean-only "they answered" signal, never their words.
 */
export type ElectiveState = "revealed" | "open" | "waiting" | "your_turn";

export function electiveState(
  run: { id: string; status: string },
  answeredByMe: ReadonlySet<string>,
  answeredByThem: ReadonlySet<string>,
): ElectiveState {
  if (run.status === "revealed") return "revealed";
  if (answeredByMe.has(run.id)) return "waiting";
  return answeredByThem.has(run.id) ? "your_turn" : "open";
}

export function electivePill(
  state: ElectiveState,
  them: string | null,
): { label: string; cls: string } {
  switch (state) {
    case "revealed":
      return { label: "Revealed", cls: "pill-done" };
    case "waiting":
      return { label: `Waiting on ${them?.trim() || "them"}`, cls: "pill-quiet" };
    case "your_turn":
      return { label: "Your turn", cls: "pill-action" };
    default:
      return { label: "In progress", cls: "pill-quiet" };
  }
}

/** Button label on the Explore list for a template's latest state. */
export function electiveCta(state: ElectiveState | undefined): string {
  if (state === "your_turn") return "Answer yours";
  if (state === "waiting") return "Review your answers";
  if (state === "open") return "Continue";
  if (state === "revealed") return "Do it again";
  return "Start";
}
