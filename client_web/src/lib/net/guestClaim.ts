// N4: a guest keeps their game by attaching an email and a password to it.
// Design: docs/design/GUEST_ACCOUNT_CLAIM_SECURITY_REVIEW_2026_12.md.
//
// Modul: THE LINK DOES NOTHING BY ITSELF. Mail scanners, link previews and
// browser prefetch all open links before a person does, so opening
// /#claim=<token> only shows a page; the server has no GET route for claims,
// and only the page's Confirm button sends the POST that binds the address.
import { api } from './config';
import { clearSession, forgetDeviceId, storedToken } from './auth';

export const CLAIM_START_PATH = '/api/v1/auth/claim-guest';
export const CLAIM_PREVIEW_PATH = '/api/v1/auth/claim-guest/preview';
export const CLAIM_CONFIRM_PATH = '/api/v1/auth/claim-guest/confirm';

/**
 * The claim token from the URL, or null.
 *
 * In the FRAGMENT, never the query: a browser never sends the fragment, so the
 * token stays out of every access log and Referer header. Removed from the
 * address bar as soon as it is read, so a screenshot or the history list does
 * not carry a live link.
 */
export function takeClaimTokenFromUrl(): string | null {
  const hash = window.location.hash ?? '';
  const match = hash.match(/^#claim=([A-Za-z0-9_-]+)$/);
  if (!match) return null;
  history.replaceState(null, '', window.location.pathname + window.location.search);
  return match[1];
}

export type ClaimStartResult =
  | { ok: true }
  | { ok: false; message: string };

/** The words for a refused start. Pure, so the wording is tested. */
export function claimStartMessage(status: number, reason: string, retryAfterSeconds: number): string {
  if (status === 401) return 'Your session has ended. Sign in as the guest again, then try once more.';
  if (status === 403) return 'This account already has a way to sign in. Nothing needs keeping.';
  if (status === 429) {
    const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    return `Too many mails in the last hour. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
  }
  if (status === 503) return 'This server cannot send mail right now, so it cannot check your address. Your guest game is safe; try later.';
  switch (reason) {
    case 'InvalidEmail': return 'That does not look like an email address.';
    case 'InvalidUsername': return 'A name needs 3 to 20 characters and no "@".';
    case 'InvalidPassword': return 'The password needs eight characters or more.';
    case 'UsernameInUse': return 'That name is taken. Choose another.';
    default: return 'That did not work. Try again in a moment.';
  }
}

/** The words for a refused confirm. Pure, so the wording is tested. */
export function claimConfirmMessage(status: number, reason: string): string {
  if (status === 410) {
    return 'This link has expired, has been used, or a newer one was sent. If you confirmed it a moment ago, try signing in with your email.';
  }
  switch (reason) {
    case 'AlreadyClaimed': return 'This game already has an email attached. Sign in with it.';
    case 'EmailInUse': return 'That address now belongs to another account, so nothing was changed. Your guest game is as it was; start again with another address.';
    case 'UsernameInUse': return 'That name was taken in the meantime, so nothing was changed. Start again with another name.';
    default: return 'That did not work. Nothing was changed; try again in a moment.';
  }
}

async function readReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { Reason?: string };
    return body.Reason ?? '';
  } catch {
    return '';
  }
}

/** Asks the server to mail a link. Needs the guest's own session. */
export async function startGuestClaim(email: string, username: string, password: string): Promise<ClaimStartResult> {
  const token = storedToken();
  if (!token) return { ok: false, message: claimStartMessage(401, '', 0) };
  const response = await fetch(api(CLAIM_START_PATH), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, username, password }),
  });
  if (response.status === 202) return { ok: true };
  const retryAfter = Number(response.headers.get('Retry-After') ?? '0');
  return { ok: false, message: claimStartMessage(response.status, await readReason(response), retryAfter) };
}

export type ClaimPreview = { Email: string; Username: string };

/** What the link would attach. Changes nothing on the server; null when the link is not live. */
export async function previewGuestClaim(token: string): Promise<ClaimPreview | null> {
  const response = await fetch(api(CLAIM_PREVIEW_PATH), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!response.ok) return null;
  return (await response.json()) as ClaimPreview;
}

export type ClaimConfirmResult =
  | { ok: true; email: string }
  | { ok: false; message: string };

/**
 * Binds the claim. Sent ONLY by the Confirm button.
 *
 * On success every credential this browser holds is forgotten: the server has
 * already revoked them, and the device id is unbound there too. The player
 * signs in with the email and the new password.
 */
export async function confirmGuestClaim(token: string): Promise<ClaimConfirmResult> {
  const response = await fetch(api(CLAIM_CONFIRM_PATH), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (response.ok) {
    const body = (await response.json()) as { Email?: string };
    clearSession();
    forgetDeviceId();
    return { ok: true, email: body.Email ?? '' };
  }
  return { ok: false, message: claimConfirmMessage(response.status, await readReason(response)) };
}
