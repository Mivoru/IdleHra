// Modul: AN EVENT'S OWN SOUNDS (Yule, owner 2026-12-08: "sounds and music are
// important"). A seasonal event can swap a handful of cues for its own:
// the present, a shop purchase, a currency drop and its boss fight. The cue is
// chosen by the LOOK the device wears (eventTheme.ts lookKey), the same switch
// as the colours - so turning the seasonal look off, or a developer's theme
// override, changes the sound with the picture. An event with no clip for a
// cue plays the caller's fallback, or nothing.
import { play, type ClipName } from './audio';
import { lookKey } from './eventTheme';

export type EventCue = 'giftShake' | 'giftReveal' | 'currency' | 'buy' | 'bossStart' | 'bossWin';

export const EVENT_SOUNDS: Readonly<Record<string, Partial<Record<EventCue, ClipName>>>> = {
  yule: {
    giftShake: 'yuleGiftShake',
    giftReveal: 'yuleGiftReveal',
    currency: 'yuleEmber',
    buy: 'yuleBuy',
    bossStart: 'yuleBossStart',
    bossWin: 'yuleBossWin',
  },
};

/** The clip the current look plays for `cue`, or `fallback`. */
export function eventClip(cue: EventCue, fallback?: ClipName): ClipName | undefined {
  const key = lookKey();
  return (key ? EVENT_SOUNDS[key]?.[cue] : undefined) ?? fallback;
}

export function playEventCue(cue: EventCue, fallback?: ClipName): void {
  const clip = eventClip(cue, fallback);
  if (clip) play(clip);
}

// A currency drop is frequent (0.5% a kill, on three characters): one tick at
// most every few seconds, and never for a big grant (the present's 1,000, a
// boss tier's mail) - those have their own fanfare.
const CURRENCY_GAP_MS = 4000;
const CURRENCY_MAX_STEP = 25;
let lastCurrencyCue = 0;

/** Called with every packet's balance change. */
export function noteEventCurrencyGain(gained: number, nowMs: number): void {
  if (gained <= 0 || gained > CURRENCY_MAX_STEP) return;
  if (nowMs - lastCurrencyCue < CURRENCY_GAP_MS) return;
  lastCurrencyCue = nowMs;
  playEventCue('currency');
}
