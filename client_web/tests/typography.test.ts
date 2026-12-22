// Modul: THE 12 px FLOOR, HELD BY A GREP (2026-12-22). app.css set 12 px as the
// smallest size a word is printed at, and 46 rules in 32 files still wrote 0.6
// to 0.74rem by hand - dungeon prizes were 9.9 px on a phone. A number the
// token exists to replace comes back one component at a time, so new ones fail
// here. Use var(--fs-xs); var(--fs-badge) is for counts on badges.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = resolve(__dirname, '..', 'src');

// Counts and glyphs drawn over an icon, not words to read.
const OVERLAYS = new Set([
  'MailBadge.svelte', 'RarityPip.svelte', 'ItemIcon.svelte', 'TabBar.svelte',
  'ChronicleBubble.svelte', 'RaceIcon.svelte', 'SkillsPanel.svelte',
]);

function svelteFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? svelteFiles(join(dir, e.name)) : e.name.endsWith('.svelte') ? [join(dir, e.name)] : [],
  );
}

describe('typography', () => {
  it('no component prints words below 12 px by hand', () => {
    const small = svelteFiles(src)
      .filter((f) => !OVERLAYS.has(basename(f)))
      .flatMap((f) =>
        [...readFileSync(f, 'utf8').matchAll(/font-size:\s*(?:clamp\()?0?\.(\d+)rem/g)]
          .filter((m) => Number(`0.${m[1]}`) < 0.75)
          .map((m) => `${basename(f)}: ${m[0]}`),
      );
    expect(small).toEqual([]);
  });

  it('the bundled fonts exist, carry their licence and cover Czech', () => {
    const css = readFileSync(join(src, 'app.css'), 'utf8');
    const urls = [...css.matchAll(/url\('\.\/(assets\/fonts\/[^']+)'\)/g)].map((m) => m[1]);
    expect(urls).toHaveLength(4);
    for (const url of urls) expect(existsSync(join(src, url)), url).toBe(true);
    for (const family of ['alegreya', 'nunito-sans']) {
      expect(urls).toContain(`assets/fonts/${family}-latin-ext-wght-normal.woff2`);
      expect(readFileSync(join(src, 'assets', 'fonts', `${family}-OFL.txt`), 'utf8')).toContain('Open Font License');
    }
  });
});
