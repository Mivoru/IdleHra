import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nextMasteryTitle } from '../src/lib/ui/weaponMastery';

const title = (Slug: string, Earned: boolean) => ({ Slug, Name: Slug, Color: '', Effect: '', Kills: 1, Earned });

describe('weapon mastery', () => {
  it('offers the first title not yet earned, and nothing after the last', () => {
    const type = { Kind: 0, Name: 'Melee', Kills: 0 };
    expect(nextMasteryTitle({ ...type, Titles: [title('a', true), title('b', false), title('c', false)] })?.Slug).toBe('b');
    expect(nextMasteryTitle({ ...type, Titles: [title('a', true)] })).toBeNull();
  });

  it('keeps no title name and no threshold of its own', () => {
    const screen = readFileSync(join(__dirname, '..', 'src', 'lib', 'ui', 'WeaponMastery.svelte'), 'utf8');
    expect(screen).not.toMatch(/10,?000|50,?000|1,000|Bogatyr|Volkhv/);
  });
});
