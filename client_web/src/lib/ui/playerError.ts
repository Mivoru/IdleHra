// Modul: A REQUEST LINE IS NOT A SENTENCE FOR A PLAYER (2026-12-11).
//
// authedGet/authedPost throw "POST /api/v1/guilds/kick failed (HTTP 409)":
// right for a bug report, meaningless in a toast. Twelve toasts printed
// `err.message` as it came, so a player saw the method, the path and the
// status. Server-authored reasons ("That name is taken.") are sentences and
// still pass through; only the request lines and the client's own plumbing
// messages are swapped for the caller's fallback, and logged for whoever
// opens the console.
const REQUEST_LINE = /^(GET|POST|PUT|PATCH|DELETE) \/\S*/;
const PLUMBING = [/^not signed in$/, /answered nothing$/, /succeeded but returned no token$/, /^Failed to fetch$/, /^NetworkError\b/, /^Load failed$/];

/** True when `message` is a technical line rather than words for a player. */
export function isTechnicalMessage(message: string): boolean {
  const text = message.trim();
  return REQUEST_LINE.test(text) || PLUMBING.some((pattern) => pattern.test(text));
}

/** The message to show a player for `err`, or `fallback` when it is technical. */
export function playerMessage(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!message.trim()) return fallback;
  if (isTechnicalMessage(message)) {
    console.debug(`[request] ${message}`);
    return fallback;
  }
  return message;
}
