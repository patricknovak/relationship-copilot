// For tests only: the questions seeded in supabase/migrations, so a public
// list can be checked word for word against the real packs.
import { readFileSync, readdirSync } from "fs";
import path from "path";
import type { ConnectionType } from "@/lib/database.types";

const DIR = path.join(__dirname, "../../supabase/migrations");
const SQL = readdirSync(DIR)
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(path.join(DIR, f), "utf8"))
  .join("\n");

/** Free-text questions seeded for this kind of pair, or for any pair. */
export function seededFor(type: ConnectionType): Set<string> {
  const out = new Set<string>();
  // Each seed row opens with ('daily'|'onboarding', 'type'|null, …
  const rows = SQL.split(/(?=\('(?:daily|onboarding|quiz|challenge)',)/).slice(1);
  for (const row of rows) {
    const head = /^\('(daily|onboarding)',\s*(?:'([a-z_]+)'|null)/.exec(row);
    if (!head || (head[2] && head[2] !== type)) continue;
    for (const q of row.matchAll(/"text":\s*"([^"]+)",\s*"format":\s*"free_text"/g)) out.add(q[1]);
  }
  return out;
}
