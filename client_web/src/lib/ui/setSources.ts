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
  /** SetBonusEngine's piece counts at which the bonus steps up, ascending (set planner). */
  TierPieces?: number[];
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
 * pieces are split three ways, because each asks for a different action:
 * - inBag: a loose copy exists, so it can be put on now;
 * - wornElsewhere: the only copies are on other people, so wearing it here
 *   takes it off them (the first review called these "in your bag" too,
 *   which sent the player to a bag that did not hold them);
 * - toFind: no copy at all, so the monsters that drop it are named.
 * A loose copy wins over a worn one. Ownership is any copy of the base, at
 * any rarity. wornElsewhere maps a base to the 0-based character slot of
 * one person who wears it.
 */
export function splitOwned(
  missing: readonly SetPieceSource[],
  looseBaseIds: ReadonlySet<string>,
  wornElsewhere: ReadonlyMap<string, number> = new Map(),
): { inBag: SetPieceSource[]; wornElsewhere: { piece: SetPieceSource; characterSlot: number }[]; toFind: SetPieceSource[] } {
  const inBag: SetPieceSource[] = [];
  const worn: { piece: SetPieceSource; characterSlot: number }[] = [];
  const toFind: SetPieceSource[] = [];
  for (const piece of missing) {
    if (looseBaseIds.has(piece.BaseItemId)) inBag.push(piece);
    else if (wornElsewhere.has(piece.BaseItemId)) worn.push({ piece, characterSlot: wornElsewhere.get(piece.BaseItemId)! });
    else toFind.push(piece);
  }
  return { inBag, wornElsewhere: worn, toFind };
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
