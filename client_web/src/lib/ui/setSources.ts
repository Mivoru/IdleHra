// Modul: WHERE A SET'S MISSING PIECES DROP (Variant A "set panel", 2026-12-15).
// The set line said "Set: doom 3/5" and nothing about where the other two
// are found; the Wiki lists a monster's materials, never its equipment. The
// server reads EquipmentDropTable the other way round (SetSourceCatalog,
// GET /api/v1/sets/sources) and this file only picks the pieces the
// character is not wearing. It decides nothing: no odds, no price.
import { authedGet } from '../net/auth';

export interface SetPieceSource {
  BaseItemId: string;
  Slot: number;
  MonsterIds: number[];
}

export interface SetSources {
  SetId: number;
  Family: string;
  Region: number;
  Offensive: boolean;
  Pieces: SetPieceSource[];
}

export const setSourceKeys = { all: ['setSources'] as const };

export function fetchSetSources(): Promise<SetSources[]> {
  return authedGet<SetSources[]>('/api/v1/sets/sources').then((r) => r ?? []);
}

/**
 * The pieces of one set this character does not wear, in slot order, each
 * with the monsters that drop it. A set the catalogue does not know yields
 * nothing rather than a guess.
 */
export function missingPieces(
  sources: readonly SetSources[],
  setId: number,
  wornBaseIds: ReadonlySet<string>,
): SetPieceSource[] {
  const set = sources.find((s) => s.SetId === setId);
  if (!set) return [];
  return set.Pieces.filter((p) => !wornBaseIds.has(p.BaseItemId));
}

/**
 * Modul: A PIECE IN THE BAG IS NOT "STILL TO FIND" (review, 2026-12-15).
 * missingPieces is about what this character WEARS, so a piece lying in the
 * bag, or worn by another character, was listed with the monsters that drop
 * it - sending the player to farm something they already own. The missing
 * pieces are split: owned ones are named as owned, the rest keep their
 * monsters. Ownership is any copy of the base, at any rarity.
 */
export function splitOwned(
  missing: readonly SetPieceSource[],
  ownedBaseIds: ReadonlySet<string>,
): { owned: SetPieceSource[]; toFind: SetPieceSource[] } {
  return {
    owned: missing.filter((p) => ownedBaseIds.has(p.BaseItemId)),
    toFind: missing.filter((p) => !ownedBaseIds.has(p.BaseItemId)),
  };
}

/**
 * "Doom Crown (Ghoul, Wraith)" for each missing piece, joined with "; ".
 * Names come from the caller so this stays free of the content registry.
 */
export function describeMissing(
  pieces: readonly SetPieceSource[],
  pieceName: (baseItemId: string) => string,
  monsterName: (monsterId: number) => string,
): string {
  return pieces
    .map((p) => (p.MonsterIds.length > 0
      ? `${pieceName(p.BaseItemId)} (${p.MonsterIds.map(monsterName).join(', ')})`
      : `${pieceName(p.BaseItemId)} (no monster drops it)`))
    .join('; ');
}
