// Owner, 2026-11-30: rare titles wear an animated look. The SERVER says which
// title wears which (TitleRegistry.cs, TitleEffects.All); the chip draws them
// as fx-{name}. Two lists of one truth, so this compares them element by
// element - a new effect on the server must not ship as a plain chip, and a
// chip style nobody can be sent is dead code.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FX_PIECES, TITLE_EFFECTS } from '../src/lib/ui/titleEffects';

const root = join(__dirname, '..', '..');
const registry = readFileSync(join(root, 'server', 'FolkIdle.Server', 'Domain', 'Progression', 'TitleRegistry.cs'), 'utf8');
const chip = readFileSync(join(__dirname, '..', 'src', 'lib', 'ui', 'TitleChip.svelte'), 'utf8');

describe('title effects', () => {
  it('the client knows exactly the server\'s effects, in order', () => {
    const block = registry.slice(registry.indexOf('public static class TitleEffects'));
    const names = [...block.slice(0, block.indexOf('All =')).matchAll(/= "([a-z]+)";/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    expect([...TITLE_EFFECTS]).toEqual(names);
  });

  it('the chip has a style for every effect', () => {
    for (const fx of TITLE_EFFECTS) expect(chip, `.fx-${fx}`).toContain(`.fx-${fx}`);
  });

  // Chips repeat - a chat full of the week's top three, a board of fifty
  // rows - so each look stays a handful of moving elements.
  it('keeps every look to a handful of moving pieces', () => {
    for (const fx of TITLE_EFFECTS) {
      const p = FX_PIECES[fx];
      expect(p, fx).toBeDefined();
      expect(p.under + p.over, fx).toBeLessThanOrEqual(10);
    }
  });
});
