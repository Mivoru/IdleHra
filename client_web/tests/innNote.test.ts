import { describe, expect, it } from 'vitest';
import { innNote } from '../src/lib/ui/innNote';
import type { InnEffect } from '../src/lib/net/rest';

const at = (over: Partial<InnEffect>): InnEffect => ({
  Level: 5, IntervalSeconds: 38 * 3600, PopulationCap: 11, AptitudeMin: 2, AptitudeMax: 9, TraitPercent: 35, LegendaryTraits: false, ...over,
});

describe('innNote', () => {
  it('names the present and every change of the next level', () => {
    const note = innNote(at({}), at({ Level: 6, IntervalSeconds: 36 * 3600, PopulationCap: 12, AptitudeMax: 11, TraitPercent: 38, LegendaryTraits: true }));
    expect(note).toBe(
      'Now one arrives every 38 h, room for 11, aptitudes 2-9, 35% of them bring a trait. ' +
      'Level 6: one every 36 h, room for 12, aptitudes 2-11, 38% of them bring a trait, Legendary traits can appear.',
    );
  });

  it('leaves out what the next level does not change', () => {
    const late = { IntervalSeconds: 24 * 3600, PopulationCap: 16, AptitudeMax: 20, TraitPercent: 50, LegendaryTraits: true };
    const note = innNote(at({ ...late, Level: 13, AptitudeMin: 3 }), at({ ...late, Level: 14, AptitudeMin: 4 }));
    expect(note.split('Level 14: ')[1]).toBe('aptitudes 4-20.');
  });

  it('speaks only of level 1 before the Inn stands, and only of now at the top', () => {
    expect(innNote(at({ Level: 0 }), at({ Level: 1 }))).toMatch(/^At level 1: /);
    expect(innNote(at({ Level: 20 }), null)).not.toMatch(/Level 21|null/);
  });

  it('is silent with an older server', () => {
    expect(innNote(undefined, undefined)).toBe('');
  });
});
