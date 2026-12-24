import { describe, expect, it } from 'vitest';
import type { HallMember } from '../src/lib/net/rest';
import { bestAt, goalVerdict, purposeFrom, whereIs, workVerdicts } from '../src/lib/ui/bloodWork';

const person = (id: string, fight: number, gather: number, over: Partial<HallMember> = {}) =>
  ({
    CharacterId: id, Name: id, AgePhase: 1, PlayableSlot: -1, IsAway: false,
    AptitudeStrength: 1, AptitudeSkill: 1, AptitudeEndurance: 1, AptitudeFortune: 1,
    Fight: { Score: fight, Line: `+${fight}% damage` }, Gather: { Score: gather, Line: `+${gather}% gathering speed` }, ...over,
  }) as HallMember;

const una = person('una', 50, 10, { PlayableSlot: 0 });
const bran = person('bran', 20, 30);

describe('who is best at a work', () => {
  it('is a different person for each work', () => {
    expect(bestAt([una, bran], 'fight')?.Name).toBe('una');
    expect(bestAt([una, bran], 'gather')?.Name).toBe('bran');
  });

  it('leaves out children, and prefers whoever already plays on a tie', () => {
    expect(bestAt([una, person('kid', 99, 99, { AgePhase: 0 })], 'fight')?.Name).toBe('una');
    expect(bestAt([person('idle', 50, 0), una], 'fight')?.Name).toBe('una');
    expect(bestAt([bran, person('strong', 20, 30, { AptitudeFortune: 9 })], 'gather')?.Name).toBe('strong');
    expect(bestAt([person('kid', 9, 9, { AgePhase: 0 })], 'fight')).toBeNull();
  });
});

describe('what a newborn is good for', () => {
  it('is compared with the best of the others, work by work', () => {
    const kid = person('kid', 40, 31, { AgePhase: 0 });
    const [fight, gather] = workVerdicts(kid, [una, bran, kid]);
    expect(fight).toMatchObject({ who: 'fighter', best: false, rivalLine: '+50% damage' });
    expect(gather).toMatchObject({ who: 'gatherer', best: true, rivalLine: '+30% gathering speed' });
  });

  it('does not call an equal the best, and says nothing without the server figures', () => {
    expect(workVerdicts(person('kid', 50, 0), [una])[0]).toMatchObject({ best: false, equal: true });
    expect(workVerdicts({ ...una, Fight: undefined, Gather: undefined }, [bran])).toEqual([]);
  });
});

describe('the wanted trait at a birth', () => {
  it('says whether it came through, also for a trait past bit 31', () => {
    expect(goalVerdict(2 ** 5 + 2 ** 40, 40, 'Iron Blood')).toEqual({ passed: true, text: 'Carries Iron Blood, your blood goal.' });
    expect(goalVerdict(2 ** 5, 40, 'Iron Blood')).toEqual({ passed: false, text: 'Iron Blood did not pass on this time.' });
  });
});

describe('the remembered purpose', () => {
  it('needs a goal to be a trait, and ignores what it does not know', () => {
    expect(purposeFrom('trait', 5)).toBe('trait');
    expect(purposeFrom('trait', null)).toBe('blood');
    expect(purposeFrom('gather', null)).toBe('gather');
    expect(purposeFrom('nonsense', 5)).toBe('blood');
  });

  it('says where somebody is, and a slot not open yet is the bench', () => {
    expect(whereIs(una, 1)).toBe('in slot 1');
    expect(whereIs({ ...una, PlayableSlot: 2 }, 1)).toBe('on the bench');
    expect(whereIs({ ...bran, IsAway: true }, 1)).toBe('on an expedition');
  });
});
