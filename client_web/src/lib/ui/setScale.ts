// Modul: HOW FAR A WORN SET IS FROM ITS FULL STRENGTH (Variant A, 2026-12-15).
//
// SetBonusEngine.QualityScaleOf multiplies a set's bonus by the worn pieces'
// average rarity over Rare (4), clamped to 0.4..2.0 - so a set reaches full
// strength at an average of Mythic (8). The Character line printed the scale
// only inside a hint ("x1.25") with no ceiling beside it, so a player could
// not tell that fusing the set's pieces is worth as much as finding the fifth.
// The constants are pinned to the server in serverMirrors.test.ts.

/** SetBonusEngine.ReferenceQualityTier. */
export const SET_REFERENCE_TIER = 4;
/** SetBonusEngine.MaxQualityScale. */
export const SET_MAX_SCALE = 2.0;
/** SetBonusEngine.MinQualityScale. */
export const SET_MIN_SCALE = 0.4;

/** The average rarity at which a set stops getting stronger: Mythic. */
export const SET_FULL_TIER = SET_REFERENCE_TIER * SET_MAX_SCALE;

export interface SetScaleNote {
  /** True once the scale is at its cap. */
  full: boolean;
  /**
   * Rarity steps still to gain across the worn pieces before the cap, e.g.
   * 3 means three single fusions spread over the pieces. 0 when full; null
   * when the scale sits on its floor and the server's sum cannot be read
   * back from it.
   */
  stepsLeft: number | null;
}

/**
 * Read the remaining distance back from the scale the server sent. The wire
 * carries the clamped scale, not the rarity sum, but between the clamps
 * sum = scale * reference * pieces exactly (the scale is a float of a small
 * rational, so it is rounded before use).
 */
export function setScaleNote(scale: number, pieces: number): SetScaleNote {
  if (scale >= SET_MAX_SCALE - 1e-6) return { full: true, stepsLeft: 0 };
  if (pieces <= 0 || scale <= SET_MIN_SCALE + 1e-6) return { full: false, stepsLeft: null };
  const sum = Math.round(scale * SET_REFERENCE_TIER * pieces);
  return { full: false, stepsLeft: Math.max(0, SET_FULL_TIER * pieces - sum) };
}
