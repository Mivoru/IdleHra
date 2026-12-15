// Modul: GEAR A REBIRTH WOULD QUIETLY TAKE (Variant A, 2026-12-15).
//
// The Vault keeps a piece for a gold price by rarity, but the keep list
// starts empty and the confirmation only says "N pieces of gear". The
// endgame simulation (docs/design/ENDGAME_FUSION_SIMULATION_2026-12-15.md)
// puts a Legendary piece at about 14 hours of the fastest build's grind and a
// Demonic one at about two months, against a keep price of at most 100 M -
// so losing one by not ticking a box is the costliest mistake on the screen.
// This names those pieces and offers one tap to keep them all. Nothing is
// pre-selected and no price changes: the player still chooses, and the server
// prices and checks the keep again.

/** RarityTier.Legendary: the first rarity worth naming before a rebirth. */
export const VAULT_WARN_TIER = 7;

export interface VaultGear {
  Id: number;
  QualityTier: number;
}

export interface UnkeptRare {
  /** The pieces at VAULT_WARN_TIER or above that are not in the keep list, rarest first. */
  ids: number[];
  /** The best rarity among them, 0 when there are none. */
  bestTier: number;
  /** What keeping all of them adds to the keep total. */
  price: number;
}

export function unkeptRare(
  gear: readonly VaultGear[],
  keep: readonly number[],
  priceOf: (tier: number) => number,
  minTier: number = VAULT_WARN_TIER,
): UnkeptRare {
  const kept = new Set(keep);
  const pieces = gear
    .filter((g) => g.QualityTier >= minTier && !kept.has(g.Id))
    .sort((a, b) => b.QualityTier - a.QualityTier || a.Id - b.Id);
  return {
    ids: pieces.map((g) => g.Id),
    bestTier: pieces.length > 0 ? pieces[0].QualityTier : 0,
    price: pieces.reduce((sum, g) => sum + priceOf(g.QualityTier), 0),
  };
}
