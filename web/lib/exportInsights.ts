// AI reflections as they appear in a data export. A row where support was
// shown instead of a reflection says just that: the internal review labels
// some older rows carry are about both people's words, not the exporter's
// own data. In-flight generation claims are not reflections and are left out.
import { isPendingInsightPayload } from "@/lib/insightRateLimit";

type Row = { payload: unknown };

export function exportInsights<T extends Row>(rows: readonly T[] | null | undefined): T[] {
  return (rows ?? [])
    .filter((r) => !isPendingInsightPayload(r.payload))
    .map((r) => {
      const p = r.payload as { safety?: unknown } | null;
      return p && typeof p === "object" && p.safety ? { ...r, payload: { safety: true } } : r;
    });
}

type SafetyRow = { category: string; surfaced_resources: unknown };

// Support that was shown because of something this person wrote themselves.
const OWN_WORDS = new Set(["answer", "discussion", "blueprint_intake"]);

/**
 * Safety events in an export: full detail for the person's own writing. An
 * event raised while making a shared reflection is about both people's
 * answers, so only the fact and the date are included.
 */
export function exportSafetyEvents<T extends SafetyRow>(rows: T[] | null | undefined): T[] {
  return (rows ?? []).map((r) => {
    const source = (r.surfaced_resources as { source?: unknown } | null)?.source;
    return typeof source === "string" && OWN_WORDS.has(source)
      ? r
      : { ...r, category: "shared", surfaced_resources: null };
  });
}
