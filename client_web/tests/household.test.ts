import { describe, expect, it } from 'vitest';
import { ageLabel, currentLifeLabel, handoverLine, historyLine, kinshipLabel, refusalText, SIGNED_DEEDS_EXPLAINED } from '../src/lib/ui/household';
import type { Kinship } from '../src/lib/net/rest';

function k(up: number, down: number, extra: Partial<Kinship> = {}): Kinship {
  return { Related: true, Up: up, Down: down, Half: false, CoParents: false, ...extra };
}

describe('kinshipLabel', () => {
  it('names direct descendants and ancestors by sex', () => {
    expect(kinshipLabel(k(0, 1), true)).toBe('daughter of the Head');
    expect(kinshipLabel(k(0, 2), false)).toBe('grandson of the Head');
    expect(kinshipLabel(k(0, 4), true)).toBe('great-great-granddaughter of the Head');
    expect(kinshipLabel(k(1, 0), false)).toBe('father of the Head');
    expect(kinshipLabel(k(3, 0), true)).toBe('great-grandmother of the Head');
  });

  it('names siblings, half-siblings, nieces and aunts', () => {
    expect(kinshipLabel(k(1, 1), true)).toBe('sister of the Head');
    expect(kinshipLabel(k(1, 1, { Half: true }), false)).toBe('half-brother of the Head');
    expect(kinshipLabel(k(1, 2), true)).toBe('niece of the Head');
    expect(kinshipLabel(k(1, 3), false)).toBe('great-nephew of the Head');
    expect(kinshipLabel(k(2, 1), true)).toBe('aunt of the Head');
  });

  it('names cousins with their degree and removal', () => {
    expect(kinshipLabel(k(2, 2), false)).toBe('first cousin of the Head');
    expect(kinshipLabel(k(3, 3, { Half: true }), true)).toBe('half-second cousin of the Head');
    expect(kinshipLabel(k(2, 3), true)).toBe('first cousin, once removed, of the Head');
  });

  it('says what the chronicle cannot see, and co-parents', () => {
    expect(kinshipLabel(undefined, true)).toBe('not in the chronicle');
    expect(kinshipLabel({ Related: false, Up: 0, Down: 0, Half: false, CoParents: false }, true)).toBe('no recorded blood relation to the Head');
    expect(kinshipLabel({ Related: false, Up: 0, Down: 0, Half: false, CoParents: true }, true)).toBe('parent of a child with the Head');
    expect(kinshipLabel(k(1, 1, { CoParents: true }), true)).toBe('sister of the Head, and parent of a child with the Head');
  });
});

describe('household wording', () => {
  it('words every refusal code the server sends', () => {
    for (const code of ['not-found', 'child', 'race-locked', 'is-head', 'already-head', 'already-heir'] as const) {
      expect(refusalText(code)).not.toBe('');
    }
    expect(refusalText(undefined)).toBe('');
  });

  it('reads the history rows', () => {
    expect(historyLine({ Kind: 'head', At: 0, Name: 'Aed', Value: 1 })).toBe('Aed was named the Head.');
    expect(historyLine({ Kind: 'head', At: 0, Name: 'Aed', Value: 2 })).toBe('Aed became the Head at the handover.');
    expect(historyLine({ Kind: 'heir', At: 0, Name: 'Fand', Value: 3 })).toBe('Fand was set aside as the heir at the handover: they no longer qualified.');
    expect(historyLine({ Kind: 'heir', At: 0, Name: 'Fand', Value: 5 })).toBe('Fand was set aside as the heir.');
    expect(historyLine({ Kind: 'handover', At: 0, Life: 2, Name: 'Aed', CharacterId: 'x', Value: 61 })).toBe('Life 2 ended at level 61. Aed led it.');
    expect(historyLine({ Kind: 'handover', At: 0, Life: 1, Value: 50 })).toBe('Life 1 ended at level 50.');
  });

  it('says what the handover will do', () => {
    expect(handoverLine('Aed', undefined, undefined)).toContain('Aed stays the Head');
    expect(handoverLine('Aed', 'Fand', undefined)).toContain('Fand becomes the Head');
    expect(handoverLine('Aed', 'Fand', 'race-locked')).toContain('Aed stays the Head');
  });

  it('prints an age as phase and hours', () => {
    expect(ageLabel(2, 52.4)).toBe('Veteran, 52 h');
    expect(ageLabel(1, 3.25)).toBe('Adult, 3.3 h');
  });
});

// U1: one phrase names the cycle, and it always shows both numbers, because
// the life in progress is the rebirths completed plus one (FamilyChronicle.LifeOf).
describe('currentLifeLabel', () => {
  it('pairs the current life with the rebirths completed', () => {
    expect(currentLifeLabel(0)).toBe('Current life 1 · no rebirths completed yet');
    expect(currentLifeLabel(1)).toBe('Current life 2 · 1 rebirth completed');
    expect(currentLifeLabel(2)).toBe('Current life 3 · 2 rebirths completed');
  });

  it('never shows a life number that disagrees with the rebirth count', () => {
    for (let n = 0; n <= 25; n++) {
      const m = /^Current life (\d+) · (?:no rebirths completed yet|(\d+) rebirths? completed)$/.exec(currentLifeLabel(n));
      expect(m).not.toBeNull();
      expect(Number(m![1])).toBe(n + 1);
      expect(Number(m![2] ?? 0)).toBe(n);
    }
  });
});

// U3: the explanation says the deed is the family's and dates it by the leader.
describe('SIGNED_DEEDS_EXPLAINED', () => {
  it('says what a signed deed is and what it is not', () => {
    expect(SIGNED_DEEDS_EXPLAINED).toMatch(/credited to the whole family/);
    expect(SIGNED_DEEDS_EXPLAINED).toMatch(/whoever led the family at the time/);
    expect(SIGNED_DEEDS_EXPLAINED).toMatch(/does not say they did it/);
    expect(SIGNED_DEEDS_EXPLAINED).toMatch(/Who actually did it is not recorded/);
    expect(SIGNED_DEEDS_EXPLAINED).toMatch(/no bonus/);
  });
});
