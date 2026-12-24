import { describe, expect, it } from 'vitest';
import type { BreedingCandidate, ExpeditionBoard, HallMember } from '../src/lib/net/rest';
import { betterThanPlayed, familyStep, minutesLabel, nextReturnEpoch, nobodyToSend, slotsToMoveTo } from '../src/lib/ui/familyNext';
import type { Worker } from '../src/lib/ui/workers';
import { hallBadge } from '../src/lib/ui/hallSections';

const member = (id: string, points: number, over: Partial<HallMember> = {}) =>
  ({
    CharacterId: id, Name: id, RaceId: 1, IsFemale: false, AgePhase: 1, PlayableSlot: -1, IsAway: false,
    IsKept: false, WouldCarry: true, IsMainCharacter: false,
    AptitudeStrength: points, AptitudeSkill: 0, AptitudeEndurance: 0, AptitudeFortune: 0,
    Fight: { Score: points, Line: `+${points}% damage` }, Gather: { Score: 0, Line: '+0% gathering speed' }, ...over,
  }) as HallMember;
const adult = (name: string, restEnds = 0, AgePhase = 1) =>
  ({ CharacterId: name, Name: name, AgePhase, BreedingCooldownEndEpoch: restEnds, LocusRaceDominant: 1, IsFemale: false }) as BreedingCandidate;
const board = (...returns: number[]) => ({ Active: returns.map((ReturnsAtEpoch) => ({ ReturnsAtEpoch })) }) as unknown as ExpeditionBoard;

const hero = member('hero', 16, { PlayableSlot: 0 });
const [WOLF, WOOD, FISH, CRAFT] = [2, 1001, 3001, 5001];
/** Slot 1, 2, 3 at these activities; 0 is idle. */
const jobs = (...activity: number[]) => activity.map((a, i) => ({ slot: i + 1, id: `s${i}`, raceId: 1, activity: a, halt: 0 })) as Worker[];
const fighting = jobs(WOLF);

describe('the lit step on Breeding', () => {
  it('is the Grounds before there are any, then marrying', () => {
    expect(familyStep(0, [hero], fighting, [adult('hero')], 0).kind).toBe('build');
    expect(familyStep(1, [hero], fighting, [adult('hero')], 0).kind).toBe('marry');
  });

  it('is fielding, once somebody grown beats slot 1 by the gap', () => {
    expect(familyStep(1, [hero, member('kid', 22)], fighting, [adult('hero')], 0)).toMatchObject({ kind: 'field', best: { Name: 'kid' } });
    expect(familyStep(1, [hero, member('kid', 21)], fighting, [adult('hero')], 0).kind).toBe('marry');
  });

  it('never points at a child or at somebody away', () => {
    expect(betterThanPlayed([hero, member('kid', 60, { AgePhase: 0 })], fighting)).toBeNull();
    expect(betterThanPlayed([hero, member('far', 60, { IsAway: true }), member('near', 30)], fighting)?.best.Name).toBe('near');
  });

  it('names who is free first while every adult rests, and ignores children', () => {
    const roster = [adult('late', 6000), adult('soon', 121), adult('kid', 0, 0)];
    expect(familyStep(1, [hero], fighting, roster, 0)).toEqual({ kind: 'rest', name: 'soon', minutes: 3 });
    expect(familyStep(1, [hero], fighting, [...roster, adult('free')], 0).kind).toBe('marry');
    expect(minutesLabel(42)).toBe('42 min');
    expect(minutesLabel(185)).toBe('3 h 5 min');
  });
});

describe('who should stand in slot 1', () => {
  const picker = member('picker', 0, { Gather: { Score: 30, Line: '+30% gathering speed' } });
  const brute = member('brute', 40);
  const all = [hero, picker, brute];
  const pick = (members: HallMember[], ...activity: number[]) => betterThanPlayed(members, jobs(...activity))?.best.Name ?? null;

  it('follows the work slot 1 is doing, not the total', () => {
    expect(pick(all, WOLF)).toBe('brute');
    expect(pick(all, WOOD)).toBe('picker');
    expect(betterThanPlayed(all, jobs(WOOD))).toMatchObject({ who: 'gatherer', bestLine: '+30% gathering speed', playingLine: '+0% gathering speed' });
    expect(pick([hero, picker], WOLF)).toBeNull();
  });

  it('does not change its mind while a fighter is out fishing for food', () => {
    expect(pick(all, FISH)).toBe('brute');
    expect(pick(all, 9999)).toBe('brute');
  });

  it('takes an idle or crafting slot 1 for the fighter, unless another slot fights', () => {
    expect(pick(all, 0)).toBe('brute');
    expect(pick(all, CRAFT)).toBe('brute');
    expect(pick(all, 0, WOLF)).toBeNull();
    expect(pick(all, 0, FISH)).toBeNull();
  });

  it('leaves alone whoever does the same work in another slot, and waits for the live state', () => {
    const second = [hero, { ...picker, PlayableSlot: 1 }, brute];
    expect(pick(second, WOOD, 2001)).toBeNull();
    expect(pick(second, WOOD, CRAFT)).toBe('picker');
    expect(betterThanPlayed(all, [])).toBeNull();
  });
});

describe('moving somebody who already stands in a slot', () => {
  it('offers every open slot but their own', () => {
    expect(slotsToMoveTo({ PlayableSlot: 2 }, 1)).toEqual([0]);
    expect(slotsToMoveTo({ PlayableSlot: 0 }, 3)).toEqual([1, 2]);
    expect(slotsToMoveTo({ PlayableSlot: 0 }, 1)).toEqual([]);
    expect(slotsToMoveTo({ PlayableSlot: -1 }, 2)).toEqual([0, 1]);
  });

  it('does not call a slot the Town Hall has not opened "In slot 3"', () => {
    expect(hallBadge(member('kid', 9, { PlayableSlot: 2 }), 1)).toEqual({ kind: 'bench', text: 'Slot 3 not open yet' });
    expect(hallBadge(member('kid', 9, { PlayableSlot: 2 }), 3).text).toBe('In slot 3');
  });
});

describe('why nobody can go on an expedition', () => {
  const two = [hero, member('wife', 16, { PlayableSlot: 1 })];
  it('tells an empty bench from a growing child and from a bench that is out', () => {
    expect(nobodyToSend(board(), two).kind).toBe('no-bench');
    expect(nobodyToSend(board(), [...two, member('first', 9, { PlayableSlot: 2, AgePhase: 0 })]).kind).toBe('no-bench');
    expect(nobodyToSend(board(), [...two, member('kid', 9, { AgePhase: 0 })])).toEqual({ kind: 'growing', names: ['kid'] });
    expect(nobodyToSend(board(50), [...two, member('far', 9, { IsAway: true })]).kind).toBe('away');
  });
  it('claims nothing it does not know', () => {
    expect(nobodyToSend(board(), undefined).kind).toBe('unknown');
    expect(nobodyToSend(board(), [...two, member('sold', 9)]).kind).toBe('unknown');
  });
  it('finds the next return still ahead', () => {
    expect(nextReturnEpoch(board(10, 300, 200), 100)).toBe(200);
    expect(nextReturnEpoch(board(10), 100)).toBeNull();
  });
});
