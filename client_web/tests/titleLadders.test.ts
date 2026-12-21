import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { foldLadders, romanValue } from '../src/lib/ui/titleLadders';

const t = (Name: string) => ({ Slug: Name, Name });

describe('title ladders', () => {
  it('reads one to ten', () => {
    expect(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'].map(romanValue)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('keeps the highest rung, the worn one and everything without a rank', () => {
    const all = ['Bane I', 'Bane IV', 'Bane IX', 'Alone', 'Other II', 'Other III'].map(t);
    expect(foldLadders(all, null).map((x) => x.Name)).toEqual(['Bane IX', 'Alone', 'Other III']);
    expect(foldLadders(all, 'Bane I').map((x) => x.Name)).toEqual(['Bane I', 'Bane IX', 'Alone', 'Other III']);
  });
});

describe('a title is read whole', () => {
  it('the chip has no way to cut its name', () => {
    const chip = readFileSync(join(__dirname, '..', 'src', 'lib', 'ui', 'TitleChip.svelte'), 'utf8');
    expect(chip).not.toMatch(/text-overflow/);
    expect(chip).toMatch(/flex: none/);
  });
});
