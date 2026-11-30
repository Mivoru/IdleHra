// Task 138 (owner decision D4, 2026-11-29): the rarity ramp must be
// distinguishable by colour alone, and must not borrow a meaning another
// colour already carries.
//
// The 2026-11-29 audit measured the old dark ramp at a CIEDE2000 distance of
// 6.9 between Epic and Legendary, Ancient 3.5 from the danger red and Demonic
// IDENTICAL to currency gold (#e8c13a). Nothing stopped a later edit from
// putting any of that back, so the bounds are a test. They are a floor for
// finding collisions, not a proof of legibility - the frame channel
// (.rarity-band-*) carries the rest, and colour-blind players depend on it.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isPrism, rarityBand, shouldGlow } from '../src/lib/ui/rarity';
import { contrastRatio, distance, hexToRgb, simulateCvd, deltaE2000, rgbToLab } from './colorScience';

const css = readFileSync(join(__dirname, '..', 'src', 'app.css'), 'utf8');

/** The declarations of the first rule whose selector is exactly `selector`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no "${selector} {" block in app.css - the test needs updating, not deleting`);
  const body = css.slice(start, css.indexOf('}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)) out[m[1]] = m[2];
  return out;
}

const dark = block(':root');
const light = { ...dark, ...block(":root:where([data-scheme='light'])") };

const NAMES = ['Normal', 'Common', 'Uncommon', 'Rare', 'Ultra Rare', 'Epic', 'Legendary', 'Mythic', 'Relic', 'Ancient', 'Divine', 'Demonic', 'Godly', 'Transcendent'];
const SEMANTIC = ['--danger', '--gold', '--good', '--warn', '--diamond'];

for (const [scheme, tokens] of [['dark', dark], ['light', light]] as const) {
  const ramp = NAMES.map((_, i) => tokens[`--rarity-${i + 1}`]);

  describe(`${scheme} rarity ramp`, () => {
    it('defines all 14 tiers as hex colours', () => {
      ramp.forEach((hex, i) => expect(hex, `--rarity-${i + 1}`).toMatch(/^#[0-9a-fA-F]{6}$/));
    });

    it('neighbouring tiers are at least 18 apart (CIEDE2000)', () => {
      for (let i = 0; i < 13; i++) {
        expect(distance(ramp[i], ramp[i + 1]), `${NAMES[i]} / ${NAMES[i + 1]}`).toBeGreaterThanOrEqual(18);
      }
    });

    it('no two tiers are closer than 12', () => {
      for (let i = 0; i < 14; i++) {
        for (let j = i + 1; j < 14; j++) {
          expect(distance(ramp[i], ramp[j]), `${NAMES[i]} / ${NAMES[j]}`).toBeGreaterThanOrEqual(12);
        }
      }
    });

    it('no tier is mistaken for a state or a currency (>= 12)', () => {
      for (let i = 0; i < 14; i++) {
        for (const token of SEMANTIC) {
          expect(distance(ramp[i], tokens[token]), `${NAMES[i]} vs ${token}`).toBeGreaterThanOrEqual(12);
        }
      }
    });

    it('every tier reads as text on a panel (>= 4.5:1)', () => {
      const panel = hexToRgb(tokens['--bg-panel']);
      ramp.forEach((hex, i) => {
        expect(contrastRatio(hexToRgb(hex), panel), NAMES[i]).toBeGreaterThanOrEqual(4.5);
      });
    });

    it('neighbours stay apart for deuteranopia (>= 8)', () => {
      const sim = ramp.map((hex) => rgbToLab(simulateCvd(hexToRgb(hex), 'deutan')));
      for (let i = 0; i < 13; i++) {
        expect(deltaE2000(sim[i], sim[i + 1]), `${NAMES[i]} / ${NAMES[i + 1]}`).toBeGreaterThanOrEqual(8);
      }
    });
  });
}


describe('rarity frame bands (the second channel)', () => {
  it('grow with the tier and never shrink', () => {
    let last = 0;
    for (let tier = 1; tier <= 14; tier++) {
      const band = rarityBand(tier);
      expect(band).toBeGreaterThanOrEqual(last);
      last = band;
    }
    expect(rarityBand(0)).toBe(0);
    expect(rarityBand(15)).toBe(0);
  });

  it('light up exactly where shouldGlow does', () => {
    for (let tier = 1; tier <= 14; tier++) expect(rarityBand(tier) >= 4).toBe(shouldGlow(tier));
  });

  it('every band has a class in app.css', () => {
    for (let band = 1; band <= 5; band++) expect(css).toContain(`.rarity-band-${band}`);
  });
});

// Task 138 D3: cosmetics and chests name four item tiers, so they wear those
// tiers' colours. The chest-opening stage is always dark and writes the dark
// values out by hand - this keeps that copy equal to the ramp.
describe('cosmetic rarity words use the item tiers of the same name', () => {
  const WORD_TIER: Record<string, number> = { common: 2, rare: 4, epic: 6, legendary: 7 };

  it('app.css aliases each word to its tier', () => {
    for (const [word, tier] of Object.entries(WORD_TIER)) {
      expect(css).toContain(`--rarity-${word}: var(--rarity-${tier});`);
    }
  });

  it('the chest-opening stage copies the dark ramp exactly', () => {
    const stage = readFileSync(join(__dirname, '..', 'src', 'lib', 'ui', 'ChestOpening.svelte'), 'utf8');
    for (const [word, tier] of Object.entries(WORD_TIER)) {
      const m = stage.match(new RegExp(`\.${word} \{ --c: (#[0-9a-fA-F]{6}); \}`));
      expect(m?.[1]?.toLowerCase(), `.${word}`).toBe(dark[`--rarity-${tier}`].toLowerCase());
    }
  });
});

describe('the prism', () => {
  it('is Transcendent alone - the rarest tier, and no other', () => {
    expect([...Array(16).keys()].filter(isPrism)).toEqual([14]);
  });
});
