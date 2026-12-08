// Modul: THE SEASONAL EVENT'S LOOK, one attribute on <html>.
//
// `data-event="samhain"` re-points a handful of colour tokens in app.css; the
// game's markup does not know an event exists. The key is remembered on this
// device so boot.js can put the same attribute (and the event's loading art)
// up before the bundle arrives - the server is still the only judge, since
// the key is only ever written from the wire's SeasonalEventId.
//
// The key is remembered whatever the player chose; only the ATTRIBUTE waits on
// seasonalLookEnabled() (appearance.ts). Turning the look off is a colour
// choice, not "there is no event": the Event shop chip and the event screen
// still read the wire.
import { writable } from 'svelte/store';
import { onSeasonalLookChange, seasonalLookEnabled } from './appearance';

export const EVENT_THEME_STORAGE_KEY = 'folkidle.eventTheme';

// Modul: A DEVELOPER'S THEME OVERRIDE (owner, 2026-12-08). Fixing the Yule
// look must not wait for December or for a server-side event switch, so a
// device can wear any event's theme - or none - whatever the wire says. It is
// colour only: the event chip, shop and lore still follow the wire. Set from
// the Developer fold in Settings (dev builds and admins), or by opening the
// game with ?devTheme=yule|samhain|off (?devTheme= clears it). boot.js reads
// the same key, so the first frame agrees.
export const DEV_THEME_OVERRIDE_KEY = 'folkidle.devThemeOverride';
export const DEV_THEME_VALUES = ['yule', 'samhain', 'off'] as const;
export type DevThemeOverride = (typeof DEV_THEME_VALUES)[number] | null;

let lastKey: string | null = null;
let worn: string | null = null;

/** The event look this device wears right now (after the override and the player's switch), or null. */
export const eventLook = writable<string | null>(null);

/** Non-reactive read of {@link eventLook}, for sound cues. */
export function lookKey(): string | null {
  return worn;
}

function readOverride(): DevThemeOverride {
  try {
    const value = localStorage.getItem(DEV_THEME_OVERRIDE_KEY);
    return (DEV_THEME_VALUES as readonly string[]).includes(value ?? '') ? (value as DevThemeOverride) : null;
  } catch {
    return null;
  }
}

function paint(): void {
  const root = document.documentElement;
  const override = readOverride();
  const key = override === 'off' ? null : override ?? (seasonalLookEnabled() ? lastKey : null);
  if (key) root.dataset.event = key;
  else delete root.dataset.event;
  worn = key;
  eventLook.set(key);
}

export function devThemeOverride(): DevThemeOverride {
  return readOverride();
}

export function setDevThemeOverride(value: DevThemeOverride): void {
  try {
    if (value) localStorage.setItem(DEV_THEME_OVERRIDE_KEY, value);
    else localStorage.removeItem(DEV_THEME_OVERRIDE_KEY);
  } catch {
    // Blocked storage: nothing to remember, and nothing changes.
  }
  paint();
}

let unlockedByUrl = false;

/** Whether this session was opened with ?devTheme= (shows the Settings switch to anyone). */
export function devThemeUnlocked(): boolean {
  return unlockedByUrl || readOverride() !== null;
}

/** Reads ?devTheme= once at start-up; true if the URL carried it (it also unlocks the Settings switch). */
export function applyDevThemeFromUrl(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('devTheme')) return false;
    unlockedByUrl = true;
    const value = params.get('devTheme') ?? '';
    setDevThemeOverride((DEV_THEME_VALUES as readonly string[]).includes(value) ? (value as DevThemeOverride) : null);
    return true;
  } catch {
    return false;
  }
}

onSeasonalLookChange(paint);

/** The event key the wire last reported, whether or not the look is shown. */
export function activeEventKey(): string | null {
  return lastKey;
}

export function applyEventTheme(key: string | null): void {
  lastKey = key;
  paint();
  try {
    if (key) localStorage.setItem(EVENT_THEME_STORAGE_KEY, key);
    else localStorage.removeItem(EVENT_THEME_STORAGE_KEY);
  } catch {
    // Private mode or blocked storage: the theme still applies this session.
  }
}
