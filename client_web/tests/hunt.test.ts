import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { huntMonster, huntNotice, huntPlace, huntReason, huntTieNote, recommendHunt, takeHuntRequest, type HuntablePiece } from '../src/lib/ui/hunt';
import { requestScreen, screenRequest } from '../src/lib/stores/navigation';

// Five regions of five, as the content registry lists them. The ids are not
// 91-115 on purpose: huntPlace must read the registry's lists, not do sums.
const regions = [1, 2, 3, 4, 5].map((r) => [1, 2, 3, 4, 5].map((m) => ({ Id: r * 100 + m })));

describe('huntPlace', () => {
  it('finds a monster in an opened region', () => {
    expect(huntPlace(regions, 203, 2)).toEqual({ kind: 'open', region: 2 });
    expect(huntPlace(regions, 101, 1)).toEqual({ kind: 'open', region: 1 });
  });

  it('calls the next region locked: Combat lists it, Fight is disabled', () => {
    expect(huntPlace(regions, 305, 2)).toEqual({ kind: 'locked', region: 3 });
  });

  it('calls regions further on unlisted: Combat does not show them', () => {
    expect(huntPlace(regions, 402, 2)).toEqual({ kind: 'unlisted', region: 4 });
    expect(huntPlace(regions, 501, 1)).toEqual({ kind: 'unlisted', region: 5 });
  });

  it('does not guess for an id the map does not hold', () => {
    expect(huntPlace(regions, 999, 5)).toEqual({ kind: 'unknown' });
    expect(huntPlace(regions, 0, 5)).toEqual({ kind: 'unknown' });
    expect(huntPlace(regions, -3, 5)).toEqual({ kind: 'unknown' });
    expect(huntPlace(regions, Number.NaN, 5)).toEqual({ kind: 'unknown' });
    expect(huntPlace([], 101, 5)).toEqual({ kind: 'unknown' });
  });
});

describe('huntNotice', () => {
  it('says nothing when the card can simply be shown', () => {
    expect(huntNotice({ kind: 'open', region: 2 }, 'Wolf', 2)).toBeNull();
  });

  it('names where the monster lives and what opens it', () => {
    const locked = huntNotice({ kind: 'locked', region: 3 }, 'Ghoul', 2);
    expect(locked).toMatch(/^Ghoul lives in .+, which opens when the .+ boss falls\.$/);
    const unlisted = huntNotice({ kind: 'unlisted', region: 5 }, 'Wraith', 2);
    expect(unlisted).toMatch(/^Wraith lives in .+, still locked\. Beat the .+ boss first\.$/);
    expect(huntNotice({ kind: 'unknown' }, 'Monster #999', 5)).toBe('Monster #999 is not on the Combat map.');
  });
});

describe('the hunt request', () => {
  it('opens Combat with the monster and the planner set to return to', () => {
    huntMonster(203, 7);
    const request = get(screenRequest);
    expect(request).toMatchObject({ screen: 'combat', focusMonsterId: 203, returnToSet: 7 });
  });

  it('is taken once, so a later visit to Combat is not pulled back to the card', () => {
    huntMonster(204, 3);
    const request = get(screenRequest);
    expect(takeHuntRequest(request)).toEqual({ monsterId: 204, returnToSet: 3 });
    expect(takeHuntRequest(request)).toBeNull();
  });

  it('takes a second hunt of the same monster, because each tap is a new request', () => {
    huntMonster(205, 3);
    expect(takeHuntRequest(get(screenRequest))).toEqual({ monsterId: 205, returnToSet: 3 });
    huntMonster(205, 3);
    expect(takeHuntRequest(get(screenRequest))).toEqual({ monsterId: 205, returnToSet: 3 });
  });

  it('ignores requests that are not a hunt', () => {
    requestScreen('combat');
    expect(takeHuntRequest(get(screenRequest))).toBeNull();
    requestScreen('gathering', { tab: 'Mining' });
    expect(takeHuntRequest(get(screenRequest))).toBeNull();
    expect(takeHuntRequest(null)).toBeNull();
  });
});

// ------------------------------------------------------------ Recommended Hunt
const piece = (base: string, state: string, monsterIds: number[]): HuntablePiece => ({ state, piece: { BaseItemId: base, MonsterIds: monsterIds } });
// A set shaped like the live catalogue: five pieces, all dropped by region 2's
// five monsters (201-205), each monster dropping two or three of them.
const shaped = (states: string[]) => [
  piece('helm', states[0], [201, 203, 205]),
  piece('chest', states[1], [202, 204]),
  piece('legs', states[2], [201, 203, 205]),
  piece('boots', states[3], [202, 204]),
  piece('gloves', states[4], [201, 203, 205]),
];

describe('recommendHunt', () => {
  it('has nothing to say without missing pieces: none planned, all worn, in the bag or on someone else', () => {
    expect(recommendHunt([], regions, 5)).toBeNull();
    expect(recommendHunt(shaped(['worn', 'worn', 'worn', 'worn', 'worn']), regions, 5)).toBeNull();
    expect(recommendHunt(shaped(['bag', 'elsewhere', 'worn', 'bag', 'elsewhere']), regions, 5)).toBeNull();
  });

  it('picks a monster for a single missing piece', () => {
    const pick = recommendHunt(shaped(['worn', 'missing', 'worn', 'worn', 'worn']), regions, 5)!;
    expect(pick.monsterId).toBe(202);
    expect(pick.pieces).toEqual(['chest']);
    expect(pick.toFind).toBe(1);
    expect(huntReason(pick)).toBe('can drop the missing piece');
  });

  it('prefers the monster that drops the most distinct missing pieces', () => {
    // helm + legs + chest missing: 201/203/205 drop two, 202/204 one.
    const pick = recommendHunt(shaped(['missing', 'missing', 'missing', 'worn', 'worn']), regions, 5)!;
    expect(pick.monsterId).toBe(201);
    expect(pick.pieces).toEqual(['helm', 'legs']);
    expect(huntReason(pick)).toBe('can drop 2 of 3 missing pieces');
  });

  it('a monster dropping three beats one dropping two', () => {
    const pieces = [piece('a', 'missing', [301, 302]), piece('b', 'missing', [302]), piece('c', 'missing', [302, 301])];
    const pick = recommendHunt(pieces, regions, 5)!;
    expect(pick.monsterId).toBe(302);
    expect(pick.tiedCount).toBe(1);
    expect(huntReason(pick)).toBe('can drop all 3 missing pieces');
    expect(huntTieNote(pick)).toBeNull();
  });

  it('breaks a tie by the Combat map order, and says how many tied', () => {
    const pick = recommendHunt(shaped(['missing', 'worn', 'missing', 'worn', 'missing']), regions, 5)!;
    expect(pick.monsterId).toBe(201);
    expect(pick.tiedCount).toBe(3);
    expect(huntTieNote(pick)).toBe('First on the Combat map of 3 that drop as many');
  });

  it('uses the card position on the map, not the id', () => {
    const map = [[{ Id: 9 }, { Id: 4 }, { Id: 7 }]];
    const pick = recommendHunt([piece('a', 'missing', [4, 7, 9])], map, 1)!;
    expect(pick.monsterId).toBe(9);
  });

  it('an earlier region wins a tie over a later one', () => {
    const pick = recommendHunt([piece('a', 'missing', [401, 105])], regions, 5)!;
    expect(pick.monsterId).toBe(105);
  });

  it('a malformed map listing one card twice still gives one stable answer', () => {
    // Two different ids never share a map position, so the last key (lower
    // id) is a guard for determinism, not a rule a player can meet.
    const map = [[{ Id: 8 }, { Id: 8 }, { Id: 3 }]];
    const a = recommendHunt([piece('a', 'missing', [8, 3])], map, 1)!;
    const b = recommendHunt([piece('a', 'missing', [3, 8])], map, 1)!;
    expect(a.monsterId).toBe(8);
    expect(b.monsterId).toBe(8);
  });

  it('counts a monster listed twice for one piece once, and a piece listed twice once', () => {
    const pick = recommendHunt([piece('a', 'missing', [101, 101]), piece('a', 'missing', [101]), piece('b', 'missing', [102])], regions, 5)!;
    expect(pick.monsterId).toBe(101);
    expect(pick.pieces).toEqual(['a']);
    expect(pick.toFind).toBe(2);
    expect(pick.tiedCount).toBe(2);
  });

  it('a piece no monster drops still counts as missing, but sends nobody hunting alone', () => {
    expect(recommendHunt([piece('a', 'missing', [])], regions, 5)).toBeNull();
    const pick = recommendHunt([piece('a', 'missing', []), piece('b', 'missing', [103])], regions, 5)!;
    expect(pick.monsterId).toBe(103);
    expect(huntReason(pick)).toBe('can drop 1 of 2 missing pieces');
  });

  it('leaves out monsters the Combat map does not hold, and bad ids', () => {
    expect(recommendHunt([piece('a', 'missing', [999, 0, -1, Number.NaN])], regions, 5)).toBeNull();
    const pick = recommendHunt([piece('a', 'missing', [999]), piece('b', 'missing', [999, 104])], regions, 5)!;
    expect(pick.monsterId).toBe(104);
  });

  it('says where the pick stands: open, the next region, or further on', () => {
    expect(recommendHunt([piece('a', 'missing', [203])], regions, 2)!.place).toEqual({ kind: 'open', region: 2 });
    expect(recommendHunt([piece('a', 'missing', [203])], regions, 1)!.place).toEqual({ kind: 'locked', region: 2 });
    expect(recommendHunt([piece('a', 'missing', [403])], regions, 1)!.place).toEqual({ kind: 'unlisted', region: 4 });
  });

  it('follows the plan as it changes: a piece found, a new goal, the set completed', () => {
    const before = recommendHunt(shaped(['missing', 'missing', 'missing', 'worn', 'worn']), regions, 5)!;
    expect(before.monsterId).toBe(201);
    // helm and legs found (worn): only the chest is left, which 201 does not drop.
    expect(recommendHunt(shaped(['worn', 'missing', 'worn', 'worn', 'worn']), regions, 5)!.monsterId).toBe(202);
    // Another goal: another set's pieces.
    expect(recommendHunt([piece('x', 'missing', [302, 304])], regions, 5)!.monsterId).toBe(302);
    expect(recommendHunt(shaped(['worn', 'worn', 'worn', 'worn', 'worn']), regions, 5)).toBeNull();
  });

  it('gives the same answer whatever order the data arrives in', () => {
    const base = shaped(['missing', 'missing', 'missing', 'missing', 'worn']);
    const expected = recommendHunt(base, regions, 5);
    const shuffles = [
      [...base].reverse(),
      base.map((p) => ({ ...p, piece: { ...p.piece, MonsterIds: [...p.piece.MonsterIds].reverse() } })),
      [base[2], base[0], base[4], base[1], base[3]],
    ];
    for (const s of shuffles) expect(recommendHunt(s, regions, 5)?.monsterId).toBe(expected?.monsterId);
    expect(recommendHunt(base, regions, 5)).toEqual(expected);
  });

  it('over every combination of missing pieces, picks a monster with the most of them, first on the map', () => {
    const bases = ['helm', 'chest', 'legs', 'boots', 'gloves'];
    for (let mask = 1; mask < 32; mask++) {
      const states = bases.map((_, i) => ((mask >> i) & 1 ? 'missing' : 'worn'));
      const pieces = shaped(states);
      const pick = recommendHunt(pieces, regions, 5)!;
      const counts = new Map<number, number>();
      for (const p of pieces) if (p.state === 'missing') for (const id of p.piece.MonsterIds) counts.set(id, (counts.get(id) ?? 0) + 1);
      const max = Math.max(...counts.values());
      const firstWithMax = [...counts.keys()].filter((id) => counts.get(id) === max).sort((a, b) => a - b)[0];
      expect(pick.pieces.length).toBe(max);
      expect(pick.monsterId).toBe(firstWithMax);
      expect(pick.tiedCount).toBe([...counts.values()].filter((v) => v === max).length);
    }
  });
});
