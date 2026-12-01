/**
 * The animated looks a title chip can draw - the server's TitleEffects.All
 * (Domain/Progression/TitleRegistry.cs), which says which title wears which.
 * tests/titleEffects.test.ts reads the C# list and fails if the two differ,
 * so a new effect on the server cannot ship without the chip that draws it.
 */
export const TITLE_EFFECTS = [
  'gilded',
  'ember',
  'frost',
  'abyss',
  'prism',
  'storm',
  'gale',
  'serpent',
  'spirit',
] as const;

export type TitleEffect = (typeof TITLE_EFFECTS)[number];

/**
 * How many moving pieces each look draws, behind the letters (`under`) and
 * in front of them (`over`). Every piece is one element with one
 * transform/opacity animation; chips repeat in chat and on every board, so
 * the counts stay small and titleEffects.test.ts caps them.
 */
export const FX_PIECES: Record<TitleEffect, { under: number; over: number }> = {
  gilded: { under: 0, over: 3 },
  ember: { under: 8, over: 2 },
  frost: { under: 0, over: 6 },
  abyss: { under: 3, over: 4 },
  prism: { under: 0, over: 3 },
  storm: { under: 0, over: 2 },
  gale: { under: 4, over: 2 },
  serpent: { under: 0, over: 0 },
  spirit: { under: 0, over: 4 },
};
