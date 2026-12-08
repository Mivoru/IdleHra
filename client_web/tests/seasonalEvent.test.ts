import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EVENT_THEME_STORAGE_KEY } from '../src/lib/ui/eventTheme';
import { chancePct, eventThemeKey, EVENT_KEYS } from '../src/lib/net/seasonalEvent';

// The seasonal event's theme is read in two places that cannot share an
// import: eventTheme.ts (the bundle) writes the key, boot.js (a classic script
// that runs before the bundle) reads it. These pin the two together, and the
// event loading art to the files boot.js points at.
const root = resolve(__dirname, '..');
const boot = readFileSync(resolve(root, 'public', 'boot.js'), 'utf8');

describe('seasonal event theme', () => {
  it('boot.js reads the key eventTheme.ts writes', () => {
    expect(boot).toContain(`localStorage.getItem('${EVENT_THEME_STORAGE_KEY}')`);
  });

  it('boot.js accepts the theme every known event wears', () => {
    expect(eventThemeKey(1)).toBe('samhain');
    expect(eventThemeKey(2)).toBe('yule');
    for (const key of Object.values(EVENT_KEYS)) expect(boot).toContain(`${key}: true`);
  });

  it('every AVIF the loading screen names has an event copy', () => {
    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    const avifs = [...html.matchAll(/\/loading\/((?:portrait|landscape)-\d+)\.avif/g)].map((m) => m[1]);
    expect(avifs.length).toBeGreaterThan(0);
    for (const key of Object.values(EVENT_KEYS)) {
      for (const name of avifs) {
        expect(existsSync(resolve(root, 'public', 'loading', `${key}-${name}.avif`)), `${key}-${name}`).toBe(true);
      }
    }
  });

  it('app.css themes the event', () => {
    const css = readFileSync(resolve(root, 'src', 'app.css'), 'utf8');
    for (const key of Object.values(EVENT_KEYS)) expect(css).toContain(`:root[data-event='${key}']`);
  });
});

describe('drop chance wording', () => {
  // The 2026-10-10 rates (0.1% / 0.02%) printed as "0%" under the old
  // tenth-of-a-percent rounding.
  it('keeps small chances readable', () => {
    expect(chancePct(0.025)).toBe('2.5%');
    expect(chancePct(0.001)).toBe('0.1%');
    expect(chancePct(0.0002)).toBe('0.02%');
  });
});

// The developer's theme override (owner, 2026-12-08): boot.js and
// eventTheme.ts must read the same key, or the first frame and the bundle
// disagree about which theme is on.
import { DEV_THEME_OVERRIDE_KEY, DEV_THEME_VALUES } from '../src/lib/ui/eventTheme';
describe('dev theme override', () => {
  it('boot.js reads the key eventTheme.ts writes, and every value is a known theme or off', () => {
    expect(boot).toContain(`localStorage.getItem('${DEV_THEME_OVERRIDE_KEY}')`);
    const known = new Set([...Object.values(EVENT_KEYS), 'off']);
    for (const value of DEV_THEME_VALUES) expect(known.has(value), value).toBe(true);
  });
});
