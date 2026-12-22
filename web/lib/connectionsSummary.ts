/**
 * The one line under "Your connections". Something waiting on you comes
 * first; otherwise an inviter whose person hasn't joined hears what they can
 * do about it instead of "nothing".
 */
export function connectionsSummary(input: { yourTurn: number; awaitingJoin: number }): string {
  const { yourTurn, awaitingJoin } = input;
  if (yourTurn > 0) return `${yourTurn} waiting on you.`;
  if (awaitingJoin === 1) {
    return "One person hasn't joined yet. You can send them the link again, or answer a question while you wait.";
  }
  if (awaitingJoin > 1) {
    return `${awaitingJoin} people haven't joined yet. You can send them their links again, or answer a question while you wait.`;
  }
  return "Nothing waiting on you right now.";
}
