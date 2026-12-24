import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ATTRIBUTES } from '../src/lib/net/commands';
import { planAttributes } from '../src/lib/ui/buildTemplates';
import { attributeChanges, cannotGoBackOn, switchBuild, treeChange, type SwitchSteps } from '../src/lib/ui/buildPreview';

const V = (STR: number, DEX: number, CON: number, LCK: number) => ({ STR, DEX, CON, LCK });

describe('what a build would change', () => {
  it('lists only the attributes that move, up and down', () => {
    expect(attributeChanges(V(10, 5, 25, 0), V(30, 5, 5, 0), 0, ATTRIBUTES)).toEqual([
      { label: 'Might', from: 30, to: 10, delta: -20 },
      { label: 'Vigour', from: 5, to: 25, delta: 20 },
    ]);
  });

  it('shows the scaled numbers that will really be placed, and nothing once they are', () => {
    const plan = planAttributes(V(60, 40, 0, 0), V(10, 0, 0, 0), 40, ATTRIBUTES);
    expect(plan).toMatchObject({ scaled: true, left: 0, result: V(30, 20, 0, 0) });
    expect(attributeChanges(V(60, 40, 0, 0), plan.result, 0, ATTRIBUTES)).toEqual([]);
  });

  it('counts the points a smaller build leaves unspent', () => {
    expect(planAttributes(V(10, 0, 0, 0), V(0, 0, 30, 0), 5, ATTRIBUTES)).toMatchObject({ scaled: false, left: 25 });
  });

  it('compares the tree by War skills only, and names the keystones', () => {
    const nodes = [
      { Id: 0, Name: 'Edge', Kind: 'Minor' as const },
      { Id: 1, Name: 'Ruin', Kind: 'Keystone' as const },
      { Id: 2, Name: 'Midas', Kind: 'Keystone' as const },
    ];
    // Id 3 is a Hearth rank: held, absent from the build, and not a change.
    const change = treeChange({ Levels: [2, 0, 1], PointsSpent: 9, Keystone: 'Midas' }, { Levels: [2, 1, 0, 4], PointsSpent: 7 }, nodes);
    expect(change).toEqual({ pointsFrom: 7, pointsTo: 9, keystoneFrom: 'Ruin', keystoneTo: 'Midas', skillsChanged: 2 });
  });
});

describe('worn gear after a respec', () => {
  const sword = { baseItemId: 'x_weapon_slot_base', name: 'Iron Sword', regionTier: 3 };

  it('names a piece only when the switch is what loses its minimum', () => {
    expect(cannotGoBackOn([sword], V(50, 0, 0, 0), V(49, 1, 0, 0), ATTRIBUTES)).toEqual(['Iron Sword (50 Might)']);
    expect(cannotGoBackOn([sword], V(50, 0, 0, 0), V(50, 0, 0, 0), ATTRIBUTES)).toEqual([]);
    expect(cannotGoBackOn([sword], V(10, 0, 0, 0), V(0, 10, 0, 0), ATTRIBUTES)).toEqual([]);
    expect(cannotGoBackOn([{ ...sword, regionTier: 1 }], V(50, 0, 0, 0), V(0, 0, 0, 0), ATTRIBUTES)).toEqual([]);
  });

  it('keeps working, because the server asks the gate only when a piece is put on', () => {
    const root = join(__dirname, '..', '..', 'server', 'FolkIdle.Server');
    const callers = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.cs') && !/^(bin|obj)[\\/]/.test(f))
      .filter((f) => /EquipmentAttributeGate\.CanWear\(/.test(readFileSync(join(root, f), 'utf8')))
      .map((f) => f.split(/[\\/]/).pop())
      .sort();
    // BuildGearEngine only describes a saved piece; it is the equip that refuses one.
    expect(callers).toEqual(['BuildGearEngine.cs', 'EquipmentSlotEngine.cs']);
  }, 20_000); // it reads every server source, slow on a busy machine
});

describe('switching reports what really changed', () => {
  function world(over: Partial<SwitchSteps> = {}) {
    let live = V(20, 0, 0, 0);
    const calls: string[] = [];
    const steps: SwitchSteps = {
      online: () => true,
      treeNeeded: true,
      applyTree: async () => { calls.push('tree'); return { Reason: null }; },
      treeIsBuilds: async () => null,
      target: V(0, 0, 20, 0),
      read: () => live,
      sendAttributes: () => { calls.push('attributes'); live = V(0, 0, 20, 0); return null; },
      sleep: async () => {},
      ...over,
    };
    return { steps, calls, set: (v: typeof live) => (live = v) };
  }

  it('succeeds only once the server shows the new attributes', async () => {
    const w = world();
    expect(await switchBuild(w.steps)).toEqual({ ok: true, message: '' });
    expect(w.calls).toEqual(['tree', 'attributes']);
  });

  it('touches nothing while offline', async () => {
    const w = world({ online: () => false });
    expect((await switchBuild(w.steps)).message).toMatch(/Nothing was changed/);
    expect(w.calls).toEqual([]);
  });

  it('leaves the attributes alone when the tree is refused, and passes the reason on', async () => {
    const w = world({ applyTree: async () => ({ Reason: 'This build no longer fits.' }) });
    expect((await switchBuild(w.steps)).message).toBe('Nothing was changed. This build no longer fits.');
    expect(w.calls).toEqual([]);
  });

  it('asks again when the tree call got no answer', async () => {
    const applyTree = async () => { throw new Error('504'); };
    const landed = world({ applyTree, treeIsBuilds: async () => true });
    expect((await switchBuild(landed.steps)).ok).toBe(true);
    const not = world({ applyTree, treeIsBuilds: async () => false });
    expect((await switchBuild(not.steps)).message).toMatch(/Nothing was changed/);
    const unknown = world({ applyTree });
    expect((await switchBuild(unknown.steps)).message).toMatch(/may or may not have switched. Your attributes were not changed/);
    expect([...not.calls, ...unknown.calls]).toEqual([]);
  });

  it('says the tree switched when the attributes did not', async () => {
    const w = world({ sendAttributes: () => null });
    expect((await switchBuild(w.steps)).message).toBe('Your skill tree switched, but your attributes did not change. Press Use to try again.');
    const only = world({ sendAttributes: () => null, treeNeeded: false });
    expect((await switchBuild(only.steps)).message).toBe('Your attributes did not change. Press Use to try again.');
  });

  it('says so when the points came back but were not all placed', async () => {
    const w = world();
    w.steps.sendAttributes = () => { w.set(V(0, 0, 0, 0)); return null; };
    expect((await switchBuild(w.steps)).message).toMatch(/not all placed/);
  });

  it('puts the gear on after the attributes, and names what stayed behind', async () => {
    const w = world();
    w.steps.gear = async () => { w.calls.push('gear'); return { Reason: null, skipped: ['Copper Band (worn by someone else)'] }; };
    expect(await switchBuild(w.steps)).toEqual({ ok: true, message: 'Not put on: Copper Band (worn by someone else).' });
    expect(w.calls).toEqual(['tree', 'attributes', 'gear']);
  });

  it('leaves the gear alone when the attributes failed, and owns up to a lost gear answer', async () => {
    let asked = false;
    const gear = async () => { asked = true; return { Reason: null, skipped: [] }; };
    expect((await switchBuild(world({ sendAttributes: () => null, gear }).steps)).message).toMatch(/did not change.*Your gear was not changed\.$/);
    expect((await switchBuild(world({ online: () => false, gear }).steps)).message).not.toMatch(/gear/);
    expect(asked).toBe(false);
    const lost = world({ gear: async () => { throw new Error('504'); } });
    expect(await switchBuild(lost.steps)).toMatchObject({ ok: false, message: expect.stringMatching(/did not answer about your gear/) });
  });

  it('does not claim to know when the connection drops half way', async () => {
    let up = true;
    const w = world({ online: () => up, sendAttributes: () => { up = false; return null; } });
    expect((await switchBuild(w.steps)).message).toMatch(/connection dropped/);
  });
});
