// Pick one not-yet-started elective for the hub, rotating weekly. Pure, so
// the choice is stable for a whole week (no re-roll on every refresh) and
// testable. `today` is the connection-local YYYY-MM-DD.

export interface ElectiveTemplate {
  id: string;
  kind: string;
  title: string;
  description: string | null;
}

// Written for one particular situation (a bereavement, a newborn, an ageing
// parent, separated parents, a recent fight). They stay on the activities
// page for whoever needs them, but must never arrive unasked as "this week's
// challenge", and do not belong at the top of the list.
const SITUATIONAL_TITLES: ReadonlySet<string> = new Set([
  "Remembering together",
  "Repair after a rupture",
  "The new-parent reset",
  "Caring for a parent, together",
  "Co-parenting check-in",
  "Say it before the funeral",
]);

export function isSituational(title: string | null | undefined): boolean {
  return !!title && SITUATIONAL_TITLES.has(title);
}

/** Same order, with the situational ones after everything else. */
export function situationalLast<T extends { title: string | null }>(items: T[]): T[] {
  return [
    ...items.filter((t) => !isSituational(t.title)),
    ...items.filter((t) => isSituational(t.title)),
  ];
}

export function weekIndex(today: string): number {
  const d = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.floor(d.getTime() / (7 * 24 * 60 * 60 * 1000));
}

export function pickWeeklySuggestion<T extends ElectiveTemplate>(
  templates: T[],
  started: Set<string | null>,
  today: string,
): T | null {
  const candidates = templates
    .filter((t) => t.title && !isSituational(t.title) && !started.has(t.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (candidates.length === 0) return null;
  return candidates[weekIndex(today) % candidates.length];
}
