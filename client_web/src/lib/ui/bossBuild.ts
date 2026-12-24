// Modul: A SAVED BUILD THAT IS READIER FOR THIS BOSS (2026-12-24). The boss
// card counts how many worn pieces meet the boss's region and rarity; a build
// can hold better ones that lie in the chest. The claim is that count and
// nothing more: whether the build would WIN is not known here (its attributes
// and skill tree change the fight too), so the card must not say so.
// A region boss has no bound build - only the world boss and the dungeon do.
import type { BuildPreset } from '../net/rest';
import { bossPrep, type PrepWorn } from './bossPrep';

export interface BossBuild {
  slot: number;
  name: string;
  /** Pieces ready for the boss once the build is used. */
  ready: number;
}

/**
 * The build of this character with the most pieces ready, when that is more
 * than are ready now; the first of equals. Counted as the server would leave
 * them: its Ready and Worn pieces go on, and a slot it cannot fill keeps what
 * is worn (EquipLoadoutAsync).
 */
export function readierBuild(
  region: number,
  characterId: string,
  builds: readonly BuildPreset[],
  worn: readonly PrepWorn[],
  regionTierOf: (baseItemId: string) => number,
  /** The build's attributes fit the points held. The server judged its pieces by them. */
  fits: (build: BuildPreset) => boolean,
): BossBuild | null {
  const readyWith = (pieces: readonly PrepWorn[]) => bossPrep(region, pieces, [], regionTierOf).ready;
  const now = readyWith(worn);
  let best: BossBuild | null = null;
  for (const build of builds) {
    if (!build.Gear || build.Gear.CharacterId !== characterId || build.Affordable === false || !fits(build)) continue;
    const puts = build.Gear.Pieces.filter((p) => p.State === 'Ready' || p.State === 'Worn');
    const slots = new Set(puts.map((p) => p.Slot));
    const ready = readyWith([
      ...worn.filter((p) => !slots.has(p.SlotIndex)),
      ...puts.map((p) => ({ InstanceId: p.ItemId, SlotIndex: p.Slot, QualityTier: p.QualityTier, BaseItemId: p.BaseItemId })),
    ]);
    if (ready > (best?.ready ?? now)) best = { slot: build.Slot, name: build.Name, ready };
  }
  return best;
}

const PREFIX = 'build:';

/** The request tab that opens Character on one build's preview. */
export const buildTab = (slot: number) => `${PREFIX}${slot}`;

export function buildFromTab(tab: string | null): number {
  const slot = tab?.startsWith(PREFIX) ? tab.slice(PREFIX.length) : '';
  return /^[1-9]\d*$/.test(slot) ? Number(slot) : 0;
}
