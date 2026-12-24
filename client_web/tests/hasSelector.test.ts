import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Modul: `:has(> .panel) > *` made the browser restyle the whole page for every
// node added anywhere - 45% of the main thread while the Chest scrolled
// (2026-12-24). Nothing looks wrong when it comes back, so this looks for it.
const SRC = join(__dirname, '..', 'src');
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(css|svelte)$/.test(f));
const ENDS_IN_ANYTHING = /:has\((?:[^()]|\([^()]*\))*\)\s*[>~+ ]\s*\*\s*[,{]/;

describe('selectors after :has()', () => {
  it('never end in a bare *', () => {
    expect(ENDS_IN_ANYTHING.test(':has(> .panel) > * {')).toBe(true);
    const found = files.filter((f) => ENDS_IN_ANYTHING.test(readFileSync(join(SRC, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')));
    expect(found).toEqual([]);
  });
});
