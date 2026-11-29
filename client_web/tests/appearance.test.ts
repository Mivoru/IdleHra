// Task 138: dark is the default, and an explicit choice is never overridden.
// boot.js paints the first frame from the same rule before the bundle runs,
// so the two are pinned here together - a mismatch is a flash of the wrong
// scheme on every load.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { schemeFromStorage, THEME_COLOR } from '../src/lib/ui/appearance';

const root = join(__dirname, '..');

describe('scheme default (task 138)', () => {
  it('a player who never chose gets dark', () => {
    expect(schemeFromStorage(null)).toBe('dark');
  });

  it('an explicit choice stands, including "follow device"', () => {
    expect(schemeFromStorage('dark')).toBe('dark');
    expect(schemeFromStorage('light')).toBe('light');
    expect(schemeFromStorage('system')).toBe('system');
  });

  it('garbage in storage falls back to the default, not to the phone', () => {
    expect(schemeFromStorage('sepia')).toBe('dark');
  });

  it('boot.js follows the phone only for an explicit "system"', () => {
    const boot = readFileSync(join(root, 'public', 'boot.js'), 'utf8');
    expect(boot).toContain("schemeChoice === 'system'");
    expect(boot).not.toContain("schemeChoice !== 'dark'");
  });

  it('boot.js paints the same theme-color values as appearance.ts', () => {
    const boot = readFileSync(join(root, 'public', 'boot.js'), 'utf8');
    expect(boot).toContain(THEME_COLOR.dark);
    expect(boot).toContain(THEME_COLOR.light);
  });

  it('index.html has one theme-color meta, not one per media query', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const metas = html.match(/<meta name="theme-color"[^>]*>/g) ?? [];
    expect(metas).toHaveLength(1);
    expect(metas[0]).not.toContain('media=');
  });
});
