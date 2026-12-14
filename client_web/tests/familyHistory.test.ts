import { describe, expect, it } from 'vitest';
import type { FamilyChronicleRow } from '../src/lib/net/rest';
import { birthDetail, chronicleLine, deedAttribution, groupByLife } from '../src/lib/ui/familyHistory';
import { historyLine } from '../src/lib/ui/household';

const row = (over: Partial<FamilyChronicleRow>): FamilyChronicleRow => ({ Id: 1, Kind: 'birth', At: 0, IsBackfill: false, ...over });

describe('F4 family history wording', () => {
  it('names both parents of a birth, and the child by sex', () => {
    expect(chronicleLine(row({ Name: 'Úna', IsFemale: true, Origin: 3, FatherName: 'Áed', MotherName: 'Brigid' })))
      .toBe('Úna was born, daughter of Áed and Brigid.');
    expect(chronicleLine(row({ Name: 'Conn', IsFemale: false, Origin: 3, FatherName: 'Áed' }))).toBe('Conn was born, son of Áed.');
  });

  it('names the Inn newcomer by race, since it has no name', () => {
    expect(chronicleLine(row({ Name: 'Mira', IsFemale: true, Origin: 4, FatherName: 'Áed', NewcomerRaceId: 2 })))
      .toBe('Mira was born, daughter of Áed and a fairy newcomer from the Inn.');
  });

  it('tells the founder, a race grant and a backfilled member apart', () => {
    expect(chronicleLine(row({ Name: 'Áed', Origin: 1 }))).toBe('Áed founded the family.');
    expect(chronicleLine(row({ Name: 'Sylva', Origin: 2, RaceId: 4 }))).toBe('Sylva joined the family, bringing the Leshy blood.');
    expect(chronicleLine(row({ Name: 'Old One', IsBackfill: true, Origin: 0 }))).toBe('Old One was already in the family when the chronicle began.');
  });

  it('says a culled member left the Hall, by name', () => {
    expect(chronicleLine(row({ Kind: 'departure', Name: 'Conn' }))).toBe('Conn left the Hall at the rebirth.');
    expect(chronicleLine(row({ Kind: 'departure' }))).toBe('A member no longer recorded left the Hall at the rebirth.');
  });

  it('words heads, heirs and handovers exactly as the Household tab does', () => {
    for (const r of [
      row({ Kind: 'head', Name: 'Úna', Value: 2, Life: 2 }),
      row({ Kind: 'heir', Name: 'Conn', Value: 3, Life: 2 }),
      row({ Kind: 'handover', Name: 'Áed', Value: 60, Life: 1, CharacterId: 'x' }),
    ]) {
      expect(chronicleLine(r)).toBe(historyLine({ Kind: r.Kind as 'head' | 'heir' | 'handover', Life: r.Life, At: r.At, CharacterId: r.CharacterId, Name: r.Name, Value: r.Value }));
    }
    expect(chronicleLine(row({ Kind: 'handover', Name: 'Áed', Value: 60, Life: 1, CharacterId: 'x' }))).toBe('Life 1 ended at level 60. Áed led it.');
  });

  it('details a birth with race and generation only', () => {
    expect(birthDetail(row({ RaceId: 1, Generation: 3 }))).toBe('Human · generation 3');
    expect(birthDetail(row({ Kind: 'departure', RaceId: 1 }))).toBe('');
  });

  it('groups consecutive rows by life, marks this life, and puts the backfill under its own heading', () => {
    const groups = groupByLife(
      [row({ Id: 9, Life: 3 }), row({ Id: 8, Life: 2 }), row({ Id: 7, Life: 2 }), row({ Id: 1, IsBackfill: true })],
      3,
    );
    expect(groups.map((g) => [g.heading, g.rows.length])).toEqual([
      ['Life 3 (current life)', 1],
      ['Life 2', 2],
      ['Before the chronicle began', 1],
    ]);
  });
});

describe('F5 deeds wording', () => {
  // U3 (owner decision 2026-12-14): the sentence is the event; who is credited
  // and who led the family are said apart, and nobody is named as the doer.
  it('states a Great Works stage as an event, with no name in it', () => {
    expect(chronicleLine(row({ Kind: 'greatwork', Name: 'Áed', WorkName: 'Willow Hearth', WorkStage: 2, WorkStageName: 'Pillars' })))
      .toBe("Willow Hearth's second stage, the Pillars, was completed.");
  });

  it('names the new blood and the boss that brought it, not the Head', () => {
    expect(chronicleLine(row({ Kind: 'newblood', Name: 'Úna', BloodRaceId: 3, BloodBossName: 'Bone Warden' })))
      .toBe('Draugr blood came to the valley, after the first Bone Warden fell.');
    expect(chronicleLine(row({ Kind: 'newblood', BloodRaceId: 3 }))).toBe('Draugr blood came to the valley.');
  });
});

describe('U3 deed attribution', () => {
  it('credits the whole family and dates the deed by who led it', () => {
    expect(deedAttribution(row({ Kind: 'greatwork', Name: 'Mira', WorkName: 'Willow Hearth', WorkStage: 1 })))
      .toBe('Credited to the whole family · recorded while Mira led the family');
    expect(deedAttribution(row({ Kind: 'newblood', Name: 'Mira', BloodRaceId: 3 })))
      .toBe('Credited to the whole family · recorded while Mira led the family');
  });

  it('never invents a leader the row does not carry', () => {
    expect(deedAttribution(row({ Kind: 'greatwork', WorkName: 'Willow Hearth', WorkStage: 1 }))).toBe('Credited to the whole family');
  });

  it('is only for deeds', () => {
    for (const kind of ['birth', 'departure', 'head', 'heir', 'handover'] as const) {
      expect(deedAttribution(row({ Kind: kind, Name: 'Mira' }))).toBeNull();
    }
  });

  it('never names the leader as the one who did it', () => {
    for (const kind of ['greatwork', 'newblood'] as const) {
      const r = row({ Kind: kind, Name: 'Mira', WorkName: 'Willow Hearth', WorkStage: 1, BloodRaceId: 3 });
      const all = `${chronicleLine(r)} ${deedAttribution(r)}`;
      expect(all).not.toMatch(/Mira (built|raised|brought|did|completed)/);
      expect(all).not.toMatch(/by Mira/);
    }
  });
});

describe('U2: "life" is the rebirth cycle only', () => {
  it('no chronicle sentence uses "the life of" a person', () => {
    const kinds: FamilyChronicleRow['Kind'][] = ['birth', 'departure', 'greatwork', 'newblood', 'head', 'heir', 'handover'];
    for (const kind of kinds) {
      const line = chronicleLine(row({ Kind: kind, Name: 'Mira', WorkName: 'Willow Hearth', WorkStage: 1, BloodRaceId: 3, Value: 1, Life: 2, CharacterId: 'x' }));
      expect(line).not.toMatch(/life of/i);
      expect(line).not.toMatch(/Mira (built|raised|brought|did)/);
    }
  });
});
