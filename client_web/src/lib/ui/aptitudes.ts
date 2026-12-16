// Modul: the four aptitudes in their wire order, with the short labels the
// village and the Hall print over each number. Those numbers used to be bare
// ("4 3 9 2"), named only in a `title`, which a phone never shows.
//
// Modul: THE ONE PLACE AN APTITUDE IS NAMED ON SCREEN (audit 2026-12-09).
// The fourth aptitude was shown as "Fortune" - the same word as the fourth
// ATTRIBUTE (Might, Finesse, Vigour, Fortune), a different number from a
// different system that also feeds loot luck. A player reading "Fortune 15"
// could not tell which one they were looking at. Only the DISPLAY name moved:
// the field is still AptitudeFortune / Aptitude_Fortune on the wire, in the
// database and in BreedingAptitudes.Fortune, and the server's own display
// name (BreedingAptitudes.NameOf) is pinned to this list by
// serverMirrors.test.ts. Dolya is the Slavic spirit of the luck a person is
// born with - an inherited trait, which is exactly what an aptitude is.
// PersonPicker, the Hall, the village legend, the bloodline panel and Nav all
// read their labels from here.

export interface AptitudeCarrier {
  AptitudeStrength: number;
  AptitudeSkill: number;
  AptitudeEndurance: number;
  AptitudeFortune: number;
}

/** Display names and short labels, in BreedingAptitudes order (0 Strength .. 3 the luck aptitude). */
export const APTITUDE_LABELS = [
  { short: 'STR', name: 'Strength' },
  { short: 'SKL', name: 'Skill' },
  { short: 'END', name: 'Endurance' },
  { short: 'DOL', name: 'Dolya' },
] as const;

export const APTITUDES = [
  { ...APTITUDE_LABELS[0], of: (p: AptitudeCarrier) => p.AptitudeStrength },
  { ...APTITUDE_LABELS[1], of: (p: AptitudeCarrier) => p.AptitudeSkill },
  { ...APTITUDE_LABELS[2], of: (p: AptitudeCarrier) => p.AptitudeEndurance },
  { ...APTITUDE_LABELS[3], of: (p: AptitudeCarrier) => p.AptitudeFortune },
] as const;

/** "Strength, Skill, Endurance, Dolya" - for an aria-label or a title over the four numbers. */
export const APTITUDE_NAME_LIST = APTITUDE_LABELS.map((a) => a.name).join(', ');
