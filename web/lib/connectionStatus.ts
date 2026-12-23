/**
 * Archived (someone left, or the other account was deleted) and blocked
 * connections are closed: what was shared stays readable, and nothing new is
 * made from it or sent about it.
 */
export function isClosedConnection(status: string | null | undefined): boolean {
  return status === "archived" || status === "blocked";
}
