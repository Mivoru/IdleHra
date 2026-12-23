import { describe, expect, it } from 'vitest';
import { gearPlan, gearWaits, putGearOn, shortList } from '../src/lib/ui/buildGear';
import type { BuildGear } from '../src/lib/net/rest';

const piece = (Slot: number, State: string, BaseItemId = 'eq_linen_hood_helmet_armor_slot_base') => ({ Slot, ItemId: Slot + 1, BaseItemId, QualityTier: 0, State });
const gear = (over: Partial<BuildGear> = {}): BuildGear => ({ Position: 0, CharacterId: 'a', Pieces: [], Pets: [], ...over });

describe('what a build does with gear', () => {
  it('names what goes on, and what stays behind with its reason', () => {
    const plan = gearPlan(gear({
      Pieces: [piece(1, 'Ready'), piece(2, 'Worn'), piece(7, 'Gone', ''), piece(3, 'FromTheFuture')],
      Pets: [{ Slot: 0, PetId: 'x', Name: 'Hugin', State: 'WithSomeoneElse' }],
    }))!;
    expect(plan.puts).toHaveLength(1);
    expect(plan.skips).toEqual([
      'The saved ring (no longer in your Chest)',
      expect.stringContaining('cannot be worn now'),
      'Hugin (follows someone else)',
    ]);
  });

  it('waits only for what can really go on, so a sold piece never blocks "current build"', () => {
    expect(gearWaits(gear({ Pieces: [piece(1, 'Ready')] }))).toBe(true);
    expect(gearWaits(gear({ Pieces: [piece(1, 'Gone')] }))).toBe(false);
    expect(gearWaits(gear({ CharacterId: null, Pieces: [piece(1, 'Ready')] }))).toBe(false);
    expect(gearWaits(null)).toBe(false);
    expect(gearPlan(undefined)).toBeNull();
  });

  it('keeps a long list short', () => {
    expect(shortList(['a', 'b'])).toBe('a, b');
    expect(shortList(['a', 'b', 'c', 'd', 'e'])).toBe('a, b, c and 2 more');
  });
});

describe('putting it on', () => {
  const name = gearPlan(gear({ Pieces: [piece(1, 'Ready')] }))!.puts[0];
  const answers = (...states: string[]) => {
    let i = 0;
    return { apply: async () => ({ Reason: null, Gear: gear({ Pieces: [piece(1, states[Math.min(i++, states.length - 1)])] }) }), asked: () => i };
  };

  it('asks again while the server has not saved the attributes just placed', async () => {
    const a = answers('NeedsAttribute', 'NeedsAttribute', 'Worn');
    expect((await putGearOn(a.apply, [name], async () => {})).Gear!.Pieces[0].State).toBe('Worn');
    expect(a.asked()).toBe(3);
  });

  it('gives up in the end, and never repeats for a piece it did not promise', async () => {
    const stuck = answers('NeedsAttribute');
    await putGearOn(stuck.apply, [name], async () => {});
    expect(stuck.asked()).toBe(5);
    const known = answers('NeedsAttribute');
    await putGearOn(known.apply, [], async () => {});
    expect(known.asked()).toBe(1);
  });
});
