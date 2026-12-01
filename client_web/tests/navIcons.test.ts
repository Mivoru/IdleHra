// Task 138 follow-up: every menu destination carries a drawn icon (NavIcon).
// The menu is Game.svelte's GROUPS; a screen added there without a picture
// would be the one bare tile in the More sheet, so this reads both files and
// fails on the gap.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = join(__dirname, '..', 'src');
const game = readFileSync(join(src, 'Game.svelte'), 'utf8');
const icon = readFileSync(join(src, 'lib', 'ui', 'NavIcon.svelte'), 'utf8');

describe('menu icons', () => {
  const groups = game.slice(game.indexOf('const GROUPS = ['), game.indexOf('] as const;', game.indexOf('const GROUPS = [')));
  const keys = [...groups.matchAll(/\{ key: '([a-z]+)', label:/g)].map((m) => m[1]);

  it('finds the menu at all', () => {
    expect(keys.length).toBeGreaterThan(20);
  });

  it('draws an icon for every destination', () => {
    const missing = keys.filter((k) => !icon.includes(`name === '${k}'`));
    expect(missing).toEqual([]);
  });
});
