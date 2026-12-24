import { describe, expect, it } from 'vitest';
import { buildFromTab, buildTab, readierBuild } from '../src/lib/ui/bossBuild';
import { BOSS_REQUIRED_QUALITY_TIER } from '../src/lib/ui/victories';
import type { BuildPreset } from '../src/lib/net/rest';

const TIER = BOSS_REQUIRED_QUALITY_TIER[1];
const regionTierOf = (id: string) => Number(id.split('_')[0]);
const on = (SlotIndex: number, base: string, QualityTier = TIER) => ({ InstanceId: SlotIndex + 1, SlotIndex, QualityTier, BaseItemId: base });
const build = (Slot: number, pieces: [number, string, number, string][], over: Partial<BuildPreset> = {}, who: string | null = 'ann') =>
  ({
    Slot, Name: `B${Slot}`, Affordable: true,
    Gear: { Position: 0, CharacterId: who, Pets: [], Pieces: pieces.map(([slot, BaseItemId, QualityTier, State]) => ({ Slot: slot, ItemId: 100 + slot, BaseItemId, QualityTier, State })) },
    ...over,
  }) as BuildPreset;
const ask = (builds: BuildPreset[], worn = [on(0, '2_sword'), on(1, '1_hood')], fits = () => true) =>
  readierBuild(2, 'ann', builds, worn, regionTierOf, fits);

describe('a saved build that is readier for a boss', () => {
  it('counts the build over what stays on, and names the best one', () => {
    expect(ask([
      build(1, [[1, '2_helm', TIER, 'Ready']]),
      build(2, [[1, '2_helm', TIER, 'Ready'], [2, '2_garb', TIER, 'Ready']]),
    ])).toEqual({ slot: 2, name: 'B2', ready: 3 });
  });

  it('says nothing when the build is no better, or its pieces cannot go on', () => {
    expect(ask([build(1, [[0, '2_sword', TIER, 'Worn']])])).toBeNull();
    expect(ask([build(1, [[1, '2_helm', TIER - 1, 'Ready']])])).toBeNull();
    for (const state of ['Gone', 'WornBySomeoneElse', 'NeedsAttribute', 'VaultLocked', 'RegionLocked']) {
      expect(ask([build(1, [[1, '2_helm', TIER, state]])]), state).toBeNull();
    }
  });

  it('counts a ready piece the build would take off', () => {
    expect(ask([build(1, [[0, '1_sword', TIER, 'Ready'], [1, '2_helm', TIER, 'Ready']])])).toBeNull();
  });

  it('leaves out another person\'s build, one without gear and one that no longer fits the points', () => {
    const helm: [number, string, number, string][] = [[1, '2_helm', TIER, 'Ready']];
    expect(ask([build(1, helm, {}, 'bob'), build(2, helm, {}, null), build(3, helm, { Gear: null }), build(3, helm, { Affordable: false })])).toBeNull();
    expect(ask([build(1, helm)], undefined, () => false)).toBeNull();
  });

  it('carries the build through the request tab', () => {
    expect(buildFromTab(buildTab(3))).toBe(3);
    for (const other of [null, 'gear', 'build:', 'build:0', 'build:x', 'gear:1:2:0']) expect(buildFromTab(other)).toBe(0);
  });
});
