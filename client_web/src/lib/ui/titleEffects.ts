/**
 * The animated looks a title chip can draw - the server's TitleEffects.All
 * (Domain/Progression/TitleRegistry.cs), which says which title wears which.
 * tests/titleEffects.test.ts reads the C# list and fails if the two differ,
 * so a new effect on the server cannot ship without the chip that draws it.
 */
export const TITLE_EFFECTS = ['gilded', 'ember', 'frost', 'abyss', 'prism'] as const;

export type TitleEffect = (typeof TITLE_EFFECTS)[number];
