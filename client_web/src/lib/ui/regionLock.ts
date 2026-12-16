// Modul: THE REGION GATE, SAID BEFORE THE PRESS (2026-12-16).
//
// EquipmentSlotEngine refuses a piece whose region the player has not opened
// (RegionUnlockGate.CanWearRegionTier, CommandResultCode.RegionLocked). The
// picker and the set planner offered Wear on such a piece anyway, and the
// press did nothing visible. Worse, "Move here" was two commands: the take-off
// from the other person succeeded and the equip was then refused, so a piece
// ended up in the bag and someone was left undressed. Move here is one
// server transaction now (EquipmentSlotEngine takeFromWearer), so a refusal
// changes nothing; this check is what explains the refusal before the press.
//
// This is a display check only; the server still decides. Both of its inputs
// are the server's: HighestUnlockedRegion comes off the StateUpdate, and the
// piece's RegionTier comes from the item content. Regions 1-5 open one boss at
// a time. A tier outside 1-5 (legacy 6-10 gear, which needs every region boss
// down) is not judged here, because HighestUnlockedRegion stops at 5 and
// cannot tell "region 5 open" from "region 5 cleared".
export const FIRST_REGION = 1;
export const LAST_REGION = 5;

/** Why a piece of `regionTier` cannot be worn yet, or null when the gate allows it (or cannot tell). */
export function regionLockReason(regionTier: number, highestUnlockedRegion: number): string | null {
  if (!Number.isFinite(regionTier) || regionTier < FIRST_REGION || regionTier > LAST_REGION) return null;
  const open = Math.max(FIRST_REGION, Math.floor(highestUnlockedRegion || FIRST_REGION));
  if (regionTier <= open) return null;
  return `region ${regionTier} locked: beat region ${regionTier - 1}'s boss`;
}
