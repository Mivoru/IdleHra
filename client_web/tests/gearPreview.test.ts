import { describe, expect, it } from 'vitest';
import type { HuntingEstimate } from '../src/lib/net/rest';
import { previewLine } from '../src/lib/ui/gearPreview';

const base: HuntingEstimate = {
  MonsterId: 97,
  CanDamage: true,
  SecondsPerKill: 10,
  SecondsPerKillLow: 9,
  SecondsPerKillHigh: 11,
  XpPerHour: 1000,
  GoldPerHour: 100,
  SurvivesWithFood: true,
  SurvivesWithoutFood: false,
  KillsBeforeDeathWithoutFood: 3,
  FoodPerHour: 100,
  FirstWin: 'None',
};
const with_ = (over: Partial<HuntingEstimate>) => ({ ...base, ...over });

describe('previewLine', () => {
  it('says nothing changes when the difference is rounding', () => {
    expect(previewLine(base, with_({ SecondsPerKill: 10.05 }))).toEqual({ tone: 'same', text: 'no real difference' });
  });

  it('calls a faster fight better, and does not call it hungrier for killing more', () => {
    expect(previewLine(base, with_({ SecondsPerKill: 8, FoodPerHour: 125 }))).toEqual({ tone: 'better', text: '20% less time a kill' });
  });

  it('names both sides of a trade and takes no side', () => {
    const line = previewLine(base, with_({ SecondsPerKill: 8, FoodPerHour: 250 }));
    expect(line.tone).toBe('mixed');
    expect(line.text).toBe('20% less time a kill, 100% more food');
  });

  it('puts survival before speed', () => {
    const line = previewLine(base, with_({ SurvivesWithFood: false, FoodLastsSeconds: 0 }));
    expect(line).toEqual({ tone: 'worse', text: 'can die even with food' });
    expect(previewLine(base, with_({ SurvivesWithoutFood: true, FoodPerHour: 0 }))).toEqual({ tone: 'better', text: 'safe' });
  });

  it('says when the first win over a boss changes', () => {
    const boss = with_({ FirstWin: 'Unlikely' });
    expect(previewLine(boss, with_({ FirstWin: 'Likely' })).text).toBe('the first win becomes likely');
    expect(previewLine(with_({ FirstWin: 'Likely' }), boss).tone).toBe('worse');
  });

  it('handles a monster the character cannot hurt', () => {
    const none = with_({ CanDamage: false });
    expect(previewLine(none, base).tone).toBe('better');
    expect(previewLine(base, none).tone).toBe('worse');
    expect(previewLine(none, none).tone).toBe('same');
  });
});
