import { describe, expect, it } from 'vitest';
import type { OfflineReturn } from '../src/lib/net/rest';
import { returnLines } from '../src/lib/ui/returnLines';

const base: OfflineReturn = {
  Available: true,
  AwaySeconds: 3600,
  CapSeconds: 43200,
  LostSeconds: 0,
  BestTier: 0,
  BestBaseItemId: '',
  AgedUp: [],
  ExpeditionsReturned: [],
};

describe('returnLines (masterplan P1-3)', () => {
  it('says nothing when the server has no away window', () => {
    expect(returnLines(null)).toEqual({ best: null, household: [], lost: null });
    expect(returnLines({ ...base, Available: false, LostSeconds: 9000 })).toEqual({ best: null, household: [], lost: null });
  });

  it('says nothing extra for a short absence with no drop and no news', () => {
    expect(returnLines(base)).toEqual({ best: null, household: [], lost: null });
  });

  it('names the best find by rarity', () => {
    const lines = returnLines({ ...base, BestTier: 4, BestBaseItemId: 'eq_iron_sword_weapon_slot_base' });
    expect(lines.best).toMatch(/^Best find: \S+ /);
  });

  it('tells who grew up and who came home', () => {
    const lines = returnLines({
      ...base,
      AgedUp: [{ Name: 'Brigid', Phase: 1, Region: 0 }, { Name: 'Aed', Phase: 3, Region: 0 }],
      ExpeditionsReturned: [{ Name: 'Oisin', Phase: 0, Region: 2 }],
    });
    expect(lines.household).toEqual([
      'Brigid is now an adult.',
      'Aed is now an elder.',
      'Oisin is back from Whispering Woods - the haul waits on Expeditions.',
    ]);
  });

  it('reports the hours past the limit and where the limit grows', () => {
    const lines = returnLines({ ...base, AwaySeconds: 50400, LostSeconds: 7200 });
    expect(lines.lost).toBe(
      'You were away 2 h past the 12 h limit, and that time earned nothing. Vodnik mastery and the Great Works make the limit longer.',
    );
    expect(returnLines({ ...base, LostSeconds: 30 }).lost).toBeNull();
  });
});
