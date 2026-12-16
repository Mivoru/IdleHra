// Modul: THE RETURN CARD'S STORY (masterplan P1-3, 2026-12-11). The card said
// what the away time earned - gold, XP, materials - and nothing about what
// happened: the best piece found, who grew up, who came home, or the hours
// that earned nothing because the player stayed away past the limit. Those
// facts come from GET /api/v1/offline/return (server: ReturnReport); this
// turns them into the card's lines, one short line each so the card stays on
// one phone screen.
import type { OfflineReturn } from '../net/rest';
import { prettifyBaseId } from '../net/content';
import { rarityName } from './rarity';
import { agePhaseName } from './slots';
import { locationName } from './locations';

export interface ReturnLines {
  best: string | null;
  household: string[];
  lost: string | null;
}

function hours(seconds: number): string {
  const h = seconds / 3600;
  if (h < 1) return `${Math.max(1, Math.round(seconds / 60))} min`;
  const rounded = Math.round(h * 10) / 10;
  return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)} h`;
}

export function returnLines(r: OfflineReturn | null | undefined): ReturnLines {
  if (!r || !r.Available) return { best: null, household: [], lost: null };

  const best = r.BestTier > 0 && r.BestBaseItemId
    ? `Best find: ${rarityName(r.BestTier)} ${prettifyBaseId(r.BestBaseItemId)}.`
    : null;

  const household = [
    ...r.AgedUp.map((e) => {
      const phase = agePhaseName(e.Phase).toLowerCase();
      return `${e.Name || 'A character'} is now ${/^[aeiou]/.test(phase) ? 'an' : 'a'} ${phase}.`;
    }),
    ...r.ExpeditionsReturned.map(
      (e) => `${e.Name || 'An ancestor'} is back from ${locationName(e.Region)} - the haul waits on Expeditions.`,
    ),
  ];

  // Under a minute past the cap is rounding, not a loss worth a line.
  const lost = r.LostSeconds >= 60
    ? `You were away ${hours(r.LostSeconds)} past the ${hours(r.CapSeconds)} limit, and that time earned nothing. Vodnik mastery and the Great Works make the limit longer.`
    : null;

  return { best, household, lost };
}
