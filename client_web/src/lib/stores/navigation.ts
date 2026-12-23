import { writable } from 'svelte/store';

/**
 * Cross-screen navigation with a payload.
 *
 * H6: the affix reroll lives in Forge, and a player looking for it did not
 * find it - which is the expected outcome, because the thing being rerolled is
 * an item and items are in the Chest. Nothing in the Chest mentioned reroll at
 * all, so finding it required already knowing where it was.
 *
 * A store rather than another `onNavigate` prop because App.svelte holds
 * `screen` as local state and only Hub receives a way to change it. Threading a
 * prop down every screen to give one button a destination is more plumbing than
 * the button is worth, and the next cross-screen link would need it again.
 *
 * `requestScreen` is a counter-stamped request rather than a plain value: two
 * consecutive requests for the SAME screen must both take effect (send an item
 * to the Forge, go back, send another), and a store holding just the key would
 * not notify on the second.
 */
export interface ScreenRequest {
  screen: string;
  /** Set when the destination should open focused on one thing. */
  focusEquipmentId?: number;
  /** Set when the destination should open on one of its own tabs (task 109:
   *  a deed card opens Progress on the Book of Deeds). */
  tab?: string;
  /** Set when Combat should open on one monster (the set planner's "hunt this
   *  piece": see lib/ui/hunt.ts). */
  focusMonsterId?: number;
  /** The set planner's set the hunt came from, so Combat can offer the way
   *  back to it. Only read together with focusMonsterId. */
  returnToSet?: number;
  /** Set when Gathering should open on one node (a missing material's source:
   *  see lib/ui/materialSources.ts). */
  focusNodeId?: number;
  /** Bumped per request so identical destinations still fire. */
  nonce: number;
}

const requests = writable<ScreenRequest | null>(null);

let nonce = 0;

export const screenRequest = { subscribe: requests.subscribe };

export function requestScreen(
  screen: string,
  options: { focusEquipmentId?: number; tab?: string; focusMonsterId?: number; returnToSet?: number; focusNodeId?: number } = {},
): void {
  nonce += 1;
  requests.set({ screen, nonce, ...options });
}

let takenTabNonce = 0;

/**
 * The tab a request asked `screen` to open on, the first time it is asked; null
 * otherwise. Once, because the store keeps its last request: a player who comes
 * back to the screen by hand gets the tab they left it on.
 */
export function takeRequestedTab(request: ScreenRequest | null, screen: string): string | null {
  if (!request || request.screen !== screen || !request.tab || request.nonce === takenTabNonce) return null;
  takenTabNonce = request.nonce;
  return request.tab;
}

/**
 * The screen on show, published by App.svelte.
 *
 * Modul: only App held it (as local state), which was fine while nothing else
 * needed to know. The guided tutorial does: it has to tell "the player is on
 * the wrong screen - offer the way there" from "the player is here - light the
 * control". Read-only outside App.
 */
const shownScreen = writable<string>('hub');

export const currentScreen = { subscribe: shownScreen.subscribe };

export function publishCurrentScreen(screen: string): void {
  shownScreen.set(screen);
}

/**
 * Sign-out, asked for from a screen.
 *
 * Modul: on a phone Sign out is no longer in the header - it took a whole row
 * of a 390px screen for something a player does once a month - so Settings
 * offers it. Only App.svelte holds the session, so, like `requestScreen`, a
 * screen publishes the request and App carries it out. A counter so two
 * presses are two requests.
 */
const signOutRequests = writable(0);

export const signOutRequest = { subscribe: signOutRequests.subscribe };

export function requestSignOut(): void {
  signOutRequests.update((n) => n + 1);
}

/**
 * Read and clear the pending focus target. Consumed once: a player who
 * navigates to the Forge again by hand should not have the previous item
 * silently re-selected.
 */
let pendingFocusEquipmentId = 0;

export function setPendingFocusEquipment(id: number): void {
  pendingFocusEquipmentId = id;
}

export function takePendingFocusEquipment(): number {
  const id = pendingFocusEquipmentId;
  pendingFocusEquipmentId = 0;
  return id;
}
