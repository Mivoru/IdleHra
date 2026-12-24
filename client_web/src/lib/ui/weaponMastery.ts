import type { WeaponMasteryTitle, WeaponMasteryTypeView } from '../net/rest';

/** The first title of a weapon type not earned yet, in the server's order; null when all are held. */
export function nextMasteryTitle(type: WeaponMasteryTypeView): WeaponMasteryTitle | null {
  return type.Titles.find((t) => !t.Earned) ?? null;
}
